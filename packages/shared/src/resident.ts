import { z } from "zod";
export const contactPhone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[ ().-]/g, "").replace(/^\+84/, "0"))
  .pipe(
    z.string().regex(/^\+?\d{8,15}$/, "Số điện thoại cần 8 đến 15 chữ số."),
  );
const contact = z.strictObject({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .email("Email không hợp lệ.")
    .nullable()
    .optional(),
  phone: contactPhone.nullable().optional(),
});
export const residentCheck = contact.extend({ excludeId: z.uuid().optional() });
export const residentInput = contact.extend({
  fullName: z.string().trim().min(1, "Hãy nhập họ tên.").max(100),
  dateOfBirth: z.iso.date().nullable().optional(),
  emergencyContact: z.string().trim().max(200).nullable().optional(),
  note: z.string().trim().max(1500).nullable().optional(),
  acknowledged: z.array(z.uuid()).optional(),
});
export const residentPatch = residentInput
  .partial()
  .extend({ updatedAt: z.iso.datetime() })
  .refine((v) =>
    Object.keys(v).some((k) => k !== "updatedAt" && k !== "acknowledged"),
  );
export const residentArchive = z.strictObject({
  updatedAt: z.iso.datetime(),
  archived: z.boolean(),
});
export const residentFilter = z.strictObject({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["ACTIVE", "ARCHIVED", "ALL"]).default("ACTIVE"),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(12),
});
export const residentCard = z.object({
  id: z.uuid(),
  fullName: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  archivedAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
  linked: z.boolean(),
});
export const residentView = residentCard.extend({
  dateOfBirth: z.iso.date().nullable(),
  emergencyContact: z.string().nullable(),
  note: z.string().nullable(),
});
export type ResidentView = z.infer<typeof residentView>;
export type ResidentCard = z.infer<typeof residentCard>;
export type ResidentInput = z.infer<typeof residentInput>;
