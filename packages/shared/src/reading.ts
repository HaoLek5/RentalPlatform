import { z } from "zod";
import { meterValue } from "./meter";

export const monthKey = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/);
const entry = z.strictObject({
  meterId: z.uuid(),
  contractId: z.uuid(),
  updatedAt: z.iso.datetime(),
  value: meterValue,
});
export const tenantEntry = entry.extend({ period: monthKey });
export const readingBatch = z.strictObject({
  period: monthKey,
  at: z.iso.datetime({ offset: true }),
  items: z.array(entry).min(1).max(100),
});
export const reviewEntry = z.strictObject({
  action: z.enum(["APPROVE", "REJECT", "CORRECT"]),
  value: meterValue.optional(),
  reason: z.string().trim().max(500).optional(),
  updatedAt: z.iso.datetime(),
});
export const readingRow = z.object({
  meterId: z.uuid(),
  contractId: z.uuid(),
  room: z.string(),
  type: z.enum(["ELECTRICITY", "WATER"]),
  serial: z.string().nullable(),
  updatedAt: z.iso.datetime(),
  previous: meterValue.nullable(),
  previousAt: z.iso.datetime().nullable(),
  blocked: z.string().nullable(),
  entry: z
    .object({
      id: z.uuid(),
      status: z.enum(["PENDING", "APPROVED", "REJECTED"]),
      submitted: meterValue,
      approved: meterValue.nullable(),
      reason: z.string().nullable(),
      at: z.iso.datetime(),
      updatedAt: z.iso.datetime(),
      photo: z.boolean(),
      source: z.enum(["LANDLORD", "TENANT"]),
    })
    .nullable(),
});
export type ReadingRow = z.infer<typeof readingRow>;
export function monthVN() {
  return new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 7);
}
