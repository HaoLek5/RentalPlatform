import { z } from "zod";

const amount = z
  .string()
  .regex(
    /^[1-9]\d{0,17}$/,
    "Số tiền phải là số nguyên dương tối đa 18 chữ số.",
  );
const base = { key: z.uuid(), revision: z.number().int().nonnegative() };
export const depositAction = z.discriminatedUnion("action", [
  z.strictObject({
    ...base,
    action: z.literal("RECEIVE"),
    amount,
    method: z.enum(["CASH", "BANK_TRANSFER"]),
    reference: z.string().trim().min(1).max(90).toUpperCase().optional(),
  }),
  z.strictObject({
    ...base,
    action: z.literal("REVERSE"),
    target: z.uuid(),
    reason: z.string().trim().min(1, "Cần lý do đảo giao dịch.").max(500),
  }),
]);
export type DepositAction = z.infer<typeof depositAction>;
export const depositBook = z.object({
  required: z.string(),
  received: z.string(),
  missing: z.string(),
  balance: z.string(),
  entries: z.array(
    z.object({
      id: z.uuid(),
      type: z.enum([
        "RECEIVED",
        "ADDITIONAL",
        "DEDUCTED",
        "REFUNDED",
        "TRANSFER_OUT",
        "TRANSFER_IN",
        "REVERSAL",
      ]),
      amount: z.string(),
      date: z.iso.datetime(),
      method: z.string().nullable(),
      reference: z.string().nullable(),
      reason: z.string().nullable(),
      reversalOf: z.uuid().nullable(),
      reversed: z.boolean(),
      canReverse: z.boolean(),
    }),
  ),
});
