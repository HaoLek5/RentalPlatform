import { z } from "zod";

const positive = z
  .string()
  .regex(
    /^[1-9]\d{0,17}$/,
    "Số tiền phải là số nguyên dương, tối đa 18 chữ số.",
  );
const reference = z
  .string()
  .trim()
  .min(1)
  .max(90)
  .toUpperCase()
  .regex(/^[A-Z0-9._/-]+$/, "Mã giao dịch không chứa khoảng trắng.");
const reason = z.string().trim().min(1).max(500);
export const reverseInput = z.strictObject({ reason });
export const receiptInput = z.discriminatedUnion("method", [
  z.strictObject({
    method: z.literal("CASH"),
    amount: positive,
    key: z.uuid(),
    reason: reason.optional(),
  }),
  z.strictObject({
    method: z.literal("BANK_TRANSFER"),
    amount: positive,
    key: z.uuid(),
    reason: reason.optional(),
    reference,
  }),
]);
export const claimInput = z.strictObject({ amount: positive });
export const decisionInput = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("APPROVE"),
    reference,
    reason: reason.optional(),
  }),
  z.strictObject({
    action: z.literal("REJECT"),
    reason: z.string().trim().min(1).max(500),
  }),
]);
export const paymentInfo = z.object({
  applied: z.boolean().optional(),
  credit: z.string().optional(),
  refunded: z.string().optional(),
  paid: z.string(),
  remaining: z.string(),
  receipts: z.array(
    z.object({
      code: z.string(),
      amount: z.string(),
      method: z.enum(["CASH", "BANK_TRANSFER", "DEPOSIT_OFFSET"]),
      paidAt: z.iso.datetime(),
      reference: z.string().nullable(),
    }),
  ),
  claims: z.array(
    z.object({
      id: z.uuid(),
      amount: z.string(),
      status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]),
      reason: z.string().nullable(),
      proof: z.boolean(),
      submittedAt: z.iso.datetime(),
    }),
  ),
});
export type ReceiptInput = z.infer<typeof receiptInput>;
export type DecisionInput = z.infer<typeof decisionInput>;
