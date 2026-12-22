import { z } from "zod";
import { propertyTypes } from "./property";
import { optionGroups } from "./admin";
import { feeInput } from "./contract";
export const listingFee = feeInput
  .pick({
    name: true,
    unitPrice: true,
    unitLabel: true,
    billingMethod: true,
    quantity: true,
  })
  .strip();
export const listingDetail = z.object({
  slug: z.string(),
  title: z.string(),
  type: propertyTypes,
  area: z.string(),
  maxOccupants: z.number(),
  rent: z.string().regex(/^(0|[1-9]\d{0,17})$/),
  available: z.iso.date(),
  provinceName: z.string().nullable(),
  wardName: z.string().nullable(),
  description: z.string(),
  deposit: z.string().nullable(),
  photos: z.array(z.number().int().nonnegative()).min(1),
  fees: z.array(listingFee).nullable(),
  options: z.array(
    z.object({ id: z.uuid(), name: z.string(), group: optionGroups }),
  ),
  version: z.iso.datetime(),
});
export const listingContact = z.object({ phone: z.string().nullable() });
export type ListingDetail = z.infer<typeof listingDetail>;
