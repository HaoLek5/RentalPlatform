import { z } from "zod";
import { paged } from "./admin";
export const favoritesFilter = z.strictObject({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
});
export const favoritesPage = paged(
  z.object({
    slug: z.string(),
    title: z.string().nullable(),
    rent: z.string().nullable(),
  }),
);
export const favoriteState = z.object({ saved: z.boolean() });
export const moderationFilter = favoritesFilter.extend({
  q: z.string().trim().max(160).optional(),
  status: z.enum(["PUBLISHED", "BLOCKED"]).optional(),
});
export const moderationInput = z.strictObject({
  action: z.enum(["BLOCK", "UNBLOCK"]),
  reason: z.string().trim().min(1).max(500),
  updatedAt: z.iso.datetime(),
});
export const moderatedPage = paged(
  z.object({
    id: z.uuid(),
    slug: z.string(),
    title: z.string(),
    status: z.enum(["PUBLISHED", "BLOCKED"]),
    moderationReason: z.string().nullable(),
    updatedAt: z.iso.datetime(),
  }),
);
