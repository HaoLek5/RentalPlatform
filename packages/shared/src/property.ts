import { z } from "zod";

export const propertyTypes = z.enum([
  "BOARDING_HOUSE",
  "MINI_APARTMENT",
  "APARTMENT",
  "WHOLE_HOUSE",
  "RENTAL_BUILDING",
]);
export const propertyStates = z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]);
export const addressVisibility = z.enum([
  "APPROXIMATE",
  "APPOINTMENT_ONLY",
  "PUBLIC",
]);
export const rentTiming = z.enum(["PREPAID", "POSTPAID"]);
export const locationList = z.object({
  version: z.string(),
  through: z.string(),
  source: z.string(),
  license: z.string(),
  items: z.array(z.object({ code: z.string(), name: z.string() })),
});
export const wardQuery = z.strictObject({
  provinceCode: z.string().regex(/^\d{2}$/),
});
export const propertyQuery = z.strictObject({
  q: z.string().trim().max(100).optional(),
  status: propertyStates.optional(),
  type: propertyTypes.optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(12),
});
const money = z
  .string()
  .regex(/^(0|[1-9]\d{0,17})$/, "Số tiền cần là số nguyên từ 0 đến 18 chữ số.");
export const houseFields = z.strictObject({
  area: z
    .string()
    .regex(
      /^(0|[1-9]\d{0,7})(\.\d{1,2})?$/,
      "Diện tích có tối đa hai chữ số thập phân.",
    )
    .refine((v) => Number(v) > 0, "Diện tích phải lớn hơn 0."),
  maxOccupants: z
    .number()
    .int()
    .min(1, "Sức chứa tối thiểu là một người.")
    .max(2147483647),
  suggestedRent: money,
  suggestedDeposit: money.nullable().optional(),
});
const day = z.number().int().min(1).max(31).nullable().optional();
const coordinate = (max: number) =>
  z
    .string()
    .regex(/^-?\d{1,3}(\.\d{1,7})?$/, "Tọa độ có tối đa 7 chữ số thập phân.")
    .refine((v) => Math.abs(Number(v)) <= max, "Tọa độ vượt giới hạn.")
    .nullable()
    .optional();
const base = z.strictObject({
  name: z.string().trim().min(1, "Hãy nhập tên khu trọ.").max(120),
  type: propertyTypes,
  description: z.string().trim().max(3000).nullable().optional(),
  provinceCode: wardQuery.shape.provinceCode,
  wardCode: z.string().regex(/^\d{5}$/),
  addressLine: z.string().trim().min(1, "Hãy nhập địa chỉ.").max(300),
  latitude: coordinate(90),
  longitude: coordinate(180),
  contactPhone: z
    .string()
    .trim()
    .regex(/^\+?\d{8,15}$/, "Số liên hệ cần 8 đến 15 chữ số.")
    .nullable()
    .optional(),
  addressVisibility: addressVisibility.optional(),
  defaultRentTiming: rentTiming,
  billingReminderDay: day,
  paymentDueDay: day,
  house: houseFields.optional(),
});
function coordinates(v: {
  latitude?: string | null;
  longitude?: string | null;
}) {
  return (
    (v.latitude == null) === (v.longitude == null) &&
    (v.latitude === undefined) === (v.longitude === undefined)
  );
}
export const propertyCreate = base
  .refine(coordinates, "Hãy nhập cả vĩ độ và kinh độ.")
  .refine(
    (v) => (v.type === "WHOLE_HOUSE") === !!v.house,
    "Chỉ nhà nguyên căn cần thông tin diện tích, sức chứa và giá thuê.",
  );
export const propertyPatch = base
  .partial()
  .extend({ updatedAt: z.iso.datetime() })
  .refine(coordinates, "Hãy nhập cả vĩ độ và kinh độ.")
  .refine((v) => Object.keys(v).length > 1);
export const propertyView = base.omit({ house: true }).extend({
  id: z.uuid(),
  updatedAt: z.iso.datetime(),
  status: propertyStates,
  addressVisibility,
  provinceName: z.string().nullable(),
  wardName: z.string().nullable(),
  unitCount: z.number().int(),
  house: houseFields.nullable(),
});
export type PropertyView = z.infer<typeof propertyView>;
export type PropertyCreate = z.infer<typeof propertyCreate>;
export type PropertyPatch = z.infer<typeof propertyPatch>;
export type PropertyQuery = z.infer<typeof propertyQuery>;
