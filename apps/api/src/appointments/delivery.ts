import {
  Controller,
  Get,
  Header,
  Injectable,
  Logger,
  Param,
  ParseUUIDPipe,
  Patch,
  Req,
  UseGuards,
  NotFoundException,
  Query,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiTags,
  ApiOperation,
  ApiQuery,
} from "@nestjs/swagger";
import { z } from "zod";
import { Database } from "../database";
import { AccessGuard } from "../auth/access.guard";
import { Mailer } from "../auth/mailer";
import { OwnerGuard } from "../properties/owner.guard";
import { parseInput } from "../parse-input";

type Actor = { user: { id: string } };
@ApiTags("Thông báo lịch xem phòng")
@ApiBearerAuth()
@UseGuards(AccessGuard, OwnerGuard)
@Controller("viewings/notices")
export class ViewingInbox {
  constructor(private db: Database) {}
  @Get()
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Thông báo lịch xem phòng của tôi" })
  @ApiQuery({ name: "page", required: false, type: Number })
  async list(@Req() { user }: Actor, @Query() query: unknown) {
    const { page } = parseInput(
      z.strictObject({
        page: z.coerce.number().int().min(1).max(1000000).default(1),
      }),
      query,
    );
    const where = { type: "APPOINTMENT" as const, userId: user.id },
      limit = 10;
    const [unread, total, items] = await this.db.$transaction(
      [
        this.db.notification.count({ where: { ...where, readAt: null } }),
        this.db.notification.count({ where }),
        this.db.notification.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * limit,
          take: limit,
          select: {
            id: true,
            title: true,
            message: true,
            readAt: true,
            createdAt: true,
          },
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return { data: { unread, total, limit, items } };
  }
  @Patch(":id/read")
  @ApiOperation({ summary: "Đánh dấu đã đọc" })
  async mark(@Req() { user }: Actor, @Param("id", ParseUUIDPipe) id: string) {
    const where = { id, userId: user.id, type: "APPOINTMENT" as const };
    const saved = await this.db.notification.updateMany({
      where: { ...where, readAt: null },
      data: { readAt: new Date() },
    });
    if (!saved.count && !(await this.db.notification.count({ where })))
      throw new NotFoundException("Không tìm thấy thông báo.");
    return { data: { id } };
  }
}

// Claim a short lease in PostgreSQL. Never hold a transaction open during SMTP.
@Injectable()
export class DeliveryWorker {
  constructor(
    private db: Database,
    private mail: Mailer,
  ) {}
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  onModuleInit() {
    const run = async () => {
      if (this.running) return;
      this.running = true;
      try {
        await this.deliver();
      } catch {
        Logger.error("Không thể xử lý thư lịch hẹn.", "DeliveryWorker");
      } finally {
        this.running = false;
      }
    };
    void run();
    this.timer = setInterval(() => void run(), 5000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  private async deliver() {
    const now = Date.now(),
      lease = new Date(now + 120000).toISOString();
    const rows = await this.db.$queryRaw<
      {
        id: string;
        email: string;
        title: string;
        message: string;
        owner: boolean;
        attempts: number;
      }[]
    >`
WITH batch AS (
 SELECT n.id FROM "Notification" n JOIN "User" u ON u.id=n."userId"
 WHERE n.type='APPOINTMENT' AND n.data->>'next' <= ${new Date(now).toISOString()}
 AND u."emailVerifiedAt" IS NOT NULL AND u.status='ACTIVE' AND u."deletedAt" IS NULL AND u.role='USER'
 ORDER BY n."createdAt",n.id LIMIT 10 FOR UPDATE OF n SKIP LOCKED
)
UPDATE "Notification" n SET data=n.data||jsonb_build_object('next',${lease}::text,'attempts',COALESCE((n.data->>'attempts')::int,0)+1),"updatedAt"=NOW()
FROM batch b,"User" u WHERE n.id=b.id AND u.id=n."userId"
RETURNING n.id,u.email,n.title,n.message,(n.data->>'owner')::boolean AS owner,(n.data->>'attempts')::int AS attempts`;
    await Promise.all(
      rows.map(async (r) => {
        let result:
          { sentAt: string } | { failedAt: string } | { next: string };
        try {
          await this.mail.viewing(r.email, r.title, r.message, r.owner, r.id);
          result = { sentAt: new Date().toISOString() };
        } catch {
          result =
            r.attempts >= 5
              ? { failedAt: new Date().toISOString() }
              : {
                  next: new Date(
                    Date.now() + 60000 * 2 ** (r.attempts - 1),
                  ).toISOString(),
                };
          Logger.warn(
            "Gửi thư lịch hẹn thất bại lần " + r.attempts,
            "DeliveryWorker",
          );
        }
        await this.db
          .$executeRaw`UPDATE "Notification" SET data=(data-'next')||${JSON.stringify(result)}::jsonb,"updatedAt"=NOW() WHERE id=${r.id}::uuid AND data->>'next'=${lease}`;
      }),
    );
  }
}
