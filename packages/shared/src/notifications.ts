import { z } from "zod";

export const noticeLabels = {
  APPOINTMENT: "Lịch xem phòng",
  REVIEW: "Đánh giá",
  MAINTENANCE: "Bảo trì",
  MOVE_OUT: "Trả phòng và quyết toán",
  INVITATION: "Lời mời",
  CONTRACT_EXPIRING: "Hợp đồng sắp hết hạn",
  METER_REMINDER: "Nhắc gửi chỉ số",
  METER_REJECTED: "Chỉ số bị từ chối",
  INVOICE_ISSUED: "Hóa đơn",
  PAYMENT_DUE: "Đến hạn thanh toán",
  PAYMENT_CONFIRMED: "Đã nhận thanh toán",
  MODERATION: "Kiểm duyệt",
} as const;
export const noticeKind = z.enum(
  Object.keys(noticeLabels) as [
    keyof typeof noticeLabels,
    ...(keyof typeof noticeLabels)[],
  ],
);
export type NoticeKind = z.infer<typeof noticeKind>;
export const noticeLimit = 10;
export const noticeFilter = z.strictObject({
  type: noticeKind.optional(),
  state: z.enum(["ALL", "UNREAD", "READ"]).default("ALL"),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
});
export const noticeRead = z.strictObject({
  ids: z.array(z.uuid()).min(1).max(noticeLimit),
});
export const noticeCounter = z.object({
  unread: z.number().int().nonnegative(),
});
export const notificationPage = noticeCounter.extend({
  total: z.number(),
  limit: z.number(),
  page: z.number(),
  types: z.array(noticeKind),
  items: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      message: z.string(),
      type: noticeKind,
      createdAt: z.iso.datetime(),
      readAt: z.iso.datetime().nullable(),
      href: z.enum([
        "/account",
        "/appointments",
        "/my-viewings",
        "/tenancy",
        "/reviews",
        "/contracts",
        "/maintenance",
        "/listings",
        "/admin",
      ]),
    }),
  ),
});
