import { z } from "zod";
import { repairCharge } from "./billing";
const note = z.string().trim().min(1).max(500);
const revision = z.string().regex(/^[a-f0-9]{64}$/);
const cost = z.strictObject({
  amount: z.string().regex(/^[1-9]\d{0,17}$/),
  reason: note,
  evidence: note,
});
export const settlementInput = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("PROPOSE"),
    revision,
    cost: cost.optional(),
  }),
  z.strictObject({ action: z.literal("FINALIZE"), revision }),
  z.strictObject({
    action: z.literal("ACCEPT"),
    revision,
    agreedOn: z.iso.date(),
    evidence: z.string().trim().min(1).max(500),
  }),
  z.strictObject({
    action: z.literal("DISPUTE"),
    revision,
    agreedOn: z.iso.date(),
    evidence: z.string().trim().min(1).max(500),
  }),
  z.strictObject({
    action: z.literal("APPLY"),
    revision,
    refund: z
      .discriminatedUnion("method", [
        z.strictObject({ method: z.literal("CASH"), reference: note }),
        z.strictObject({ method: z.literal("BANK_TRANSFER"), reference: note }),
      ])
      .optional(),
  }),
]);
export type SettlementInput = z.infer<typeof settlementInput>;
export const settlementPlan = z.object({
  repairs: z.array(repairCharge).optional(),
  bills: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      period: z.string(),
      debt: z.string(),
      credit: z.string(),
      offset: z.string(),
      refund: z.string(),
    }),
  ),
  cost: cost.optional(),
  deposit: z.string(),
  returnDeposit: z.string(),
  refund: z.string(),
  outstanding: z.string(),
});
export const liquidationRecord = z.object({
  landlord: z.string(),
  representative: z.string(),
  property: z.string(),
  room: z.string(),
  address: z.string(),
  start: z.iso.date(),
  end: z.iso.date(),
  inspection: z.string(),
  reason: z.string(),
  debt: z.string(),
  balance: z.string(),
  finalizedAt: z.iso.datetime().nullable(),
});
export const settlementView = z.object({
  liquidation: liquidationRecord.optional(),
  id: z.uuid(),
  code: z.string(),
  revision,
  stage: z.enum(["DRAFT", "PENDING", "ACCEPTED", "DISPUTED", "APPLIED"]),
  blockers: z.array(z.string()),

  dispute: z.string().optional(),
  exception: z.boolean(),
  plan: settlementPlan,
  method: z.enum(["CASH", "BANK_TRANSFER"]).optional(),
  appliedAt: z.string().optional(),
});
export type SettlementView = z.infer<typeof settlementView>;
