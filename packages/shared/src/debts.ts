import { z } from "zod";
import { paymentInfo } from "./payments";
export const debtRow = z.object({
  id: z.uuid(),
  code: z.string(),
  period: z.string(),
  dueDate: z.iso.date(),
  totalAmount: z.string(),
  payer: z.string().nullable(),
  propertyId: z.uuid(),
  propertyName: z.string(),
  unitId: z.uuid(),
  room: z.string(),
  contractId: z.uuid(),
  contractCode: z.string(),
  payments: paymentInfo,
  status: z.enum(["PAID", "OPEN", "OVERDUE"]),
  pending: z.string(),
});
export type DebtRow = z.infer<typeof debtRow>;
export function debtStatus(remaining: string, due: string, today: string) {
  return remaining === "0" ? "PAID" : due < today ? "OVERDUE" : "OPEN";
}
export function debtTotals(rows: DebtRow[]) {
  let total = 0n,
    paid = 0n,
    remaining = 0n,
    overdue = 0n,
    pending = 0n;
  for (const r of rows) {
    total += BigInt(r.totalAmount);
    paid += BigInt(r.payments.paid);
    remaining += BigInt(r.payments.remaining);
    if (r.status === "OVERDUE") overdue += BigInt(r.payments.remaining);
    pending += BigInt(r.pending);
  }
  return {
    total: String(total),
    paid: String(paid),
    remaining: String(remaining),
    overdue: String(overdue),
    pending: String(pending),
  };
}
export const debtReport = z.object({
  asOf: z.iso.date(),
  rows: debtRow.array(),
  totals: z.object({
    total: z.string(),
    paid: z.string(),
    remaining: z.string(),
    overdue: z.string(),
    pending: z.string(),
  }),
});
