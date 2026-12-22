import { z } from "zod";
import { repairInput } from "./maintenance";

const money = z.string().regex(/^(0|[1-9]\d{0,17})$/);
const note = z.string().trim().min(1).max(500);
const updatedAt = z.iso.datetime();
export const costDecision = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("PROPOSE"),
    updatedAt,
    totalCost: money,
    tenantCost: money,
    reason: note,
  }),
  z.strictObject({
    action: z.literal("CONFIRM"),
    updatedAt,
    agreedOn: z.iso.date(),
    evidence: z.string().trim().min(1).max(500),
  }),
  z.strictObject({
    action: z.literal("DISPUTE"),
    updatedAt,
    agreedOn: z.iso.date(),
    evidence: z.string().trim().min(1).max(500),
  }),
]);
export type CostDecision = z.infer<typeof costDecision>;
export const costStatusLabels = {
  NOT_REQUIRED: "Người thuê không phải trả",
  PENDING_CONFIRMATION: "Chờ ghi nhận thỏa thuận",
  DISPUTED: "Đang tranh chấp",
  CONFIRMED: "Đã xác nhận",
  BILLED: "Đã lên hóa đơn",
  DEDUCTED_FROM_DEPOSIT: "Đã trừ cọc",
} as const;
export const repairCost = repairInput
  .pick({ id: true, category: true, location: true })
  .extend({
    updatedAt,
    resolvedAt: z.iso.datetime().nullable(),
    totalCost: money.nullable(),
    tenantCost: money.nullable(),
    costStatus: z.enum([
      "NOT_REQUIRED",
      "PENDING_CONFIRMATION",
      "DISPUTED",
      "CONFIRMED",
      "BILLED",
      "DEDUCTED_FROM_DEPOSIT",
    ]),
    reason: z.string().nullable(),
    dispute: z.string().nullable(),
    confirmedAt: z.iso.datetime().nullable(),
  });
export const costList = z.object({
  active: z.boolean(),

  rows: z.array(repairCost),
});
export type RepairCost = z.infer<typeof repairCost>;
