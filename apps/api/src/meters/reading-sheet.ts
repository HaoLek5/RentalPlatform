import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { localDay, monthVN, type ReadingRow } from "@rent/shared";
import { property, type Tx } from "../properties/unit-store";

export const missing = () =>
  new NotFoundException("Không tìm thấy chỉ số hoặc hợp đồng đang ở.");
export const vnDate = (at: Date) =>
  new Date(+at + 7 * 3600000).toISOString().slice(0, 10);
export const periodDate = (period: string) => new Date(period + "-01");
export async function residentScope(tx: Tx, userId: string, id: string) {
  const day = new Date(localDay());
  const membership = {
    confirmationStatus: "CONFIRMED" as const,
    confirmedById: userId,
    resident: { userId, archivedAt: null },
    moveInDate: { lte: day },
    OR: [{ moveOutDate: null }, { moveOutDate: { gt: day } }],
  };
  const c = await tx.contract.findFirst({
    where: {
      id,
      status: "ACTIVE",
      actualMoveInDate: { lte: day },
      contractMemberAsContract: { some: membership },
    },
    select: {
      unit: {
        select: { propertyId: true, property: { select: { ownerId: true } } },
      },
      createdById: true,
      contractMemberAsContract: {
        where: membership,
        select: { resident: { select: { ownerId: true } } },
      },
    },
  });
  if (
    !c ||
    !c.contractMemberAsContract.some(
      (m) => m.resident.ownerId === c.createdById,
    ) ||
    c.createdById !== c.unit.property.ownerId ||
    c.createdById === userId
  )
    throw missing();
  return { owner: c.createdById, propertyId: c.unit.propertyId };
}
export async function sheet(
  tx: Tx,
  owner: string,
  propertyId: string,
  period: string,
  scope?: { id: string; userId: string },
  lock = false,
  recordingAt?: Date,
): Promise<ReadingRow[]> {
  if (period > monthVN())
    throw new BadRequestException("Không thể chốt kỳ tương lai.");
  const p = await property(tx, owner, propertyId, lock);
  if (p.status !== "ACTIVE")
    throw new ConflictException("Khu trọ không hoạt động.");
  if (scope) {
    const verified = await residentScope(tx, scope.userId, scope.id);
    if (verified.propertyId !== propertyId || verified.owner !== owner)
      throw missing();
  }
  const first = periodDate(period);
  const recordingDay = recordingAt ? new Date(vnDate(recordingAt)) : null;
  const next = new Date(first);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const contracts = await tx.contract.findMany({
    where: {
      id: scope?.id,
      createdById: owner,
      status: "ACTIVE",
      actualMoveInDate: recordingDay ? { lte: recordingDay } : { lt: next },
      unit: {
        propertyId,
        archivedAt: null,
        operationalStatus: { not: "INACTIVE" },
      },
    },
    select: {
      id: true,
      actualMoveInDate: true,
      unitId: true,
      unit: { select: { code: true } },
      contractServiceAsContract: {
        where: {
          billingMethod: "METERED",
          effectiveFrom: recordingDay ? { lte: recordingDay } : { lt: next },
          OR: [
            { effectiveTo: null },
            { effectiveTo: { gt: recordingDay ?? first } },
          ],
        },
        select: { category: true },
      },
    },
    orderBy: { unit: { code: "asc" } },
  });
  const rooms = new Map(contracts.map((c) => [c.unitId, c]));
  const meters = await tx.meter.findMany({
    where: {
      unitId: { in: [...rooms.keys()] },
      OR: [
        {
          status: "ACTIVE",
          installedAt: {
            lt: new Date(next.toISOString().slice(0, 10) + "T00:00:00+07:00"),
          },
        },
        {
          meterReadingAsMeter: {
            some: { billingPeriod: first, readingType: "PERIODIC" },
          },
        },
      ],
    },
    orderBy: { type: "asc" },
    select: {
      id: true,
      type: true,
      serialNumber: true,
      unitId: true,
      status: true,
      installedAt: true,
      updatedAt: true,
    },
  });
  const reads = await tx.meterReading.findMany({
    where: {
      meterId: { in: meters.map((m) => m.id) },
      contractId: { in: contracts.map((c) => c.id) },
      status: { not: "SUPERSEDED" },
    },
    orderBy: [{ readingAt: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      contractId: true,
      meterId: true,
      readingType: true,
      readingAt: true,
      billingPeriod: true,
      approvedValue: true,
      submittedValue: true,
      status: true,
      source: true,
      updatedAt: true,
      photoId: true,
      submittedById: true,
      rejectionReason: true,
      adjustmentReason: true,
    },
  });
  const groups = new Map<string, typeof reads>();
  for (const r of reads) {
    const group = groups.get(r.meterId) ?? [];
    group.push(r);
    groups.set(r.meterId, group);
  }
  const rows: ReadingRow[] = [];
  for (const m of meters) {
    const c = rooms.get(m.unitId)!;
    if (!c.contractServiceAsContract.some((s) => s.category === m.type))
      continue;
    const all = (groups.get(m.id) ?? []).filter((r) => r.contractId === c.id);
    const periodRows = all.filter(
      (r) =>
        r.readingType === "PERIODIC" && r.billingPeriod?.getTime() === +first,
    );
    const r = periodRows.find((v) => v.status !== "REJECTED") ?? periodRows[0];
    if (m.status !== "ACTIVE" && !r) continue;
    const previous = all.find(
      (v) =>
        v.status === "APPROVED" &&
        (!r || r.status === "REJECTED" || v.readingAt < r.readingAt),
    );
    const blocked =
      m.status !== "ACTIVE"
        ? "Chu kỳ đã đóng"
        : all.some((v) => v.readingType === "MOVE_OUT")
          ? "Đã chốt trả phòng"
          : !all.some(
                (v) =>
                  v.readingType === "MOVE_IN" ||
                  v.readingType === "METER_INSTALLATION",
              )
            ? "Thiếu mốc nhận phòng"
            : all.some((v) => v.status === "PENDING" && v.id !== r?.id)
              ? "Còn kỳ khác chờ duyệt"
              : previous && vnDate(previous.readingAt).slice(0, 7) > period
                ? "Đã có mốc sau kỳ này"
                : null;
    rows.push({
      room: c.unit.code,
      contractId: c.id,
      meterId: m.id,
      type: m.type,
      serial: m.serialNumber,
      updatedAt: m.updatedAt.toISOString(),
      previous: previous?.approvedValue?.toFixed() ?? null,
      previousAt: previous?.readingAt.toISOString() ?? null,
      blocked,
      entry:
        r && r.status !== "SUPERSEDED"
          ? {
              id: r.id,
              status: r.status,
              source: r.source,
              submitted: r.submittedValue.toFixed(),
              approved: r.approvedValue?.toFixed() ?? null,
              at: r.readingAt.toISOString(),
              reason: r.rejectionReason ?? r.adjustmentReason,
              photo:
                !!r.photoId && (!scope || scope.userId === r.submittedById),
              updatedAt: r.updatedAt.toISOString(),
            }
          : null,
    });
  }
  return rows.sort((a, b) =>
    a.room.localeCompare(b.room, "vi", { numeric: true }),
  );
}
