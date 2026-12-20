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
    landlordReply: z.string().nullable(),
  }),
);
export type MyReview = z.infer<typeof myReviews>[number];
export const reviewVisibility = z.strictObject({
  updatedAt: z.iso.datetime(),
  action: z.enum(["REMOVE", "RESTORE"]),
});
export const reviewReply = z.strictObject({
  updatedAt: z.iso.datetime(),
  reply: z.string().trim().min(1).max(reviewTextLimit),
});
export const receivedReviews = z.object({
  total: z.number(),
  limit: z.number(),
  items: z.array(
    z.object({
      id: z.uuid(),
      updatedAt: z.iso.datetime(),
      propertyName: z.string(),
      overallRating: stars,
      author: z.string(),
      content: z.string().nullable(),
      landlordReply: z.string().nullable(),
    }),
  ),
});
export type ReceivedReview = z.infer<typeof receivedReviews>["items"][number];
const average = z.number().min(1).max(5).nullable();
export const reportReasons = {
  FAKE_REVIEW: "Đánh giá giả",
  MISLEADING_INFORMATION: "Thông tin sai lệch",
  HARASSMENT: "Quấy rối",
  SPAM: "Thư rác",
  OTHER: "Lý do khác",
} as const;
const reason = z.enum([
  "FAKE_REVIEW",
  "MISLEADING_INFORMATION",
  "HARASSMENT",
  "SPAM",
  "OTHER",
]);
export const reviewReport = z.strictObject({
  reason,
  description: z.string().trim().max(1000).optional(),
});
export const reportDecision = z.strictObject({
  action: z.enum(["KEEP", "HIDE"]),
  note: z.string().trim().min(1).max(1000),
  updatedAt: z.iso.datetime(),
  reviewVersion: z.iso.datetime(),
});
export const reportPage = z.strictObject({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
});
export const reportQueue = z.object({
  total: z.number(),
  limit: z.number(),
  items: z.array(
    z.object({
      id: z.uuid(),
      reason,
      description: z.string().nullable(),
      updatedAt: z.iso.datetime(),
      createdAt: z.iso.datetime(),
      review: z.object({
        updatedAt: z.iso.datetime(),
        status: z.string(),
        overallRating: stars,
        content: z.string().nullable(),
        landlordReply: z.string().nullable(),
        property: z.object({ name: z.string() }),
        author: z.object({ fullName: z.string(), id: z.uuid() }),
      }),
    }),
  ),
});
export type ReportItem = z.infer<typeof reportQueue>["items"][number];
export const reviewNotices = z.object({
  total: z.number(),
  unread: z.number(),
  limit: z.number(),
  items: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      message: z.string(),
      createdAt: z.iso.datetime(),
      readAt: z.iso.datetime().nullable(),
    }),
  ),
});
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
      id: z.uuid(),
      author: z.string(),
      overallRating: stars,
      month: z.string(),
      landlordReply: z.string().nullable(),
      content: z.string().nullable(),
    }),
  ),
});
