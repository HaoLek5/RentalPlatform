import { z } from "zod";
export const dashboardFilter = z.strictObject({
  propertyId: z.uuid().optional(),
});
const count = z.number().int().nonnegative();
const money = z.string().regex(/^-?\d+$/);
const room = z.object({ property: z.string(), unit: z.string() });
export const ownerDashboard = z.object({
  asOf: z.iso.date(),
  properties: z.array(z.object({ id: z.uuid(), name: z.string() })),
  rooms: z.object({ occupied: count, available: count, unavailable: count }),
  months: z.array(z.object({ period: z.string(), revenue: money })).length(6),
  debt: z.object({ remaining: money, overdue: money, pending: money }),
  leases: z.object({
    due: count,
    overdue: count,
    items: z.array(
      room.extend({
        code: z.string(),
        date: z.iso.date(),
        confirmed: z.boolean(),
      }),
    ),
  }),
  repairs: z.object({
    active: count,
    urgent: count,
    items: z.array(
      room.extend({ id: z.uuid(), title: z.string(), urgent: z.boolean() }),
    ),
  }),
});
export type OwnerDashboard = z.infer<typeof ownerDashboard>;
