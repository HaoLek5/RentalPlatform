import { z } from "zod";
const hour = 3600000;
export const viewingDuration = hour / 2;
export const viewingNotice = 2 * hour;
export const viewingHorizon = 14 * 24 * hour;
export const responseWindow = 24 * hour;
export function viewingDeadline(createdAt: Date, startAt: Date) {
  return new Date(Math.min(+createdAt + responseWindow, +startAt));
}
// Server and browser share Vietnam's UTC+7 clock, independent of the device time zone.
export function viewingSlots(now: number) {
  const result: { day: string; time: string; startAt: string }[] = [];
  for (
    let ms =
      Math.ceil((now + viewingNotice) / viewingDuration) * viewingDuration;
    ms <= now + viewingHorizon;
    ms += viewingDuration
  ) {
    const local = new Date(ms + 7 * hour).toISOString();
    const time = local.slice(11, 16);
    if (time >= "07:00" && time < "21:00")
      result.push({
        day: local.slice(0, 10),
        time,
        startAt: new Date(ms).toISOString(),
      });
  }
  return result;
}
export const viewingInput = z.strictObject({
  startAt: z.iso.datetime({ precision: 3 }),
  message: z.string().trim().max(500).optional(),
});
const rev = { updatedAt: z.iso.datetime() };
const proposal = { ...rev, proposalId: z.uuid() };
const reason = z.string().trim().max(500);
export const viewingAction = z.discriminatedUnion("action", [
  z.strictObject({
    ...rev,
    action: z.literal("CANCEL"),
    reason: reason.min(1),
  }),
  z.strictObject({
    ...rev,
    action: z.literal("PROPOSE"),
    startAt: viewingInput.shape.startAt,
    reason: reason.optional(),
  }),
  z.strictObject({
    ...proposal,
    action: z.enum(["ACCEPT", "DECLINE", "WITHDRAW"]),
  }),
]);
export type ViewingAction = z.infer<typeof viewingAction>;
export const viewingReceipt = z.object({
  ...rev,
  change: z
    .object({
      id: z.uuid(),
      byMe: z.boolean(),
      startAt: z.iso.datetime(),
      endAt: z.iso.datetime(),
      deadline: z.iso.datetime(),
      reason: z.string().nullable(),
      status: z.enum([
        "PENDING",
        "ACCEPTED",
        "REJECTED",
        "CANCELLED",
        "EXPIRED",
      ]),
    })
    .nullable(),
  cancellationReason: z.string().nullable(),
  id: z.uuid(),
  status: z.enum(["PENDING", "CONFIRMED"]),
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  deadline: z.iso.datetime().nullable(),
  message: z.string().nullable(),
});
export const viewingState = z.object({
  serverTime: z.iso.datetime(),
  hasPhone: z.boolean(),
  rejectedStart: z.iso.datetime().nullable(),
  current: viewingReceipt.nullable(),
});
export type ViewingState = z.infer<typeof viewingState>;
export const ownerStatuses = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  REJECTED: "Đã từ chối",
  EXPIRED: "Hết hạn",
  CANCELLED: "Đã hủy",
  COMPLETED: "Đã xem phòng",
  NO_SHOW: "Không đến",
} as const;
export const calendarWeek = z.strictObject({
  from: z.iso.date().regex(/^[1-9]/),
});
export const calendarEvents = z.array(
  viewingReceipt.pick({ id: true, startAt: true, endAt: true }).extend({
    role: z.enum(["LANDLORD", "REQUESTER"]),
    title: z.string(),
    status: z.enum(["PENDING", "CONFIRMED", "COMPLETED", "NO_SHOW"]),
  }),
);
export const viewingAddress = z.object({ address: z.string() });
export const viewingNotices = z.object({
  unread: z.number(),
  total: z.number(),
  limit: z.number(),
  items: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      message: z.string(),
      createdAt: z.iso.datetime(),
      readAt: z.iso.datetime().nullable(),
    }),
  ),
});
export const viewingResult = z.strictObject({
  ...rev,
  action: z.enum(["COMPLETED", "NO_SHOW"]),
});
const status = z.enum([
  "COMPLETED",
  "NO_SHOW",
  "PENDING",
  "CONFIRMED",
  "REJECTED",
  "EXPIRED",
  "CANCELLED",
]);
export const viewingFilter = z.strictObject({
  status: status.default("PENDING"),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
});
export const viewingDecision = z.strictObject({
  action: z.enum(["CONFIRM", "REJECT"]),
  updatedAt: z.iso.datetime(),
});
export const ownerViewings = z.object({
  serverTime: z.iso.datetime(),
  page: z.number(),
  limit: z.number(),
  total: z.number(),
  items: z.array(
    viewingReceipt.extend({
      status,
      updatedAt: z.iso.datetime(),
      property: z.string(),
      unit: z.string(),
      guest: z.boolean().optional(),
      name: z.string(),
      phone: z.string().nullable(),
      title: z.string(),
      slug: z.string(),
    }),
  ),
});
export type OwnerViewing = z.infer<typeof ownerViewings>["items"][number];
export const myViewings = z.object({
  items: z.array(viewingReceipt.extend({ status, title: z.string() })),
  page: z.number(),
  total: z.number(),
  limit: z.number(),
});
export type ViewingSummary = z.infer<typeof myViewings>["items"][number];

export const guestViewingInput = viewingInput.extend({
  guestName: z.string().trim().min(2).max(100),
  guestPhone: z
    .string()
    .max(25)
    .transform((v) => v.replace(/[ .()-]/g, "").replace(/^\+84/, "0"))
    .pipe(z.string().regex(/^0\d{9}$/, "Số điện thoại không hợp lệ.")),
});
