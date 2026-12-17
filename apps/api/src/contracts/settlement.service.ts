import { createHash } from "node:crypto";
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@rent/database";
import {
  settlementPlan,
  type SettlementInput,
  type SettlementView,
} from "@rent/shared";
import { Database } from "../database";
import type { Tx } from "../properties/unit-store";
import { planFor, withCost } from "./settlement-plan";
import { postSettlement } from "./settlement-post";
import { liquidation } from "./liquidation";

type RecordData = {
  deposit: string;
  handedOverBy: string;
  plan?: SettlementView["plan"];
  fingerprint?: string;
  acceptedBy?: string;
  dispute?: string;
  exception?: { reason: string; evidence: string };
  appliedAt?: string;
  liquidation?: SettlementView["liquidation"];
  refund?: { method: "CASH" | "BANK_TRANSFER"; reference: string };
};
const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const missing = () => new NotFoundException("Không tìm thấy hồ sơ quyết toán.");
const stale = () =>
  new ConflictException(
    "Dữ liệu đã thay đổi. Vui lòng cập nhật bảng quyết toán.",
  );
const json = (v: unknown): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(v));

async function inspect(tx: Tx, actor: string, id: string) {
  const row = await tx.contractSettlement.findUnique({
    where: { contractId: id },
    include: {
      contract: {
        select: {
          code: true,
          createdById: true,
          actualMoveOutDate: true,
          unit: { select: { property: { select: { ownerId: true } } } },
        },
      },
    },
  });
  if (!row?.handedOverAt || !row.contract.actualMoveOutDate) throw missing();
  const owner = row.contract.createdById;
  if (owner !== row.contract.unit.property.ownerId) throw missing();
  const member = await tx.contractMember.findFirst({
    where: {
      contractId: id,
      role: "PRIMARY",
      confirmationStatus: "CONFIRMED",
      moveInDate: { lt: row.handoverDate },
      OR: [{ moveOutDate: null }, { moveOutDate: { gte: row.handoverDate } }],
      resident: { ownerId: owner },
    },
    select: { confirmedById: true, resident: { select: { userId: true } } },
  });
  const tenant =
    member &&
    member.confirmedById === member.resident.userId &&
    member.confirmedById !== owner
      ? member.confirmedById
      : null;
  const data = row.settlementSnapshot as RecordData;
  if (actor !== owner && (actor !== tenant || !data.plan)) throw missing();
  const live = data.appliedAt ? null : await planFor(tx, owner, id);
  if (
    live &&
    data.plan?.cost &&
    BigInt(data.plan.cost.amount) <= BigInt(live.plan.returnDeposit)
  )
    live.plan = withCost(live.plan, data.plan.cost);
  const plan = live?.plan ?? data.plan!;
  const fingerprint = hash([settlementPlan.parse(plan), tenant]);
  const blockers = live?.blockers ?? [];
  const report = row.finalizedAt
    ? data.liquidation
    : data.appliedAt
      ? await liquidation(tx, owner, id, row.handoverDate, plan, blockers)
      : undefined;
  if (
    data.appliedAt &&
    (!data.acceptedBy ||
      data.dispute ||
      row.status === "DISPUTED" ||
      (!data.exception && data.acceptedBy !== tenant))
  )
    blockers.push("Cần đối chiếu xác nhận và giải quyết phản đối.");
  const changed = !!live && !!data.plan && fingerprint !== data.fingerprint;
  const stage = data.appliedAt
    ? "APPLIED"
    : row.status === "DISPUTED"
      ? "DISPUTED"
      : !data.plan || changed
        ? "DRAFT"
        : data.acceptedBy
          ? "ACCEPTED"
          : "PENDING";
  const view: SettlementView = {
    id,
    code: row.contract.code,
    stage,
    linked: !!tenant,
    liquidation: report,
    revision: hash([row.updatedAt, fingerprint, blockers, report]),
    blockers,
    plan,
    dispute: data.dispute,
    exception: !!data.exception,
    method: data.refund?.method,
    appliedAt: data.appliedAt,
  };
  return { row, data, view, live, owner, tenant };
}
@Injectable()
export class SettlementService {
  constructor(private db: Database) {}
  get(actor: string, id: string) {
    return this.db.$transaction(
      async (tx) => (await inspect(tx, actor, id)).view,
      { isolationLevel: "RepeatableRead" },
    );
  }
  async mine(actor: string) {
    const members = await this.db.contractMember.findMany({
      where: {
        role: "PRIMARY",
        confirmedById: actor,
        confirmationStatus: "CONFIRMED",
        resident: { userId: actor },
        contract: {
          contractSettlementAsContract: { handedOverAt: { not: null } },
        },
      },
      select: {
        contractId: true,
        moveInDate: true,
        moveOutDate: true,
        contract: {
          select: {
            actualMoveOutDate: true,
            contractSettlementAsContract: { select: { status: true } },
          },
        },
      },
    });
    return members
      .filter((m) => {
        const date = m.contract.actualMoveOutDate;
        return (
          date &&
          m.moveInDate < date &&
          (!m.moveOutDate || m.moveOutDate >= date) &&
          m.contract.contractSettlementAsContract?.status !== "DRAFT"
        );
      })
      .map((m) => m.contractId);
  }
  async change(actor: string, id: string, input: SettlementInput) {
    try {
      return await this.db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "ContractSettlement" WHERE "contractId"=${id}::uuid FOR UPDATE`;
          // Receipts take the same invoice locks. Re-read balances after waiting.
          await tx.$queryRaw`SELECT id FROM "Invoice" WHERE "contractId"=${id}::uuid AND "issueStatus"<>'VOID' ORDER BY id FOR UPDATE`;
          const { row, data, view, live, owner, tenant } = await inspect(
            tx,
            actor,
            id,
          );
          const tenantAction =
            input.action === "ACCEPT" || input.action === "DISPUTE";
          if (actor !== (tenantAction ? tenant : owner)) throw missing();
          if (
            (input.action === "FINALIZE" ? !view.liquidation : !live) ||
            row.finalizedAt ||
            view.revision !== input.revision ||
            view.blockers.length
          )
            throw stale();
          let status = row.status;
          const next = { ...data };
          if (input.action === "FINALIZE") {
            if (!view.liquidation || view.stage !== "APPLIED") throw stale();
            next.liquidation = {
              ...view.liquidation,
              finalizedAt: new Date().toISOString(),
            };
            status = "COMPLETED";
          } else if (!live) throw stale();
          else if (input.action === "PROPOSE") {
            const plan = withCost(live.plan, input.cost);
            next.plan = plan;
            next.fingerprint = hash([settlementPlan.parse(plan), tenant]);
            delete next.acceptedBy;
            delete next.exception;
            status = "PENDING_CONFIRMATION";
          } else if (input.action === "APPLY") {
            if (view.stage !== "ACCEPTED" || data.dispute) throw stale();
            await postSettlement(tx, id, owner, live, input.refund);
            next.appliedAt = new Date().toISOString();
            next.refund = input.refund;
            status =
              live.plan.outstanding === "0" ? "COMPLETED" : "OUTSTANDING";
          } else {
            if (view.stage !== "PENDING") throw stale();
            if (input.action === "DISPUTE") {
              next.dispute = input.reason;
              status = "DISPUTED";
            } else if (input.action === "ACCEPT") {
              next.acceptedBy = actor;
              delete next.dispute;
            } else {
              if (data.dispute)
                throw new ConflictException(
                  "Phải giải quyết phản đối với người thuê.",
                );
              next.exception = {
                reason: input.reason,
                evidence: input.evidence,
              };
              next.acceptedBy = actor;
            }
          }
          const updatedAt = new Date(Math.max(Date.now(), +row.updatedAt + 1));
          await tx.contractSettlement.update({
            where: { contractId: id },
            data: {
              updatedAt,
              status,
              finalizedAt: next.liquidation?.finalizedAt,
              settlementSnapshot: json(next),
            },
          });
          await tx.auditLog.create({
            data: {
              entityType: "ContractSettlement",
              entityId: row.id,
              actorId: actor,
              action: "SETTLEMENT_" + input.action,
              afterData: json(next),
            },
          });
          const recipient = actor === owner ? tenant : owner;
          if (recipient)
            await tx.notification.create({
              data: {
                userId: recipient,
                type: "MOVE_OUT",
                title: "Cập nhật quyết toán",
                message:
                  view.code +
                  " · " +
                  {
                    PROPOSE: "Chờ xác nhận",
                    ACCEPT: "Đã đồng ý",
                    DISPUTE: "Có phản đối",
                    EXCEPTION: "Đã ghi nhận ngoại lệ",
                    APPLY: "Đã ghi sổ",
                    FINALIZE: "Đã thanh lý hợp đồng",
                  }[input.action],
                data: { contractId: id },
                deduplicationKey:
                  "settlement:" + id + ":" + updatedAt.toISOString(),
              },
            });
          return { id, status };
        },
        { isolationLevel: "ReadCommitted" },
      );
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        ["P2002", "P2034"].includes(e.code)
      )
        throw stale();
      throw e;
    }
  }
}
