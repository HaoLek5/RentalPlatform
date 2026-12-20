import { ConflictException, NotFoundException } from "@nestjs/common";
import { today } from "../contracts/lease-view";
import { nextTime, version, type Tx } from "../properties/unit-store";

const action = "MAINTENANCE_TAKE_OVER";
const chargeLocked = ["CONFIRMED", "BILLED", "DEDUCTED_FROM_DEPOSIT"];
export function pendingRepair(row: { status: string; costStatus: string }) {
  return (
    ["OPEN", "ACKNOWLEDGED", "IN_PROGRESS", "REOPENED"].includes(row.status) ||
    ["PENDING_CONFIRMATION", "DISPUTED"].includes(row.costStatus)
  );
}
export function transferable(row: { status: string; costStatus: string }) {
  return pendingRepair(row) && !chargeLocked.includes(row.costStatus);
}
// A zero tenant share alone is an editable proposal. A recorded takeover is final.
export async function takenOver(tx: Tx, ids: string[]) {
  if (!ids.length) return new Set<string>();
  const events = await tx.auditLog.findMany({
    where: { entityType: "MaintenanceRequest", action, entityId: { in: ids } },
    select: { entityId: true },
  });
  return new Set(events.map((e) => e.entityId));
}
export async function repairBlocker(tx: Tx, contractId: string) {
  const rows = await tx.maintenanceRequest.findMany({
    where: { contractId },
    select: { id: true, status: true, costStatus: true },
  });
  const pending = rows.filter(pendingRepair);
  const transferred = await takenOver(
    tx,
    pending.map((r) => r.id),
  );
  const count = pending.filter((r) => !transferred.has(r.id)).length;
  return count
    ? "Còn " +
        count +
        " yêu cầu bảo trì chưa xử lý hoặc chưa thống nhất chi phí. Vào Bảo trì để xử lý hoặc nhận trách nhiệm trước khi bàn giao."
    : null;
}
export function takeoverAllowed(contract: {
  status: string;
  contractSettlementAsContract: {
    finalizedAt: Date | null;
    settlementSnapshot: unknown;
  } | null;
}) {
  const settlement = contract.contractSettlementAsContract;
  return (
    ["ACTIVE", "ENDED", "TERMINATED"].includes(contract.status) &&
    !settlement?.finalizedAt &&
    !(settlement?.settlementSnapshot as { appliedAt?: string } | null)
      ?.appliedAt
  );
}
export async function takeOver(
  tx: Tx,
  owner: string,
  id: string,
  expected: string,
  reason: string,
) {
  const where = {
    id,
    contract: { createdById: owner, unit: { property: { ownerId: owner } } },
  };
  const first = await tx.maintenanceRequest.findFirst({
    where,
    select: { contractId: true },
  });
  if (!first) throw new NotFoundException("Không tìm thấy yêu cầu.");
  const { contractId } = first;
  await tx.$queryRaw`SELECT id FROM "Contract" WHERE id=${contractId}::uuid FOR UPDATE`;
  const r = await tx.maintenanceRequest.findFirst({
    where: { ...where, contractId },
    select: {
      updatedAt: true,
      status: true,
      costStatus: true,
      totalCost: true,
      tenantCost: true,
      responsibility: true,
      reportedById: true,
      contract: {
        select: {
          status: true,
          contractSettlementAsContract: {
            select: { settlementSnapshot: true, finalizedAt: true },
          },
        },
      },
    },
  });

  if (
    !r ||
    !transferable(r) ||
    !takeoverAllowed(r.contract) ||
    (await takenOver(tx, [id])).has(id)
  )
    throw new ConflictException("Không thể nhận trách nhiệm cho yêu cầu này.");
  version(r.updatedAt, expected);
  const updatedAt = nextTime(r.updatedAt);
  const result = await tx.maintenanceRequest.updateMany({
    where: { id, updatedAt: r.updatedAt },
    data: {
      updatedAt,
      responsibility: "LANDLORD",
      tenantCost: r.totalCost === null ? null : 0,
      costStatus: "NOT_REQUIRED",
      costConfirmedAt: null,
      costConfirmedById: null,
    },
  });
  if (!result.count)
    throw new ConflictException("Yêu cầu đã thay đổi. Hãy tải lại.");
  await tx.auditLog.create({
    data: {
      actorId: owner,
      entityType: "MaintenanceRequest",
      entityId: id,
      action,
      reason,
      createdAt: updatedAt,
      beforeData: {
        responsibility: r.responsibility,
        costStatus: r.costStatus,
        tenantCost: r.tenantCost?.toFixed() ?? null,
      },
      afterData: {
        status: r.status,
        responsibility: "LANDLORD",
        tenantCost: "0",
        costStatus: "NOT_REQUIRED",
      },
    },
  });
  const day = today();
  const representatives = await tx.contractMember.findMany({
    where: {
      contractId,
      role: "PRIMARY",
      confirmationStatus: "CONFIRMED",
      moveInDate: { lte: day },
      OR: [{ moveOutDate: null }, { moveOutDate: { gt: day } }],
    },
    select: { confirmedById: true, resident: { select: { userId: true } } },
  });
  const recipients = new Set([r.reportedById]);
  for (const m of representatives)
    if (m.confirmedById && m.confirmedById === m.resident.userId)
      recipients.add(m.confirmedById);
  await tx.notification.createMany({
    data: [...recipients].map((userId) => ({
      type: "MAINTENANCE" as const,
      userId,
      title: "Chủ trọ nhận trách nhiệm",
      message:
        "Chủ trọ sẽ chịu toàn bộ chi phí yêu cầu bảo trì. Người thuê không phải trả.",
      data: { contractId, requestId: id },
      deduplicationKey: "maintenance:takeover:" + id + ":" + userId,
    })),
  });
  return { id, status: r.status, updatedAt: updatedAt.toISOString() };
}
