import { z } from "zod";
import { feeInput } from "./contract";
export const serviceInput = feeInput.extend({ isActive: z.boolean() });
export const serviceEdit = serviceInput.extend({ updatedAt: z.iso.datetime() });
export const roomSetting = z
  .strictObject({
    updatedAt: z.iso.datetime(),
    mode: z.enum(["INHERIT", "OFF", "CUSTOM"]),
    settings: feeInput
      .pick({
        unitPrice: true,
        quantity: true,
        billingTiming: true,
        prorationPolicy: true,
      })
      .nullable(),
  })
  .refine((row) => (row.mode === "CUSTOM") === (row.settings !== null));
export const serviceView = serviceEdit.extend({
  id: z.uuid(),
  code: z.string(),
  mode: roomSetting.shape.mode,
  effective: feeInput.nullable(),
});
export const rateChange = z.strictObject({
  updatedAt: z.iso.datetime(),
  unitPrice: feeInput.shape.unitPrice,
  effectiveFrom: z.iso.date(),
  reason: z.string().trim().min(1).max(500),
});
export type ServiceView = z.infer<typeof serviceView>;
