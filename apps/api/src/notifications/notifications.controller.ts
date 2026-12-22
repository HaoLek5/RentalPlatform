import {
  Body,
  Controller,
  Get,
  Header,
  NotFoundException,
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
import {
  noticeFilter,
  noticeKind,
  noticeLimit,
  noticeRead,
  notificationPage,
  type NoticeKind,
} from "@rent/shared";
import { AccessGuard } from "../auth/access.guard";
import type { Principal } from "../auth/session.service";
import { Database } from "../database";
import { parseInput } from "../parse-input";

type Actor = { user: Principal };
const metadata = z.object({
  contractId: z.uuid().optional(),
  owner: z.boolean().optional(),
  destination: z.string().optional(),
});
type Meta = z.infer<typeof metadata>;
function destination(
  type: NoticeKind,
  title: string,
  meta: Meta,
  owned: Set<string>,
) {
  const landlord = !!meta.contractId && owned.has(meta.contractId);
  switch (type) {
    case "APPOINTMENT":
      return meta.owner ? "/appointments" : "/my-viewings";
    case "REVIEW":
      // Notifications from Phase 13 predate explicit routing metadata.
      if (meta.destination === "reviews" || title === "Có đánh giá mới")
        return "/reviews";
      if (
        meta.destination === "report" ||
        title === "Đã xử lý báo cáo đánh giá"
      )
        return "/account";
      return "/tenancy";
    case "MOVE_OUT":
    case "CONTRACT_EXPIRING":
      return landlord ? "/contracts" : "/tenancy";
    case "MAINTENANCE":
      return landlord ? "/maintenance" : "/tenancy";
    case "MODERATION":
      return "/listings";
    default:
      return "/tenancy";
  }
}

@ApiTags("Trung tâm thông báo")
@ApiBearerAuth()
@UseGuards(AccessGuard)
@Controller("notifications")
export class NotificationsController {
  constructor(private db: Database) {}
  @Get("count")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Số thông báo chưa đọc của tôi" })
  async count(@Req() { user }: Actor) {
    return {
      data: {
        unread: await this.db.notification.count({
          where: { userId: user.id, type: { not: "REVIEW" }, readAt: null },
        }),
      },
    };
  }
  @Get()
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Thông báo của tôi theo phân hệ và trạng thái đọc" })
  @ApiQuery({ name: "type", enum: noticeKind.options, required: false })
  @ApiQuery({ name: "state", enum: ["ALL", "UNREAD", "READ"], required: false })
  @ApiQuery({ name: "page", type: Number, required: false })
  async list(@Req() { user }: Actor, @Query() query: unknown) {
    const { page, type, state } = parseInput(noticeFilter, query);
    const userId = user.id,
      limit = noticeLimit;
    const where = {
      userId,
      type,
      NOT: { type: "REVIEW" as const },
      ...(state === "ALL"
        ? {}
        : { readAt: state === "UNREAD" ? null : { not: null } }),
    };
    return this.db.$transaction(
      async (tx) => {
        const total = await tx.notification.count({ where });
        const unread = await tx.notification.count({
          where: { userId, type: { not: "REVIEW" }, readAt: null },
        });
        const types = await tx.notification.groupBy({
          by: ["type"],
          where: { userId, type: { not: "REVIEW" } },
          orderBy: { type: "asc" },
        });
        const rows = await tx.notification.findMany({
          where,
          select: {
            id: true,
            title: true,
            message: true,
            createdAt: true,
            readAt: true,
            type: true,
            data: true,
          },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * limit,
          take: limit,
        });
        const safe = rows.map(({ data, ...item }) => ({
          item,
          meta: metadata.safeParse(data).data ?? {},
        }));
        const ids = safe.flatMap(({ meta }) =>
          meta.contractId ? [meta.contractId] : [],
        );
        const contracts = ids.length
          ? await tx.contract.findMany({
              where: {
                id: { in: ids },
                unit: { property: { ownerId: userId } },
              },
              select: { id: true },
            })
          : [];
        const owned = new Set(contracts.map((c) => c.id));
        return {
          data: notificationPage.parse({
            page,
            limit,
            total,
            unread,
            types: types.map((t) => t.type),
            items: safe.map(({ item, meta }) => ({
              ...item,
              createdAt: item.createdAt.toISOString(),
              readAt: item.readAt?.toISOString() ?? null,
              href: destination(item.type, item.title, meta, owned),
            })),
          }),
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  @Patch("read")
  @ApiOperation({ summary: "Đánh dấu đã đọc tối đa một trang thông báo" })
  @ApiBody({
    schema: z.toJSONSchema(noticeRead, {
      target: "draft-7",
      io: "input",
    }) as object,
  })
  async read(@Req() { user }: Actor, @Body() body: unknown) {
    const ids = [...new Set(parseInput(noticeRead, body).ids)];
    const where = { id: { in: ids }, userId: user.id };
    return this.db.$transaction(async (tx) => {
      if ((await tx.notification.count({ where })) !== ids.length)
        throw new NotFoundException("Không tìm thấy thông báo.");
      const { count } = await tx.notification.updateMany({
        where: { ...where, readAt: null },
        data: { readAt: new Date() },
      });
      return { data: { count } };
    });
  }
}
