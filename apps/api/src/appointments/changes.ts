import { ConflictException } from "@nestjs/common";
import { viewingDeadline, responseWindow } from "@rent/shared";
import type { Tx } from "../properties/unit-store";
export async function lockPeople(tx: Tx, first: string, second: string | null) {
  // Always serialize the two participants in UUID order across both roles.
  const participants = await tx.$queryRaw<
    { id: string; status: string; deletedAt: Date | null }[]
  >`
 SELECT id,status,"deletedAt" FROM "User" WHERE id IN (${first}::uuid,${second}::uuid) ORDER BY id FOR NO KEY UPDATE`;
  if (
    participants.length !== (second ? 2 : 1) ||
    participants.some((p) => p.status !== "ACTIVE" || p.deletedAt)
  )
    throw new ConflictException("Tài khoản tham gia không còn hoạt động.");
}
export async function ensureFree(
  tx: Tx,
  ids: string[],
  startAt: Date,
  endAt: Date,
  ignore?: string,
) {
  const conflict = await tx.appointment.findFirst({
    where: {
      status: "CONFIRMED",
      ...(ignore ? { id: { not: ignore } } : {}),
      startAt: { lt: endAt },
      endAt: { gt: startAt },
      OR: [{ landlordId: { in: ids } }, { requesterId: { in: ids } }],
    },
    select: { id: true },
  });
  if (conflict)
    throw new ConflictException(
      "Bạn hoặc người xem đã có lịch xác nhận trùng giờ.",
    );
}
export const lastChange = {
  orderBy: { createdAt: "desc" as const },
  take: 1,
  select: {
    id: true,
    requestedById: true,
    proposedStartAt: true,
    proposedEndAt: true,
    reason: true,
    createdAt: true,
    status: true,
    originalStartAt: true,
  },
};
type Change = {
  id: string;
  requestedById: string;
  proposedStartAt: Date;
  proposedEndAt: Date;
  reason: string | null;
  createdAt: Date;
  status: string;
  originalStartAt: Date;
};
export function changeDeadline(
  c: Change,
  parent: { status: string; createdAt: Date },
) {
  return new Date(
    Math.min(
      +viewingDeadline(c.createdAt, c.proposedStartAt),
      +c.originalStartAt,
      parent.status === "PENDING"
        ? +parent.createdAt + responseWindow
        : Infinity,
    ),
  );
}
export function changeView(
  c: Change | undefined,
  actor: string,
  parent: { status: string; createdAt: Date },
) {
  if (!c) return null;
  const deadline = changeDeadline(c, parent);
  return {
    id: c.id,
    byMe: c.requestedById === actor,
    startAt: c.proposedStartAt,
    endAt: c.proposedEndAt,
    reason: c.reason,
    status:
      c.status === "PENDING" && deadline <= new Date() ? "EXPIRED" : c.status,
    deadline,
  };
}

export async function lockGuest(tx: Tx, phone: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${phone}))`;
}
