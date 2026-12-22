import { z } from "zod";
const version = { updatedAt: z.iso.datetime() };
const reason = z.string().trim().min(1, "Cần nhập lý do.").max(500);
export const checkoutInput = z.discriminatedUnion("action", [
  z.strictObject({
    ...version,
    action: z.literal("CONFIRM"),
    date: z.iso.date(),
  }),
  z.strictObject({ ...version, action: z.literal("CANCEL"), reason }),
  z.strictObject({
    ...version,
    action: z.literal("HANDOVER"),
    agreedOn: z.iso.date(),
    evidence: z.string().trim().min(1).max(500),
    outcome: z.enum(["AGREED", "DISPUTED"]),
    inspection: z.string().trim().min(1).max(1500),
    reason,
  }),
]);
export type CheckoutInput = z.infer<typeof checkoutInput>;
export const handoverRecord = z.object({
  id: z.uuid(),
  code: z.string(),
  property: z.string(),
  room: z.string(),
  date: z.iso.date(),
  inspection: z.string().nullable(),
  reason: z.string().nullable(),
  status: z.string(),
  finalizedAt: z.iso.datetime().nullable(),
  deposit: z.string(),
});
