import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { type reportDecision, type reviewReport } from "@rent/shared";
import type { z } from "zod";
import { Database } from "../database";
import { log, nextTime, version, type Tx } from "../properties/unit-store";

const active = {
  in: ["PENDING", "INVESTIGATING"] as ("PENDING" | "INVESTIGATING")[],
};
const missing = () =>
  new NotFoundException("Không tìm thấy đánh giá hoặc báo cáo.");
const stale = () =>
  new ConflictException("Báo cáo đã được xử lý. Hãy tải lại.");
export async function reviewNotice(
  tx: Tx,
  userId: string,
  title: string,
  message: string,
  destination: "reviews" | "tenancy" = "tenancy",
) {
  await tx.notification.create({
    data: { userId, type: "REVIEW", title, message, data: { destination } },
  });
}
async function lock(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "Review" WHERE id=${id}::uuid FOR UPDATE`;
}

@Injectable()
export class ReviewReports {
  constructor(private db: Database) {}
  submit(
    reporterId: string,
    reviewId: string,
    input: z.infer<typeof reviewReport>,
  ) {
    return this.db.$transaction(async (tx) => {
      await lock(tx, reviewId);
      const review = await tx.review.findFirst({
        where: {
          id: reviewId,
          status: "PUBLISHED",
          removedAt: null,
          authorId: { not: reporterId },
        },
        select: { id: true, property: { select: { name: true } } },
      });
      if (!review) throw missing();
      if (
        await tx.report.count({
          where: { reviewId, reporterId, status: active },
        })
      )
        throw new ConflictException(
          "Bạn đã có báo cáo đang chờ xử lý cho đánh giá này.",
        );
      const { id } = await tx.report.create({
        data: {
          reviewId,
          reporterId,
          reason: input.reason,
          description: input.description || null,
        },
      });
      await log(
        tx,
        reporterId,
        id,
        "REVIEW_REPORT",
        { reviewId, reason: input.reason },
        "Report",
      );
      return { id };
    });
  }
  async list(page: number) {
    const limit = 10,
      where = { reviewId: { not: null }, status: active };
    const [total, items] = await this.db.$transaction(
      [
        this.db.report.count({ where }),
        this.db.report.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: {
            id: true,
            reason: true,
            description: true,
            updatedAt: true,
            createdAt: true,
            review: {
              select: {
                updatedAt: true,
                status: true,
                overallRating: true,
                content: true,
                landlordReply: true,
                property: { select: { name: true } },
                author: { select: { fullName: true, id: true } },
              },
            },
          },
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return { total, limit, items };
  }
  decide(actorId: string, id: string, input: z.infer<typeof reportDecision>) {
    return this.db.$transaction(async (tx) => {
      const ref = await tx.report.findUnique({
        where: { id },
        select: { reviewId: true },
      });
      if (!ref?.reviewId) throw missing();
      const reviewId = ref.reviewId;
      await lock(tx, reviewId);
      const report = await tx.report.findFirst({
        where: { id, reviewId, status: active },
        include: {
          review: {
            include: { property: { select: { name: true, ownerId: true } } },
          },
        },
      });
      if (!report?.review) throw stale();
      const row = report.review;
      version(report.updatedAt, input.updatedAt);
      version(row.updatedAt, input.reviewVersion);
      const hide = input.action === "HIDE",
        now = new Date();
      const targets = hide
        ? await tx.report.findMany({
            where: { reviewId, status: active },
            select: { id: true, reporterId: true },
          })
        : [{ id, reporterId: report.reporterId }];
      if (hide) {
        await tx.review.update({
          where: { id: reviewId },
          data: {
            status: "HIDDEN",
            hiddenReason: input.note,
            updatedAt: nextTime(row.updatedAt),
          },
        });
        await reviewNotice(
          tx,
          row.authorId,
          "Đánh giá đã bị ẩn",
          "Quản trị viên đã ẩn đánh giá của bạn tại " + row.property.name + ".",
        );
      }
      const result = await tx.report.updateMany({
        where: { id: { in: targets.map((t) => t.id) }, status: active },
        data: {
          status: hide ? "RESOLVED" : "DISMISSED",
          resolvedById: actorId,
          resolvedAt: now,
          resolutionNote: input.note,
        },
      });
      if (result.count !== targets.length) throw stale();
      await tx.notification.createMany({
        data: targets.map((t) => ({
          userId: t.reporterId,
          type: "REVIEW" as const,
          title: "Đã xử lý báo cáo đánh giá",
          data: { destination: "report" },
          message: hide
            ? "Quản trị viên đã ẩn đánh giá bạn báo cáo."
            : "Quản trị viên đã xem xét và không ẩn bài theo báo cáo của bạn.",
        })),
      });
      await tx.auditLog.createMany({
        data: targets.map((t) => ({
          actorId,
          entityId: t.id,
          entityType: "Report",
          action: "REVIEW_REPORT_" + input.action,
          reason: input.note,
          afterData: { reviewId },
        })),
      });
      return { count: targets.length };
    });
  }
  async notices(userId: string, page: number) {
    const where = { userId, type: "REVIEW" as const },
      limit = 10;
    const [total, unread, items] = await this.db.$transaction(
      [
        this.db.notification.count({ where }),
        this.db.notification.count({ where: { ...where, readAt: null } }),
        this.db.notification.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: {
            id: true,
            createdAt: true,
            title: true,
            message: true,
            readAt: true,
          },
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return { total, unread, limit, items };
  }
  async read(userId: string, id: string) {
    const where = { userId, id, type: "REVIEW" as const };
    const saved = await this.db.notification.updateMany({
      where: { ...where, readAt: null },
      data: { readAt: new Date() },
    });
    if (!saved.count && !(await this.db.notification.count({ where })))
      throw missing();
    return { id };
  }
}
