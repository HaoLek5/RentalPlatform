import { z } from "zod";

export const requiredStayDays = 30;
export const reviewWindowDays = 180;
export const reviewEligibility = z.array(
  z.object({
    propertyId: z.uuid(),
    propertyName: z.string(),
    verifiedStayDays: z.number().int().nonnegative(),
    deadline: z.iso.date().nullable(),
    status: z.enum(["ELIGIBLE", "INSUFFICIENT", "EXPIRED", "EXISTING"]),
  }),
);
export type ReviewEligibility = z.infer<typeof reviewEligibility>[number];
