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
