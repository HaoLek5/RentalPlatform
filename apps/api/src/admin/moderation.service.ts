import {
  Injectable,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import type { z } from "zod";
import type { moderationFilter, moderationInput } from "@rent/shared";
import { Prisma } from "@rent/database";
import { closeViewings } from "../appointments/notices";
import { Database } from "../database";
import { version, nextTime } from "../properties/unit-store";
@Injectable()
export class ModerationService {
  constructor(private db: Database) {}
  async list({ page, q, status }: z.infer<typeof moderationFilter>) {
    const limit = 12;
    const where: Prisma.ListingWhereInput = {
      status: status ?? { in: ["PUBLISHED", "BLOCKED"] },
      OR: [{ status: "BLOCKED" }, { expiresAt: { gt: new Date() } }],
      ...(q
        ? {
            AND: [
              {
                OR: [
                  { title: { contains: q, mode: "insensitive" } },
                  { slug: q },
                ],
              },
            ],
          }
        : {}),
    };
    const [items, total] = await this.db.$transaction(
      [
        this.db.listing.findMany({
          where,
          select: {
            id: true,
            slug: true,
            title: true,
            status: true,
            moderationReason: true,
            updatedAt: true,
          },
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          take: limit,
          skip: (page - 1) * limit,
        }),
        this.db.listing.count({ where }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return { items, total, page, limit };
  }
  async change(
    actorId: string,
    id: string,
    input: z.infer<typeof moderationInput>,
  ) {
    return this.db.$transaction(async (tx) => {
      const [target] = await tx.$queryRaw<
        { unitId: string }[]
      >`SELECT l."unitId" FROM "Listing" l JOIN "Unit" u ON u.id=l."unitId" WHERE l.id=${id}::uuid FOR UPDATE OF u`;
      if (!target) throw new NotFoundException("Không tìm thấy tin.");
      const row = await tx.listing.findUniqueOrThrow({ where: { id } });
      version(row.updatedAt, input.updatedAt);
      const block = input.action === "BLOCK",
        now = new Date();
      const expired = !row.expiresAt || row.expiresAt <= now;
      if (
        block ? row.status !== "PUBLISHED" || expired : row.status !== "BLOCKED"
      )
        throw new ConflictException("Trạng thái tin đã thay đổi.");
      const rented =
        !block &&
        (await tx.contract.findFirst({
          where: {
            unitId: target.unitId,
            establishedAt: { gte: row.updatedAt },
            status: { in: ["ACTIVE", "SCHEDULED"] },
          },
          select: { id: true },
        }));
      const status = block
        ? "BLOCKED"
        : rented
          ? "RENTED"
          : expired
            ? "EXPIRED"
            : "PAUSED";
      const reason =
        status === "RENTED" || status === "EXPIRED" ? status : null;
      const result = await tx.listing.updateMany({
        where: { id, updatedAt: row.updatedAt, status: row.status },
        data: {
          status,
          updatedAt: nextTime(row.updatedAt),
          moderationReason: block ? input.reason : null,
          closedAt: reason ? now : null,
          closureReason: reason,
        },
      });
      if (!result.count) throw new ConflictException("Hãy tải lại tin.");
      if (block) await closeViewings(tx, "BLOCKED", [id], now);
      await tx.auditLog.create({
        data: {
          actorId,
          entityType: "Listing",
          entityId: id,
          action: "LISTING_" + input.action,
          reason: input.reason,
          beforeData: { status: row.status },
          afterData: { status },
        },
      });
      return { status };
    });
  }
}
