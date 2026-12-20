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
export const reviewEditDays = 30;
export const reviewTextLimit = 2000;
const stars = z.number().int().min(1).max(5);
export const reviewDraft = z.strictObject({
  overallRating: stars,
  landlordRating: stars,
  securityRating: stars,
  utilityTransparencyRating: stars,
  wifiRating: stars.nullable().optional(),
  content: z.string().trim().max(reviewTextLimit).nullable().optional(),
  isAnonymous: z.boolean(),
});
export type ReviewDraft = z.infer<typeof reviewDraft>;
export const reviewEdit = reviewDraft.extend({ updatedAt: z.iso.datetime() });
export const myReviews = z.array(
  reviewEdit.extend({
    id: z.uuid(),
    propertyId: z.uuid(),
    status: z.enum(["PUBLISHED", "HIDDEN", "REMOVED", "UNDER_REVIEW"]),
    createdAt: z.iso.datetime(),
    lastEditedAt: z.iso.datetime().nullable(),
    editUntil: z.iso.datetime(),
    canEdit: z.boolean(),
  }),
);
export type MyReview = z.infer<typeof myReviews>[number];
const average = z.number().min(1).max(5).nullable();
export const publicReviewPage = z.object({
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  wifiCount: z.number().int().nonnegative(),
  averages: z.object({
    overallRating: average,
    landlordRating: average,
    securityRating: average,
    wifiRating: average,
    utilityTransparencyRating: average,
  }),
  items: z.array(
    z.object({
      author: z.string(),
      overallRating: stars,
      month: z.string(),
      content: z.string().nullable(),
    }),
  ),
});
