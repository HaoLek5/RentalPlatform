import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  Injectable,
} from "@nestjs/common";
import { reviewNotice } from "./review-reports";
import { Prisma } from "@rent/database";
import { reviewEditDays, type ReviewDraft } from "@rent/shared";
import { Database } from "../database";
import { log, version, nextTime } from "../properties/unit-store";
import { reviewEvidence } from "./eligibility";

const scores = {
  overallRating: true,
  landlordRating: true,
  securityRating: true,
  wifiRating: true,
  utilityTransparencyRating: true,
  isAnonymous: true,
  content: true,
} as const;
const select = {
  ...scores,
  id: true,
  propertyId: true,
  status: true,
  createdAt: true,
  lastEditedAt: true,
  landlordReply: true,
  updatedAt: true,
} as const;
const until = (created: Date) => new Date(+created + reviewEditDays * 86400000);
const duplicate = () =>
  new ConflictException("Bạn đã có đánh giá tại khu này. Hãy tải lại trang.");
const normalize = (input: ReviewDraft) => ({
  ...input,
  content: input.content?.trim() || null,
  wifiRating: input.wifiRating ?? null,
});

@Injectable()
export class ReviewService {
  constructor(private db: Database) {}
  async mine(authorId: string) {
    const rows = await this.db.review.findMany({
      where: { authorId },
      select,
      orderBy: { createdAt: "desc" },
    });
    const now = new Date();
    return rows.map((row) => ({
      ...row,
      editUntil: until(row.createdAt),
      canEdit: row.status === "PUBLISHED" && now < until(row.createdAt),
    }));
  }
  async create(authorId: string, propertyId: string, input: ReviewDraft) {
    try {
      return await this.db.$transaction(
        async (tx) => {
          const now = new Date();
          const proof = (
            await reviewEvidence(tx, authorId, now, propertyId)
          )[0];
          if (proof?.summary.status === "EXISTING") throw duplicate();
          if (!proof || proof.summary.status !== "ELIGIBLE")
            throw new ForbiddenException(
              "Bạn chưa đủ điều kiện hoặc đã hết hạn đánh giá khu này.",
            );
          const saved = await tx.review.create({
            data: {
              ...normalize(input),
              authorId,
              propertyId,
              contractMemberId: proof.contractMemberId,
              verifiedAt: now,
              verifiedStayDays: proof.summary.verifiedStayDays,
            },
            select: { id: true },
          });
          await log(
            tx,
            authorId,
            saved.id,
            "REVIEW_CREATE",
            { propertyId },
            "Review",
          );
          const property = await tx.property.findUniqueOrThrow({
            where: { id: propertyId },
            select: { ownerId: true, name: true },
          });
          await reviewNotice(
            tx,
            property.ownerId,
            "Có đánh giá mới",
            property.name + " vừa nhận đánh giá của cư dân.",
            "reviews",
          );
          return saved;
        },
        { isolationLevel: "Serializable" },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === "P2002") throw duplicate();
        if (error.code === "P2034")
          throw new ConflictException(
            "Dữ liệu vừa thay đổi. Hãy tải lại trang.",
          );
      }
      throw error;
    }
  }
  async edit(
    authorId: string,
    id: string,
    expected: string,
    input: ReviewDraft,
  ) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Review" WHERE id=${id}::uuid AND "authorId"=${authorId}::uuid FOR UPDATE`;
      const row = await tx.review.findFirst({
        where: { id, authorId },
        select: { ...select, property: { select: { ownerId: true } } },
      });
      if (!row || row.property.ownerId === authorId)
        throw new NotFoundException("Không tìm thấy đánh giá.");
      version(row.updatedAt, expected);
      const now = new Date();
      if (row.status !== "PUBLISHED" || now >= until(row.createdAt))
        throw new ConflictException(
          "Đánh giá đã hết hạn sửa hoặc không còn công khai.",
        );
      const fields = normalize(input);
      const keys = Object.keys(scores) as (keyof typeof scores)[];
      if (keys.every((k) => fields[k] === row[k])) return { id };
      const previousSnapshot = Object.fromEntries(keys.map((k) => [k, row[k]]));
      const last = await tx.reviewRevision.findFirst({
        where: { reviewId: id },
        orderBy: { revisionNumber: "desc" },
        select: { revisionNumber: true },
      });
      const revisionNumber = (last?.revisionNumber ?? 0) + 1;
      await tx.reviewRevision.create({
        data: {
          reviewId: id,
          revisionNumber,
          previousSnapshot,
          changedById: authorId,
        },
      });
      await tx.review.update({
        where: { id },
        data: {
          ...fields,
          lastEditedAt: now,
          updatedAt: nextTime(row.updatedAt),
        },
      });
      await log(tx, authorId, id, "REVIEW_EDIT", { revisionNumber }, "Review");
      return { id };
    });
  }
}
