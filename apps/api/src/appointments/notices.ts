import { Prisma } from "@rent/database";
import type { Tx } from "../properties/unit-store";
import { responseWindow } from "@rent/shared";

const titles = {
  REQUEST: "Yêu cầu xem phòng mới",
  CONFIRM: "Lịch xem phòng đã được xác nhận",
  REJECT: "Yêu cầu xem phòng bị từ chối",
  CANCEL: "Lịch xem phòng đã hủy",
  PROPOSE: "Có đề xuất đổi giờ xem phòng",
  ACCEPT: "Giờ xem phòng đã thay đổi",
  DECLINE: "Đề xuất đổi giờ bị từ chối",
  WITHDRAW: "Đề xuất đổi giờ đã được rút",
  EXPIRED: "Yêu cầu xem phòng hết hạn",
  CLOSED: "Chủ trọ đã đóng tin",
  BLOCKED: "Tin đã bị khóa",
  RENTED: "Phòng đã có hợp đồng mới",
};
type Event = keyof typeof titles;
type Row = {
  id: string;
  landlordId: string;
  requesterId: string | null;
  startAt: Date;
  updatedAt: Date;
};
function entries(row: Row, action: Event, actor?: string, proposed?: Date) {
  const stamp = (d: Date) =>
    d.toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  const cancelled = ["CLOSED", "BLOCKED", "RENTED"].includes(action);
  return [row.landlordId, row.requesterId]
    .filter((id): id is string => !!id && id !== actor)
    .map((userId) => ({
      userId,
      type: "APPOINTMENT" as const,
      title: cancelled ? titles.CANCEL : titles[action],
      message:
        (cancelled ? titles[action] + ". " : "") +
        (userId === row.landlordId ? "Đón khách" : "Đi xem") +
        " lúc " +
        stamp(row.startAt) +
        (proposed ? ". Giờ đề xuất " + stamp(proposed) : "") +
        " (giờ Việt Nam).",
      deduplicationKey: [row.id, action, +row.updatedAt].join(":"),
      data: {
        appointmentId: row.id,
        owner: userId === row.landlordId,
        event: action,
        next: new Date().toISOString(),
        attempts: 0,
      },
    }));
}
export async function notifyViewing(
  tx: Tx,
  id: string,
  action: Event,
  actor: string | undefined,
  proposed?: Date,
) {
  const row = await tx.appointment.findUniqueOrThrow({ where: { id } });
  await tx.notification.createMany({
    data: entries(row, action, actor, proposed),
    skipDuplicates: true,
  });
}

// Call after locking the listing or unit. Lock appointments before touching proposals.
export async function closeViewings(
  tx: Tx,
  reason: "RENTED" | "BLOCKED" | "CLOSED" | "EXPIRED",
  ids: string[],
  now: Date,
) {
  if (!ids.length) return;
  const expiry = reason === "EXPIRED";
  const scope = reason === "RENTED" ? Prisma.sql`l."unitId"` : Prisma.sql`l.id`;
  const rows = await tx.$queryRaw<
    (Row & { status: string; createdAt: Date })[]
  >`
 SELECT a.id,a."landlordId",a."requesterId",a."startAt",a."createdAt",a."updatedAt",a.status
 FROM "Appointment" a JOIN "Listing" l ON l.id=a."listingId"
 WHERE ${scope} IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
 AND (a.status='PENDING' OR (${!expiry} AND a.status='CONFIRMED' AND a."startAt">${now}))
 ORDER BY a.id FOR UPDATE OF a`;
  for (const expired of [true, false]) {
    const batch = rows.filter(
      (r) =>
        (r.status === "PENDING" &&
          (expiry ||
            r.startAt <= now ||
            +r.createdAt + responseWindow <= +now)) === expired,
    );
    if (!batch.length) continue;
    const keys = { in: batch.map((r) => r.id) };
    const status = expired ? "EXPIRED" : "CANCELLED";
    await tx.appointmentReschedule.updateMany({
      where: { appointmentId: keys, status: "PENDING" },
      data: { status, respondedAt: now },
    });
    await tx.appointment.updateMany({
      where: { id: keys },
      data: { status, cancellationReason: expired ? null : titles[reason] },
    });
    await tx.auditLog.createMany({
      data: batch.map((r) => ({
        entityType: "Appointment",
        entityId: r.id,
        action: expired ? "APPOINTMENT_EXPIRE" : "APPOINTMENT_AUTO_CANCEL",
        afterData: { status, reason },
      })),
    });
    await tx.notification.createMany({
      data: batch.flatMap((r) => entries(r, expired ? "EXPIRED" : reason)),
      skipDuplicates: true,
    });
  }
}
