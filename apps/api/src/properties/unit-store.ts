import { ConflictException, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@rent/database";
import type { UnitView } from "@rent/shared";
export type Tx = Prisma.TransactionClient;
export const unitSelect = {
  id: true,
  propertyId: true,
  code: true,
  name: true,
  floor: true,
  area: true,
  maxOccupants: true,
  suggestedRent: true,
  suggestedDeposit: true,
  bedroomCount: true,
  bathroomCount: true,
  description: true,
  operationalStatus: true,
  archivedAt: true,
  updatedAt: true,
  _count: { select: { contractAsUnit: true, roomShareAsUnit: true } },
  contractAsUnit: {
    where: { status: { in: ["ACTIVE", "SCHEDULED"] } },
    select: { status: true },
  },
  roomShareAsUnit: {
    where: {
      status: "PUBLISHED",
      slug: { startsWith: "share-" },
      expiresAt: null,
    },
    select: { id: true },
  },
} satisfies Prisma.UnitSelect;

type Row = Prisma.UnitGetPayload<{ select: typeof unitSelect }>;
export function dto(row: Row, whole: boolean): UnitView {
  const {
    updatedAt,
    area,
    suggestedRent,
    suggestedDeposit,
    archivedAt,
    operationalStatus,
    _count,
    contractAsUnit,
    roomShareAsUnit,
    ...rest
  } = row;
  return {
    ...rest,
    updatedAt: updatedAt.toISOString(),
    area: area.toFixed(),
    suggestedRent: suggestedRent.toFixed(),
    suggestedDeposit: suggestedDeposit?.toFixed() ?? null,
    status: archivedAt ? "ARCHIVED" : operationalStatus,
    codeLocked:
      whole || _count.contractAsUnit > 0 || _count.roomShareAsUnit > 0,
    occupied: contractAsUnit.some((c) => c.status === "ACTIVE"),
    scheduled: contractAsUnit.some((c) => c.status === "SCHEDULED"),
    published: roomShareAsUnit.length > 0,
  };
}
export const nextTime = (v: Date) =>
  new Date(Math.max(Date.now(), v.getTime() + 1));
export function version(current: Date, expected: string) {
  if (current.getTime() !== Date.parse(expected))
    throw new ConflictException({
      reason: "STALE_VERSION",
      message: "Dữ liệu đã thay đổi. Hãy đối chiếu bản mới trước khi lưu.",
    });
}
export const missing = () =>
  new NotFoundException("Không tìm thấy phòng hoặc khu trọ.");
// Always lock the owning property first, including for a single-room write.
// This serializes code allocation, parent archival and WHOLE edits with 5A.
export async function property(
  tx: Tx,
  ownerId: string,
  id: string,
  lock = false,
) {
  if (lock) {
    const found = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "Property" WHERE id=${id}::uuid AND "ownerId"=${ownerId}::uuid FOR UPDATE`;
    if (!found.length) throw missing();
  }
  const row = await tx.property.findFirst({
    where: { id, ownerId },
    select: { id: true, type: true, status: true, updatedAt: true },
  });
  if (!row) throw missing();
  return row;
}
export async function unit(tx: Tx, ownerId: string, id: string, lock = false) {
  const target = await tx.unit.findFirst({
    where: { id, property: { ownerId } },
    select: { propertyId: true },
  });
  if (!target) throw missing();
  const parent = await property(tx, ownerId, target.propertyId, lock);
  if (lock)
    await tx.$queryRaw`SELECT id FROM "Unit" WHERE id=${id}::uuid FOR UPDATE`;
  const row = await tx.unit.findFirst({
    where: { id, propertyId: parent.id },
    select: unitSelect,
  });
  if (!row) throw missing();
  return { parent, row, view: dto(row, parent.type === "WHOLE_HOUSE") };
}
export async function touch(tx: Tx, parent: { id: string; updatedAt: Date }) {
  await tx.property.update({
    where: { id: parent.id },
    data: { updatedAt: nextTime(parent.updatedAt) },
  });
}
export async function log(
  tx: Tx,
  actorId: string | null,
  entityId: string,
  action: string,
  afterData: Prisma.InputJsonObject,
  entityType = "Unit",
) {
  await tx.auditLog.create({
    data: { actorId, entityType, entityId, action, afterData },
  });
}
