import { localDay } from "@rent/shared";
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
  offline?: boolean;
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
    select: { confirmedById: true },
  });
  const historicalSigner =
    member && member.confirmedById !== owner ? member.confirmedById : null;
  const data = row.settlementSnapshot as RecordData;
  if (actor !== owner) throw missing();
  const live = data.appliedAt ? null : await planFor(tx, owner, id);
  if (
    live &&
    data.plan?.cost &&
    BigInt(data.plan.cost.amount) <= BigInt(live.plan.returnDeposit)
  )
    live.plan = withCost(live.plan, data.plan.cost);
  const plan = live?.plan ?? data.plan!;
  const fingerprint = hash([settlementPlan.parse(plan), historicalSigner]);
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
      (!data.exception &&
        data.acceptedBy !== historicalSigner &&
        !(data.offline && data.acceptedBy === owner)))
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

    liquidation: report,
    revision: hash([row.updatedAt, fingerprint, blockers, report]),
    blockers,
    plan,
    dispute: data.dispute,
    exception: !!data.exception,
    method: data.refund?.method,
    appliedAt: data.appliedAt,
  };
  return { row, data, view, live, owner, historicalSigner };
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

  async change(actor: string, id: string, input: SettlementInput) {
    try {
      return await this.db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "ContractSettlement" WHERE "contractId"=${id}::uuid FOR UPDATE`;
          // Receipts take the same invoice locks. Re-read balances after waiting.
          await tx.$queryRaw`SELECT id FROM "Invoice" WHERE "contractId"=${id}::uuid AND "issueStatus"<>'VOID' ORDER BY id FOR UPDATE`;
          const { row, data, view, live, owner, historicalSigner } =
            await inspect(tx, actor, id);
          if (actor !== owner) throw missing();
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
            next.fingerprint = hash([
              settlementPlan.parse(plan),
              historicalSigner,
            ]);
            delete next.acceptedBy;
            delete next.exception;
            delete next.offline;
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
            if (input.agreedOn > localDay()) throw stale();
            const agreed = input.action === "ACCEPT";
            await tx.offlineAgreement.create({
              data: {
                contractId: id,
                settlementId: row.id,
                kind: "SETTLEMENT",
                version: input.revision,
                recordedById: owner,
                outcome: agreed ? "AGREED" : "DISPUTED",
                agreedOn: new Date(input.agreedOn),
                evidence: input.evidence,
              },
            });
            if (agreed) {
              next.acceptedBy = owner;
              next.offline = true;
              delete next.dispute;
            } else {
              next.dispute = input.evidence;
              status = "DISPUTED";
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
