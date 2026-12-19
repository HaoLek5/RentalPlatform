import { z } from "zod";
import { marketPage, marketOptions } from "./market";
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
export const listingDetail = marketPage.shape.items.element.extend({
  description: z.string(),
  deposit: z.string().nullable(),
  photos: z.array(z.number().int().nonnegative()).min(1),
  fees: z.array(listingFee).nullable(),
  options: marketOptions,
  version: z.iso.datetime(),
});
export const listingContact = z.object({ phone: z.string().nullable() });
export type ListingDetail = z.infer<typeof listingDetail>;
