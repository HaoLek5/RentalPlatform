import { NotFoundException } from "@nestjs/common";
import { publicReviewPage } from "@rent/shared";
import type { Tx } from "../properties/unit-store";
import { visible } from "../listings/visibility";
import { publicText } from "../listings/market.controller";

export function cleanReview(s: string, address: string) {
  return publicText(s, address).replace(/[^\s@]+@[^\s@]+/gu, "[ẩn email]");
}
const published = { status: "PUBLISHED", removedAt: null } as const;
export async function publicReviews(tx: Tx, slug: string, page: number) {
  const [target] = await tx.$queryRaw<
    { id: string; address: string }[]
  >`SELECT p.id,p."addressLine" AS address ${visible()} AND l.slug=${slug}`;
  if (!target) throw new NotFoundException("Tin không còn hiển thị.");
  const where = { ...published, propertyId: target.id };
  const stats = await tx.review.aggregate({
    where,
    _count: { _all: true, wifiRating: true },
    _avg: {
      overallRating: true,
      landlordRating: true,
      securityRating: true,
      wifiRating: true,
      utilityTransparencyRating: true,
    },
  });
  const limit = 5;
  const rows = await tx.review.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
    skip: (page - 1) * limit,
    select: {
      overallRating: true,
      id: true,
      content: true,
      landlordReply: true,
      createdAt: true,
      isAnonymous: true,
      author: { select: { fullName: true } },
    },
  });
  const clean = (s: string) => cleanReview(s, target.address);
  return publicReviewPage.parse({
    total: stats._count._all,
    wifiCount: stats._count.wifiRating,
    averages: stats._avg,
    page,
    limit,
    items: rows.map((row) => ({
      id: row.id,
      author: row.isAnonymous
        ? "Cư dân ẩn danh"
        : clean(row.author.fullName.trim().split(/\s+/).at(-1) || "Cư dân"),
      overallRating: row.overallRating,
      landlordReply: row.landlordReply ? clean(row.landlordReply) : null,
      month: new Intl.DateTimeFormat("vi-VN", {
        month: "2-digit",
        year: "numeric",
        timeZone: "Asia/Ho_Chi_Minh",
      }).format(row.createdAt),
      content: row.content ? clean(row.content) : null,
    })),
  });
}
