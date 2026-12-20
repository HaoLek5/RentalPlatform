import { z } from "zod";
import { radii, universityById } from "./universities";
import { propertyTypes } from "./property";
import { optionGroups } from "./admin";
const price = z.string().regex(/^(0|[1-9]\d{0,17})$/);
const area = z.string().regex(/^\d{1,8}(\.\d{1,2})?$/);
export const marketQuery = z
  .strictObject({
    province: z
      .string()
      .regex(/^\d{2}$/)
      .optional(),
    ward: z
      .string()
      .regex(/^\d{5}$/)
      .optional(),
    type: propertyTypes.optional(),
    minRent: price.optional(),
    maxRent: price.optional(),
    minArea: area.optional(),
    maxArea: area.optional(),
    people: z.coerce.number().int().positive().max(2147483647).optional(),
    by: z.iso.date().optional(),
    options: z
      .string()
      .max(3700)
      .transform((s) => s.split(","))
      .pipe(z.array(z.uuid()).max(100))
      .optional(),
    campus: z
      .string()
      .refine((id) => !!universityById(id))
      .optional(),
    radius: z.coerce
      .number()
      .refine((v) => radii.some((r) => r === v))
      .optional(),
    sort: z.enum(["new", "asc", "desc", "distance"]).default("new"),
    page: z.coerce.number().int().min(1).max(1000000).default(1),
  })
  .refine(
    (q) =>
      (!q.campus ? !q.radius && q.sort !== "distance" : true) &&
      (!q.ward || q.province) &&
      (!q.minRent ||
        !q.maxRent ||
        q.minRent.padStart(18, "0") <= q.maxRent.padStart(18, "0")) &&
      (!q.minArea || !q.maxArea || Number(q.minArea) <= Number(q.maxArea)),
    "Kiểm tra khoảng giá, diện tích và khu vực.",
  );
export type MarketQuery = z.infer<typeof marketQuery>;
export const marketOptions = z.array(
  z.object({ id: z.uuid(), name: z.string(), group: optionGroups }),
);
export const marketPage = z.object({
  total: z.number(),
  page: z.number(),
  limit: z.number(),
  items: z.array(
    z.object({
      slug: z.string(),
      rating: z
        .object({
          count: z.number().int().positive(),
          overall: z.number().min(1).max(5),
        })
        .nullable(),
      point: z.object({ lat: z.number(), lon: z.number() }).nullable(),
      distanceKm: z.number().nullable().optional(),
      title: z.string(),
      type: propertyTypes,
      area: z.string(),
      maxOccupants: z.number(),
      rent: price,
      available: z.iso.date(),
      provinceName: z.string().nullable(),
      wardName: z.string().nullable(),
    }),
  ),
});
export type MarketPage = z.infer<typeof marketPage>;
