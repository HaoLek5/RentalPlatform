import { z } from "zod";
export const listingStatuses = {
  DRAFT: "Bản nháp",
  PUBLISHED: "Đang đăng",
  PAUSED: "Tạm dừng",
  EXPIRED: "Hết hạn",
  RENTED: "Đã cho thuê",
  BLOCKED: "Bị khóa",
  CLOSED: "Đã đóng",
} as const;
const version = { id: z.uuid(), updatedAt: z.iso.datetime() };
const terms = {
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(4000),
  askingRent: z.string().regex(/^[1-9]\d{0,17}$/),
  askingDeposit: z
    .string()
    .regex(/^(0|[1-9]\d{0,17})$/)
    .nullable(),
  availableFrom: z.iso.date(),
  photos: z
    .array(z.uuid())
    .refine((v) => new Set(v).size === v.length, "Ảnh bị trùng."),
};
export const listingAction = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.enum(["SAVE", "PUBLISH"]),
    ...terms,
    current: z.strictObject(version).nullable(),
  }),
  z.strictObject({ action: z.enum(["PAUSE", "CLOSE"]), ...version }),
]);
export type ListingAction = z.infer<typeof listingAction>;
export const listingRow = z.object({
  ...version,
  ...terms,
  slug: z.string(),
  status: z.enum([
    "DRAFT",
    "PUBLISHED",
    "PAUSED",
    "EXPIRED",
    "RENTED",
    "BLOCKED",
    "CLOSED",
  ]),
  expiresAt: z.iso.datetime().nullable(),
  publishedAt: z.iso.datetime().nullable(),
  closedAt: z.iso.datetime().nullable(),
  moderationReason: z.string().nullable(),
});
export const listingUnit = z.object({
  id: z.uuid(),
  propertyId: z.uuid(),
  property: z.string(),
  code: z.string(),
  area: z.string(),
  rent: z.string(),
  deposit: z.string().nullable(),
  description: z.string(),
  earliest: z.iso.date().nullable(),
  blocker: z.string().nullable(),
  photos: z.array(
    z.object({ id: z.uuid(), source: z.enum(["properties", "units"]) }),
  ),
  listings: z.array(listingRow),
});
export type ListingUnit = z.infer<typeof listingUnit>;
export type ListingRow = z.infer<typeof listingRow>;
