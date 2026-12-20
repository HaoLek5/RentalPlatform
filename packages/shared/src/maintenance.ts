import { z } from "zod";
export const repairCategories = {
  ELECTRICITY: "Điện",
  PLUMBING: "Cấp thoát nước",
  FURNITURE: "Nội thất",
  STRUCTURE: "Kết cấu",
  INTERNET: "Internet",
  OTHER: "Khác",
} as const;
export const repairLocations = {
  UNIT: "Trong phòng",
  COMMON_AREA: "Khu vực chung",
} as const;
export const repairPriorities = {
  NORMAL: "Bình thường",
  LOW: "Thấp",
  HIGH: "Cao",
  URGENT: "Khẩn cấp",
} as const;
export const repairStatuses = {
  OPEN: "Chờ tiếp nhận",
  ACKNOWLEDGED: "Đã tiếp nhận",
  IN_PROGRESS: "Đang xử lý",
  RESOLVED: "Đã xử lý",
  CLOSED: "Đã đóng",
  REOPENED: "Mở lại",
  REJECTED: "Đã từ chối",
  CANCELLED: "Đã hủy",
} as const;
export const repairPhotoLimit = 5;
export const repairInput = z.strictObject({
  id: z.uuid(),
  title: z.string().trim().min(1).max(150),
  description: z.string().trim().min(1).max(2000),
  category: z.enum([
    "ELECTRICITY",
    "PLUMBING",
    "FURNITURE",
    "STRUCTURE",
    "INTERNET",
    "OTHER",
  ]),
  location: z.enum(["UNIT", "COMMON_AREA"]),
  priority: z.enum(["NORMAL", "LOW", "HIGH", "URGENT"]),
  preferredTime: z.string().trim().max(200).optional(),
});
export const repairView = repairInput.extend({
  preferredTime: z.string().nullable(),
  status: z.enum([
    "OPEN",
    "ACKNOWLEDGED",
    "IN_PROGRESS",
    "RESOLVED",
    "CLOSED",
    "REOPENED",
    "REJECTED",
    "CANCELLED",
  ]),
  resolutionNote: z.string().nullable(),
  photos: z.array(z.uuid()),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type RepairInput = z.infer<typeof repairInput>;
export type RepairView = z.infer<typeof repairView>;
export const ownerRepair = repairView.extend({
  contractId: z.uuid(),
  contractCode: z.string(),
  propertyId: z.uuid(),
  property: z.string(),
  room: z.string(),
  reporter: z.string(),
  takenOver: z.boolean(),
  blocksHandover: z.boolean(),
  canTakeOver: z.boolean(),
  resolvedAt: z.iso.datetime().nullable(),
});
export type OwnerRepair = z.infer<typeof ownerRepair>;
const changeVersion = { updatedAt: z.iso.datetime() };
const message = z.string().trim().min(1).max(1000);
export const repairChange = z.discriminatedUnion("action", [
  z.strictObject({
    ...changeVersion,
    action: z.literal("TAKE_OVER"),
    reason: message,
  }),
  z.strictObject({ ...changeVersion, action: z.literal("ACKNOWLEDGE") }),
  z.strictObject({ ...changeVersion, action: z.literal("START") }),
  z.strictObject({
    ...changeVersion,
    action: z.literal("UPDATE"),
    note: message,
  }),
  z.strictObject({
    ...changeVersion,
    action: z.literal("RESOLVE"),
    note: message,
  }),
]);
export type RepairChange = z.infer<typeof repairChange>;
export const repairResponse = z.discriminatedUnion("action", [
  z.strictObject({ ...changeVersion, action: z.literal("CLOSE") }),
  z.strictObject({
    ...changeVersion,
    action: z.literal("REOPEN"),
    reason: message,
  }),
]);
export type RepairResponse = z.infer<typeof repairResponse>;
export const repairHistory = z.array(
  z.object({
    action: z.string(),
    at: z.iso.datetime(),
    note: z.string().nullable(),
  }),
);
