import { z } from "zod";
import { billMonth } from "./billing";
import { dashboardFilter } from "./dashboard";
export const financeFilter = dashboardFilter.extend({ period: billMonth });
const amount = z.string().regex(/^-?\d+$/);
const room = z.object({
  property: z.string(),
  unit: z.string(),
  contract: z.string(),
});
export const financeReport = z.object({
  period: billMonth,
  asOf: z.iso.date(),
  properties: z.array(z.object({ id: z.uuid(), name: z.string() })),
  revenue: amount,
  remaining: amount,
  cash: amount,
  deposits: amount,
  returned: amount,
  offset: amount,
  bills: z.array(
    room.extend({ code: z.string(), total: amount, remaining: amount }),
  ),
  entries: z.array(
    room.extend({
      amount: amount,
      id: z.uuid(),
      code: z.string(),
      date: z.iso.date(),
      value: amount,
      kind: z.string(),
      reason: z.string(),
      canReverse: z.boolean(),
    }),
  ),
  depositEntries: z.array(
    room.extend({ date: z.iso.date(), value: amount, kind: z.string() }),
  ),
});
export type FinanceReport = z.infer<typeof financeReport>;
