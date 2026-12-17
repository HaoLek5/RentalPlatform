import { ConflictException } from "@nestjs/common";
import { repairCategories } from "@rent/shared";
import type { Tx } from "../properties/unit-store";

const conflict = () =>
  new ConflictException(
    "Chi phí bảo trì đã thay đổi hoặc đã được đưa vào hóa đơn hay cọc.",
  );
export async function availableRepairs(
  tx: Tx,
  contractId: string,
  excludeDraft?: string,
) {
  const rows = await tx.maintenanceRequest.findMany({
    where: {
      contractId,
      status: { in: ["RESOLVED", "CLOSED"] },
      costStatus: "CONFIRMED",
      costConfirmedById: { not: null },
      costConfirmedAt: { not: null },
      tenantCost: { gt: 0 },
      invoiceItemAsMaintenanceRequest: {
        none: {
          invoice: {
            issueStatus: { not: "VOID" },
            ...(excludeDraft ? { id: { not: excludeDraft } } : {}),
          },
        },
      },
      depositTransactionAsMaintenanceRequest: { none: {} },
    },
    select: { id: true, category: true, tenantCost: true },
    orderBy: { id: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    name: "Bảo trì · " + repairCategories[r.category] + " #" + r.id.slice(0, 8),
    amount: r.tenantCost!.toFixed(),
  }));
}
export async function markRepair(
  tx: Tx,
  owner: string,
  contractId: string,
  id: string,
  amount: string,
  target: "BILLED" | "DEDUCTED_FROM_DEPOSIT" | "CONFIRMED",
) {
  const result = await tx.maintenanceRequest.updateMany({
    where: {
      id,
      contractId,
      costStatus: target === "CONFIRMED" ? "BILLED" : "CONFIRMED",
      tenantCost: amount,
      ...(target === "CONFIRMED"
        ? {}
        : { status: { in: ["RESOLVED", "CLOSED"] } }),
      depositTransactionAsMaintenanceRequest: { none: {} },
    },
    data: { costStatus: target },
  });
  if (!result.count) throw conflict();
  await tx.auditLog.create({
    data: {
      entityType: "MaintenanceRequest",
      entityId: id,
      actorId: owner,
      action: "REPAIR_" + target,
      afterData: { amount, costStatus: target },
    },
  });
}
export function selectedRepairs(
  available: Awaited<ReturnType<typeof availableRepairs>>,
  ids: string[],
) {
  const selected = available.filter((r) => ids.includes(r.id));
  if (selected.length !== ids.length) throw conflict();
  return selected;
}
