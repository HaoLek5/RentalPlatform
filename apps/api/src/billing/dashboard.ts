import { NotFoundException } from "@nestjs/common";
import { localDay, ownerDashboard } from "@rent/shared";
import type { Prisma } from "@rent/database";
import type { Tx } from "../properties/unit-store";
import { issuedDebts } from "./invoices";

export async function dashboard(tx: Tx, ownerId: string, propertyId?: string) {
  const asOf = localDay(),
    today = new Date(asOf),
    until = new Date(+today + 30 * 86400000);
  const properties = await tx.property.findMany({
    where: { ownerId },
    select: { id: true, name: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  if (propertyId && !properties.some((p) => p.id === propertyId))
    throw new NotFoundException("Không tìm thấy khu trọ.");
  const scope = { property: { ownerId }, propertyId };
  const units = await tx.unit.findMany({
    where: {
      ...scope,
      archivedAt: null,
      property: { ownerId, status: { not: "ARCHIVED" } },
    },
    select: {
      operationalStatus: true,
      property: { select: { status: true } },
      contractAsUnit: {
        where: { status: "ACTIVE" },
        select: { id: true },
        take: 1,
      },
    },
  });
  const rooms = { occupied: 0, available: 0, unavailable: 0 };
  for (const u of units) {
    if (u.contractAsUnit.length) rooms.occupied++;
    else if (u.operationalStatus === "READY" && u.property.status === "ACTIVE")
      rooms.available++;
    else rooms.unavailable++;
  }
  const room = { code: true, property: { select: { name: true } } } as const;
  const due = await tx.contract.findMany({
    where: {
      unit: scope,
      status: "ACTIVE",
      OR: [
        { confirmedMoveOutDate: { lte: until } },
        { confirmedMoveOutDate: null, endDate: { lte: until } },
      ],
    },
    select: {
      code: true,
      confirmedMoveOutDate: true,
      endDate: true,
      unit: { select: room },
    },
  });
  const deadlines = due
    .map((c) => ({
      code: c.code,
      property: c.unit.property.name,
      unit: c.unit.code,
      date: (c.confirmedMoveOutDate ?? c.endDate!).toISOString().slice(0, 10),
      confirmed: !!c.confirmedMoveOutDate,
    }))
    .sort(
      (a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code),
    );
  const overdue = deadlines.filter((c) => c.date < asOf).length;
  const open: Prisma.MaintenanceRequestWhereInput = {
    contract: { unit: scope },
    status: { in: ["OPEN", "ACKNOWLEDGED", "IN_PROGRESS", "REOPENED"] },
  };
  const work = await tx.maintenanceRequest.findMany({
    where: open,
    select: {
      id: true,
      title: true,
      priority: true,
      contract: { select: { unit: { select: room } } },
    },
    orderBy: [{ priority: "desc" }, { createdAt: "asc" }, { id: "asc" }],
    take: 5,
  });
  const active = await tx.maintenanceRequest.count({ where: open });
  const urgent = await tx.maintenanceRequest.count({
    where: { ...open, priority: "URGENT" },
  });
  const { rows, totals } = await issuedDebts(tx, ownerId, asOf, propertyId);
  const revenue = new Map<string, bigint>();
  for (const r of rows)
    revenue.set(
      r.period,
      (revenue.get(r.period) ?? 0n) + BigInt(r.totalAmount),
    );
  const months = Array.from({ length: 6 }, (_, i) => {
    const period = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 5 + i, 1),
    )
      .toISOString()
      .slice(0, 7);
    return { period, revenue: String(revenue.get(period) ?? 0n) };
  });
  return ownerDashboard.parse({
    asOf,
    properties,
    rooms,
    months,
    debt: totals,
    leases: {
      due: deadlines.length - overdue,
      overdue,
      items: deadlines.slice(0, 5),
    },
    repairs: {
      active,
      urgent,
      items: work.map((r) => ({
        id: r.id,
        title: r.title,
        urgent: r.priority === "URGENT",
        property: r.contract.unit.property.name,
        unit: r.contract.unit.code,
      })),
    },
  });
}
