import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@rent/database";
import type { CostDecision, RepairCost } from "@rent/shared";
import { Database } from "../database";
import { takenOver } from "./responsibility";
import { today } from "../contracts/lease-view";
import { version, nextTime, type Tx } from "../properties/unit-store";

const missing = () =>
  new NotFoundException("Không tìm thấy chi phí bảo trì phù hợp.");
const conflict = () =>
  new ConflictException(
    "Trạng thái chi phí đã thay đổi hoặc không còn cho phép cập nhật.",
  );
async function parties(tx: Tx, id: string, actor: string) {
  const day = today();
  const c = await tx.contract.findUnique({
    where: { id },
    select: {
      createdById: true,
      status: true,
      actualMoveInDate: true,
      actualMoveOutDate: true,
      unit: { select: { property: { select: { ownerId: true } } } },
      contractMemberAsContract: {
        where: {
          role: "PRIMARY",
          confirmationStatus: "CONFIRMED",
          moveInDate: { lte: day },
          OR: [{ moveOutDate: null }, { moveOutDate: { gt: day } }],
        },
        select: {
          confirmedById: true,
          resident: { select: { ownerId: true, userId: true } },
        },
      },
    },
  });
  if (!c || c.createdById !== c.unit.property.ownerId) throw missing();
  const active =
    c.status === "ACTIVE" &&
    !!c.actualMoveInDate &&
    c.actualMoveInDate <= day &&
    !c.actualMoveOutDate;
  const owner = c.createdById;
  const m = c.contractMemberAsContract[0];
  const tenant =
    active &&
    m &&
    m.resident.ownerId === owner &&
    m.confirmedById === m.resident.userId &&
    m.confirmedById !== owner
      ? m.confirmedById
      : null;
  if (actor !== owner && actor !== tenant) throw missing();
  return { active, owner, tenant };
}
const invoiceLock = ["BILLED", "DEDUCTED_FROM_DEPOSIT", "CONFIRMED"];
@Injectable()
export class RepairCosts {
  constructor(private db: Database) {}
  list(actor: string, id: string) {
    return this.db.$transaction(
      async (tx) => {
        const { owner, tenant, active } = await parties(tx, id, actor);
        // Cost approval never grants access to the original reporter’s description or images.
        const rows = await tx.maintenanceRequest.findMany({
          where: {
            contractId: id,
            status: { in: ["RESOLVED", "CLOSED"] },
            ...(owner === actor ? {} : { totalCost: { not: null } }),
          },
          select: {
            id: true,
            category: true,
            location: true,
            updatedAt: true,
            resolvedAt: true,
            totalCost: true,
            tenantCost: true,
            costStatus: true,
            costConfirmedAt: true,
          },
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        });
        const transferred = await takenOver(
          tx,
          rows.map((r) => r.id),
        );
        const notes = await tx.auditLog.findMany({
          where: {
            entityType: "MaintenanceRequest",
            entityId: { in: rows.map((r) => r.id) },
            action: { in: ["COST_PROPOSE", "COST_DISPUTE"] },
          },
          select: { entityId: true, action: true, reason: true },
          orderBy: { createdAt: "desc" },
          distinct: ["entityId", "action"],
        });
        const reasons = new Map(
          notes.map((n) => [n.entityId + n.action, n.reason]),
        );
        return {
          active,
          linked: !!tenant,
          rows: rows.map((r): RepairCost => ({
            id: r.id,
            category: r.category,
            location: r.location,
            updatedAt: r.updatedAt.toISOString(),
            resolvedAt: r.resolvedAt?.toISOString() ?? null,
            totalCost: r.totalCost?.toFixed() ?? null,
            tenantCost: r.tenantCost?.toFixed() ?? null,
            costStatus: r.costStatus,
            confirmedAt: r.costConfirmedAt?.toISOString() ?? null,
            reason: transferred.has(r.id)
              ? "Chủ trọ đã nhận toàn bộ trách nhiệm."
              : (reasons.get(r.id + "COST_PROPOSE") ?? null),
            dispute:
              r.costStatus === "DISPUTED"
                ? (reasons.get(r.id + "COST_DISPUTE") ?? null)
                : null,
          })),
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  change(actor: string, id: string, requestId: string, input: CostDecision) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Contract" WHERE id=${id}::uuid FOR UPDATE`;
      const { active, owner, tenant } = await parties(tx, id, actor);
      if (actor !== (input.action === "PROPOSE" ? owner : tenant))
        throw missing();
      if (!active) throw new ConflictException("Hợp đồng không còn đang thuê.");
      const row = await tx.maintenanceRequest.findFirst({
        where: { id: requestId, contractId: id },
        select: {
          updatedAt: true,
          status: true,
          costStatus: true,
          totalCost: true,
          tenantCost: true,
        },
      });
      if (!row) throw missing();
      version(row.updatedAt, input.updatedAt);
      if ((await takenOver(tx, [requestId])).has(requestId))
        throw new ConflictException(
          "Chủ trọ đã nhận trách nhiệm, không thể phân bổ lại chi phí.",
        );
      if (row.status !== "RESOLVED" || invoiceLock.includes(row.costStatus))
        throw conflict();
      const updatedAt = nextTime(row.updatedAt);
      let fields: Prisma.MaintenanceRequestUncheckedUpdateManyInput;
      if (input.action === "PROPOSE") {
        const total = BigInt(input.totalCost),
          share = BigInt(input.tenantCost);
        if (share > total)
          throw new BadRequestException(
            "Phần người thuê trả vượt tổng chi phí.",
          );
        if (share && !tenant)
          throw new ConflictException(
            "Cần đại diện đang ở đã xác nhận để phân bổ cho người thuê.",
          );
        fields = {
          totalCost: input.totalCost,
          tenantCost: input.tenantCost,
          responsibility: !share
            ? "LANDLORD"
            : share === total
              ? "TENANT"
              : "SHARED",
          costStatus: share ? "PENDING_CONFIRMATION" : "NOT_REQUIRED",
          costConfirmedAt: null,
          costConfirmedById: null,
        };
      } else {
        if (
          row.costStatus !== "PENDING_CONFIRMATION" ||
          !row.tenantCost?.isPositive()
        )
          throw conflict();
        fields =
          input.action === "CONFIRM"
            ? {
                costStatus: "CONFIRMED",
                costConfirmedAt: updatedAt,
                costConfirmedById: actor,
              }
            : { costStatus: "DISPUTED", responsibility: "DISPUTED" };
      }
      const result = await tx.maintenanceRequest.updateMany({
        where: {
          id: requestId,
          contractId: id,
          updatedAt: row.updatedAt,
          status: "RESOLVED",
          costStatus: row.costStatus,
        },
        data: { ...fields, updatedAt },
      });
      if (!result.count) throw conflict();
      await tx.auditLog.create({
        data: {
          actorId: actor,
          entityId: requestId,
          entityType: "MaintenanceRequest",
          action: "COST_" + input.action,
          reason: "reason" in input ? input.reason : null,
          createdAt: updatedAt,
          afterData: {
            status: String(fields.costStatus),
            updatedAt: updatedAt.toISOString(),
            totalCost:
              input.action === "PROPOSE"
                ? input.totalCost
                : (row.totalCost?.toFixed() ?? null),
            tenantCost:
              input.action === "PROPOSE"
                ? input.tenantCost
                : (row.tenantCost?.toFixed() ?? null),
          },
        },
      });
      const recipient = actor === owner ? tenant : owner;
      if (recipient)
        await tx.notification.create({
          data: {
            type: "MAINTENANCE",
            title: "Chi phí bảo trì",
            message: {
              PROPOSE: "Chủ trọ đã cập nhật phân bổ chi phí.",
              CONFIRM: "Đại diện đã xác nhận chi phí.",
              DISPUTE: "Đại diện đã phản đối chi phí.",
            }[input.action],
            userId: recipient,
            data: { requestId, contractId: id },
            deduplicationKey:
              "maintenance:cost:" + requestId + ":" + updatedAt.toISOString(),
          },
        });
      return {
        id: requestId,
        costStatus: fields.costStatus,
        updatedAt: updatedAt.toISOString(),
      };
    });
  }
}
