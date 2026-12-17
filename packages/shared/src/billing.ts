import { z } from "zod";
import { monthKey } from "./reading";
import { bankSnapshot } from "./banks";
import { paymentInfo } from "./payments";

export const billMonth = monthKey.refine((v) => v > "1000-01" && v < "9999-12");
const amount = z
  .string()
  .regex(
    /^(0|[1-9]\d{0,13})$/,
    "Số tiền cần là số nguyên không âm, tối đa 14 chữ số.",
  );
export const extraCharge = z.strictObject({
  type: z.enum(["SURCHARGE", "DISCOUNT"]),
  name: z
    .string()
    .trim()
    .min(1, "Hãy nhập tên khoản thu hoặc giảm giá.")
    .max(120),
  amount: amount.refine((v) => v !== "0", "Số tiền phải lớn hơn 0."),
});
export const previewInput = z.strictObject({
  period: billMonth,
  repairIds: z.array(z.uuid()).max(100).optional(),
  manual: z
    .array(z.strictObject({ feeId: z.uuid(), amount }))
    .max(100)
    .default([]),
  extras: z.array(extraCharge).max(100).default([]),
});
export const billTarget = z.object({
  id: z.uuid(),
  code: z.string(),
  room: z.string(),
});
export const billLine = z.object({
  type: z.enum([
    "RENT",
    "SERVICE",
    "ELECTRICITY",
    "WATER",
    "MAINTENANCE",
    "SURCHARGE",
    "DISCOUNT",
  ]),
  name: z.string(),
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
  quantity: z.string(),
  unitLabel: z.string(),
  unitPrice: z.string(),
  amount: z.string(),
  maintenanceRequestId: z.uuid().optional(),
  rentPeriodId: z.uuid().optional(),
  contractServiceId: z.uuid().optional(),
  startReadingId: z.uuid().optional(),
  endReadingId: z.uuid().optional(),
  calculationSnapshot: z.object({
    basis: z.string(),
    timing: z.enum(["PREPAID", "POSTPAID"]).optional(),
    days: z.number().optional(),
    divisor: z.number().optional(),
    personDays: z.number().optional(),
    from: z.iso.datetime().optional(),
    to: z.iso.datetime().optional(),
    initial: z.string().optional(),
    final: z.string().optional(),
    usageRevision: z.string().optional(),
    factors: z.array(z.string()).optional(),
  }),
});
export const repairCharge = z.object({
  id: z.uuid(),
  name: z.string(),
  amount: z.string(),
});
export const billPreview = z.object({
  repairs: z.array(repairCharge).optional(),
  contract: billTarget,
  period: billMonth,
  dueDate: z.iso.date(),
  lines: z.array(billLine),
  manualFees: z.array(
    z.object({ feeId: z.uuid(), name: z.string(), period: monthKey }),
  ),
  problems: z.array(z.string()),
  subtotal: z.string(),
  discountTotal: z.string(),
  totalAmount: z.string().nullable(),
});
export type BillPreview = z.infer<typeof billPreview>;
export type BillLine = z.infer<typeof billLine>;
export type PreviewInput = z.infer<typeof previewInput>;
export type ExtraCharge = z.infer<typeof extraCharge>;

export const draftBatch = z
  .strictObject({
    period: billMonth,
    rows: z
      .array(
        previewInput.omit({ period: true }).extend({ contractId: z.uuid() }),
      )
      .min(1)
      .max(50),
  })
  .refine(
    (x) => new Set(x.rows.map((r) => r.contractId)).size === x.rows.length,
    "Trùng hợp đồng.",
  );
export const cancelInvoice = z.strictObject({
  reason: z.string().trim().min(1).max(500),
});
export const draftOutcome = z.object({
  contractId: z.uuid(),
  code: z.string().optional(),
  error: z.string().optional(),
});
export const invoiceView = z.object({
  payments: paymentInfo,
  period: billMonth,
  id: z.uuid(),
  code: z.string(),
  room: z.string(),
  contractCode: z.string(),
  status: z.enum(["DRAFT", "ISSUED", "VOID"]),
  dueDate: z.iso.date(),
  totalAmount: z.string(),
  lines: billLine.array(),
  voidReason: z.string().nullable(),
  payer: z.string().nullable(),
  bank: bankSnapshot.nullable(),
  paymentReference: z.string().nullable(),
  issuedAt: z.iso.datetime().nullable(),
  propertyName: z.string().nullable(),
  address: z.string().nullable(),
});
export type InvoiceView = z.infer<typeof invoiceView>;
export type DraftBatch = z.infer<typeof draftBatch>;
