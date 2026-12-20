import { z } from "zod";
const count = z.number().int().nonnegative();
export const adminDashboard = z.object({
  asOf: z.iso.datetime(),
  users: z.object({
    total: count,
    active: count,
    suspended: count,
    deactivated: count,
  }),
  listings: z.object({ published: count, blocked: count }),
  reports: z.object({
    pending: count,
    investigating: count,
    resolved: count,
    dismissed: count,
  }),
  logs: z.object({
    total: count,
    recent: z
      .array(
        z.object({
          id: z.uuid(),
          action: z.string(),
          createdAt: z.iso.datetime(),
        }),
      )
      .max(5),
  }),
});

export const optionGroups = z.enum([
  "SPACE",
  "FURNITURE",
  "RULE",
  "BUILDING_AMENITY",
]);
export type OptionGroup = z.infer<typeof optionGroups>;
export const optionState = z.enum(["ACTIVE", "INACTIVE", "HIDDEN"]);
export type OptionState = z.infer<typeof optionState>;
const time = z.iso.datetime();
const version = z.strictObject({ id: z.uuid(), updatedAt: time });
const editable = {
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).nullable().optional(),
  icon: z
    .string()
    .trim()
    .regex(/^[A-Za-z][A-Za-z0-9-]{0,59}$/)
    .nullable()
    .optional(),
};
export const optionCreate = z.strictObject({
  group: optionGroups,
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9_]{0,59}$/),
  ...editable,
  sortOrder: z.number().int().min(0).max(2147483646).optional(),
});
export const optionPatch = z
  .strictObject({ ...editable, state: optionState })
  .partial()
  .extend({ updatedAt: time })
  .refine((v) => Object.keys(v).length > 1);
export const optionOrder = z.strictObject({
  group: optionGroups,
  items: z.array(version).min(1),
});
export const userStatusChange = z.strictObject({
  status: z.enum(["ACTIVE", "SUSPENDED"]),
  reason: z.string().trim().min(1).max(500),
});
const paging = {
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};
const q = z.string().trim().max(100).optional();
const statuses = z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]);
export const publicFilter = z.strictObject({ group: optionGroups.optional() });
export const optionFilter = z.strictObject({
  ...paging,
  group: optionGroups.optional(),
  state: optionState.optional(),
  q,
});
export const userFilter = z.strictObject({
  ...paging,
  status: statuses.optional(),
  q,
});
export const logFilter = z.strictObject(paging);
export const adminOption = version.extend({
  ...editable,
  group: optionGroups,
  code: z.string(),
  sortOrder: z.number(),
  state: optionState,
});
export type AdminOption = z.infer<typeof adminOption>;
export const adminUser = z.object({
  id: z.uuid(),
  fullName: z.string(),
  email: z.string(),
  role: z.enum(["USER", "ADMIN"]),
  status: statuses,
  emailVerifiedAt: time.nullable(),
  createdAt: time,
});
export type AdminUser = z.infer<typeof adminUser>;
export const adminLog = z.object({
  id: z.uuid(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.uuid().nullable(),
  reason: z.string().nullable(),
  createdAt: time,
  actor: z.object({ fullName: z.string() }).nullable(),
});
export function paged<T extends z.ZodType>(schema: T) {
  return z.object({
    items: z.array(schema),
    total: z.number().int(),
    page: z.number().int(),
    limit: z.number().int(),
  });
}
