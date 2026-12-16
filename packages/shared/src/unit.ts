import { z } from "zod";
import { houseFields, propertyStates, propertyQuery } from "./property";

export const unitStates = z.enum([
  "READY",
  "MAINTENANCE",
  "INACTIVE",
  "ARCHIVED",
]);
const version = { updatedAt: z.iso.datetime() };
export const propertyTransition = z.strictObject({
  ...version,
  status: propertyStates,
});
export const unitTransition = z.strictObject({
  ...version,
  status: unitStates,
});
export const unitQuery = propertyQuery
  .omit({ type: true, status: true })
  .extend({
    status: unitStates.optional(),
    occupancy: z.enum(["OCCUPIED", "SCHEDULED", "VACANT"]).optional(),
  });
const count = z.number().int().min(0).max(2147483647).nullable().optional();
export const unitTemplate = houseFields.extend({
  name: z.string().trim().max(120).nullable().optional(),
  floor: z
    .number()
    .int()
    .min(-2147483648)
    .max(2147483647)
    .nullable()
    .optional(),
  bedroomCount: count,
  bathroomCount: count,
  description: z.string().trim().max(3000).nullable().optional(),
});
export const unitCode = z
  .string()
  .trim()
  .normalize()
  .toUpperCase()
  .min(1, "Thiếu mã phòng.")
  .max(60, "Mã dài quá 60 ký tự.")
  .regex(/^[^\p{Cc}\p{Cf}]*$/u, "Mã chứa ký tự không hiển thị.");
export const unitCreate = unitTemplate.extend({ code: unitCode });
export const unitPatch = unitCreate
  .partial()
  .extend(version)
  .refine((v) => Object.keys(v).length > 1);
export const unitBatch = z.strictObject({
  copyFrom: z
    .strictObject({
      id: z.uuid(),
      ...version,
      optionIds: z.array(z.uuid()).optional(),
    })
    .optional(),
  template: unitTemplate,
  codes: z.array(z.string()).min(1).max(50),
  preview: z.boolean(),
});
export const batchResult = z.object({
  copied: z
    .array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        effect: z.enum(["INCLUDE", "EXCLUDE"]),
      }),
    )
    .default([]),
  created: z.number().int(),
  rows: z.array(
    z.object({
      line: z.number(),
      code: z.string(),
      error: z.string().nullable(),
    }),
  ),
});
export const unitView = unitCreate.extend({
  ...version,
  id: z.uuid(),
  propertyId: z.uuid(),
  status: unitStates,
  occupied: z.boolean(),
  scheduled: z.boolean(),
  published: z.boolean(),
  codeLocked: z.boolean(),
});
export type UnitView = z.infer<typeof unitView>;
export type UnitTemplate = z.infer<typeof unitTemplate>;
export type UnitBatch = z.infer<typeof unitBatch>;
export type UnitCreate = z.infer<typeof unitCreate>;
export type UnitPatch = z.infer<typeof unitPatch>;
export type UnitQuery = z.infer<typeof unitQuery>;
export type UnitTransition = z.infer<typeof unitTransition>;
export type PropertyTransition = z.infer<typeof propertyTransition>;
