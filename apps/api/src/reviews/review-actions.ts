import {
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from "@nestjs/swagger";
import { z } from "zod";
import { reviewVisibility, reviewReply } from "@rent/shared";
import { Database } from "../database";
import { AccessGuard } from "../auth/access.guard";
import { OwnerGuard } from "../properties/owner.guard";
import { parseInput } from "../parse-input";
import { log, nextTime, version } from "../properties/unit-store";
import { reviewEvidence } from "./eligibility";
import { reviewNotice } from "./review-reports";
import { cleanReview } from "./public-reviews";

type Actor = { user: { id: string } };
const missing = () => new NotFoundException("Không tìm thấy đánh giá.");
const stale = () =>
  new ConflictException(
    "Đánh giá đã thay đổi hoặc không thể thực hiện thao tác này. Hãy tải lại.",
  );
const published = (ownerId: string) => ({
  property: { ownerId },
  status: "PUBLISHED" as const,
  removedAt: null,
  authorId: { not: ownerId },
});

@ApiBearerAuth()
@ApiTags("Quản lý đánh giá")
@UseGuards(AccessGuard, OwnerGuard)
@Controller("reviews")
export class ReviewActions {
  constructor(private db: Database) {}
  @Get("received")
  @ApiOperation({ summary: "Đánh giá công khai tại các khu của chủ trọ" })
  @ApiQuery({ name: "page", required: false, type: Number })
  @Header("Cache-Control", "private, no-store")
  async received(@Req() { user }: Actor, @Query() query: unknown) {
    const { page } = parseInput(
      z.strictObject({
        page: z.coerce.number().int().min(1).max(1000000).default(1),
      }),
      query,
    );
    const where = published(user.id),
      limit = 10;
    const [total, rows] = await this.db.$transaction(
      [
        this.db.review.count({ where }),
        this.db.review.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * limit,
          take: limit,
          select: {
            id: true,
            property: { select: { name: true, addressLine: true } },
            overallRating: true,
            content: true,
            isAnonymous: true,
            author: { select: { fullName: true } },
            updatedAt: true,
            landlordReply: true,
          },
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return {
      data: {
        total,
        limit,
        items: rows.map(
          ({ author, isAnonymous, property, content, ...row }) => ({
            ...row,
            propertyName: property.name,
            author: isAnonymous
              ? "Cư dân ẩn danh"
              : cleanReview(
                  author.fullName.trim().split(/\s+/).at(-1) || "Cư dân",
                  property.addressLine,
                ),
            content: content
              ? cleanReview(content, property.addressLine)
              : null,
          }),
        ),
      },
    };
  }
  @Patch(":id/reply")
  @ApiOperation({ summary: "Chủ trọ đăng hoặc sửa phản hồi duy nhất" })
  @ApiBody({
    schema: z.toJSONSchema(reviewReply, {
      target: "draft-7",
      io: "input",
    }) as object,
  })
  async reply(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    const input = parseInput(reviewReply, body);
    return this.db.$transaction(async (tx) => {
      const where = { id, ...published(user.id) };
      const row = await tx.review.findFirst({
        where,
        select: {
          landlordReply: true,
          authorId: true,
          updatedAt: true,
          property: { select: { addressLine: true } },
        },
      });
      if (!row) throw missing();
      version(row.updatedAt, input.updatedAt);
      const reply = cleanReview(input.reply, row.property.addressLine);
      if (row.landlordReply === reply) return { data: { id } };
      const result = await tx.review.updateMany({
        where: { ...where, updatedAt: row.updatedAt },
        data: {
          landlordReply: reply,
          landlordRepliedAt: new Date(),
          updatedAt: nextTime(row.updatedAt),
        },
      });
      if (!result.count) throw stale();
      await tx.auditLog.create({
        data: {
          entityType: "Review",
          entityId: id,
          actorId: user.id,
          action: row.landlordReply ? "REVIEW_REPLY_EDIT" : "REVIEW_REPLY",
          beforeData: { reply: row.landlordReply },
          afterData: { reply },
        },
      });
      await reviewNotice(
        tx,
        row.authorId,
        row.landlordReply ? "Chủ trọ đã sửa phản hồi" : "Chủ trọ đã phản hồi",
        "Mở Hợp đồng của tôi để xem phản hồi cho đánh giá của bạn.",
      );
      return { data: { id } };
    });
  }
  @Patch(":id/visibility")
  @ApiOperation({ summary: "Tác giả gỡ hoặc khôi phục đánh giá" })
  @ApiBody({
    schema: z.toJSONSchema(reviewVisibility, {
      target: "draft-7",
      io: "input",
    }) as object,
  })
  async visibility(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    const input = parseInput(reviewVisibility, body);
    return this.db.$transaction(async (tx) => {
      const where = { id, authorId: user.id };
      await tx.$queryRaw`SELECT id FROM "Review" WHERE id=${id}::uuid AND "authorId"=${user.id}::uuid FOR UPDATE`;
      const row = await tx.review.findFirst({ where });
      if (!row) throw missing();
      version(row.updatedAt, input.updatedAt);
      const now = new Date(),
        updatedAt = nextTime(row.updatedAt);
      if (input.action === "REMOVE") {
        if (row.status !== "PUBLISHED" || row.removedAt || row.hiddenReason)
          throw stale();
        await tx.review.update({
          where: { id },
          data: { status: "REMOVED", removedAt: now, updatedAt },
        });
        await log(
          tx,
          user.id,
          id,
          "REVIEW_REMOVE",
          { removedAt: now.toISOString() },
          "Review",
        );
      } else {
        if (row.status !== "REMOVED" || !row.removedAt || row.hiddenReason)
          throw stale();
        const selfRemoved = await tx.auditLog.findFirst({
          where: {
            entityType: "Review",
            entityId: id,
            actorId: user.id,
            action: "REVIEW_REMOVE",
            afterData: {
              path: ["removedAt"],
              equals: row.removedAt.toISOString(),
            },
          },
        });
        if (!selfRemoved) throw stale();
        const proof = (
          await reviewEvidence(tx, user.id, now, row.propertyId, id)
        )[0];
        if (proof?.summary.status !== "ELIGIBLE")
          throw new ConflictException(
            "Không còn đủ điều kiện cư trú hoặc đã quá hạn khôi phục.",
          );
        await tx.review.update({
          where: { id },
          data: {
            status: "PUBLISHED",
            removedAt: null,
            updatedAt,
            verifiedAt: now,
            contractMemberId: proof.contractMemberId,
            verifiedStayDays: proof.summary.verifiedStayDays,
          },
        });
        await log(
          tx,
          user.id,
          id,
          "REVIEW_RESTORE",
          { verifiedStayDays: proof.summary.verifiedStayDays },
          "Review",
        );
      }
      return { data: { id } };
    });
  }
}
