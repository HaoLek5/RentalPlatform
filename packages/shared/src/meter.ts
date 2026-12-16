import { z } from "zod";

export const meterValue = z
  .string()
  .regex(
    /^(0|[1-9]\d{0,10})(\.\d{1,3})?$/,
    "Chỉ số tối đa 11 chữ số nguyên và 3 số lẻ.",
  );
const type = z.enum(["ELECTRICITY", "WATER"]);
const at = z.iso
  .datetime({ offset: true })
  .refine((v) => !v.startsWith("0000") && Number.isFinite(Date.parse(v)));
const serial = z.string().trim().min(1).max(80).nullable();
const cycle = z.enum(["REPLACEMENT", "RESET"]);
const base = z.strictObject({ at, updatedAt: z.iso.datetime() });
export const installMeter = z.strictObject({
  type,
  at,
  initialValue: meterValue,
  serialNumber: serial,
});
export const switchMeter = base.extend({
  event: cycle,
  initialValue: meterValue,
  finalValue: meterValue,
  serialNumber: serial,
  reason: z.string().trim().min(1).max(500),
});
export const meterMark = base.extend({
  contractId: z.uuid(),
  kind: z.enum(["MOVE_IN", "MOVE_OUT", "RATE_CHANGE"]),
  value: meterValue,
});
export const meterSheet = z.object({
  contract: z
    .object({
      id: z.uuid(),
      code: z.string(),
      moveIn: z.iso.date(),
      moveOut: z.iso.date().nullable(),
      types: z.array(type),
    })
    .nullable(),
  meters: z.array(
    z.object({
      id: z.uuid(),
      type,
      serialNumber: serial,
      installedAt: z.iso.datetime(),
      removedAt: z.iso.datetime().nullable(),
      updatedAt: z.iso.datetime(),
      initialValue: meterValue,
      event: z.object({ type: cycle, reason: z.string() }).nullable(),
      readings: z.array(
        z.object({
          at: z.iso.datetime(),
          kind: z.string(),
          value: meterValue,
          contractId: z.uuid().nullable(),
          code: z.string().nullable(),
        }),
      ),
    }),
  ),
});
export type MeterSheet = z.infer<typeof meterSheet>;
export type MeterRow = MeterSheet["meters"][number];
