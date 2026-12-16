import { z } from "zod";
import { monthKey } from "./reading";

const utility = z.enum(["ELECTRICITY", "WATER"]);
export const usageConfirmation = z.strictObject({
  period: monthKey,
  contractId: z.uuid(),
  type: utility,
  revision: z.string().regex(/^[a-f0-9]{64}$/),
});
export const usageSegment = z.object({
  meterId: z.uuid(),
  serial: z.string().nullable(),
  startId: z.uuid(),
  endId: z.uuid(),
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  start: z.string(),
  end: z.string(),
  quantity: z.string(),
  unitPrice: z.string(),
  feeId: z.uuid(),
});
export const usageRow = z.object({
  contractId: z.uuid(),
  code: z.string(),
  room: z.string(),
  type: utility,
  period: monthKey,
  quantity: z.string().nullable(),
  segments: z.array(usageSegment),
  problems: z.array(z.string()),
  average: z.string().nullable(),
  spike: z.boolean(),
  confirmed: z.boolean(),
  revision: z.string(),
  status: z.enum(["BLOCKED", "REVIEW", "READY"]),
});
export const usageReport = z.object({
  period: monthKey,
  rows: z.array(usageRow),
  electricity: z.string(),
  water: z.string(),
});
export type UsageRow = z.infer<typeof usageRow>;
export type UsageSegment = z.infer<typeof usageSegment>;
export type Utility = UsageRow["type"];
