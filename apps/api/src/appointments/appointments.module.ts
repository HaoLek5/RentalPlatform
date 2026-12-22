import {
  BadRequestException,
  HttpException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Module,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiBody, ApiBearerAuth, ApiOperation } from "@nestjs/swagger";
import { z } from "zod";
import { Prisma } from "@rent/database";
import {
  viewingInput,
  guestViewingInput,
  viewingDuration,
  viewingSlots,
  viewingDeadline,
  responseWindow,
} from "@rent/shared";
import { lockGuest } from "./changes";
import { changeView, lastChange } from "./changes";
import { CalendarController } from "./calendar.controller";
import { ChangeController } from "./change.controller";
import { ExpiryWorker, expireProposals } from "./expiry";
import { OwnerAppointments } from "./owner.controller";
import { notifyViewing } from "./notices";
import { ViewingInbox, DeliveryWorker } from "./delivery";
import { Database, DatabaseModule } from "../database";
import { AuthModule } from "../auth/auth.module";
import { AccessGuard } from "../auth/access.guard";
import type { Principal } from "../auth/session.service";
import { parseInput } from "../parse-input";
import { visible } from "../listings/visibility";
import { log, type Tx } from "../properties/unit-store";

type Actor = { user: Principal };
type Target = { id: string; landlordId: string };
const duplicate = () =>
  new ConflictException({
    reason: "ACTIVE_APPOINTMENT",
    message: "Bạn đã có lịch đang chờ hoặc đã xác nhận cho tin này.",
  });
function receipt(a: {
  updatedAt: Date;
  id: string;
  status: string;
  startAt: Date;
  endAt: Date;
  createdAt: Date;
  message: string | null;
}) {
  return {
    id: a.id,
    updatedAt: a.updatedAt,
    change: null,
    cancellationReason: null,
    status: a.status,
    startAt: a.startAt,
    endAt: a.endAt,
    message: a.message,
    deadline:
      a.status === "PENDING" ? viewingDeadline(a.createdAt, a.startAt) : null,
  };
}
async function context(
  tx: Tx,
  user: Principal | null,
  slug: string,
  write: boolean,
) {
  if (user && user.role !== "USER")
    throw new ForbiddenException("Chỉ tài khoản người dùng có thể đặt lịch.");
  const [target] = await tx.$queryRaw<
    Target[]
  >`SELECT l.id,p."ownerId" AS "landlordId" ${visible()} AND l.slug=${slug} ${write ? Prisma.sql`FOR UPDATE OF l` : Prisma.empty}`;
  if (!target)
    throw new NotFoundException("Tin không còn nhận lịch xem phòng.");
  if (!user) return { target, hasPhone: true };
  if (target.landlordId === user.id)
    throw new ForbiddenException(
      "Bạn không thể đặt lịch xem phòng của chính mình.",
    );
  const me = await tx.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { phone: true },
  });
  return { target, hasPhone: !!me.phone?.trim() };
}
@ApiTags("Lịch xem phòng")
@ApiBearerAuth()
@UseGuards(AccessGuard)
@Controller("appointments")
class AppointmentsController {
  constructor(private db: Database) {}
  @Get(":slug")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Kiểm tra hồ sơ và lịch của tôi trên tin" })
  async state(@Req() { user }: Actor, @Param("slug") slug: string) {
    return this.db.$transaction(async (tx) => {
      const { target, hasPhone } = await context(tx, user, slug, false);
      const now = new Date();
      const current = await tx.appointment.findFirst({
        include: { appointmentRescheduleAsAppointment: lastChange },
        where: {
          roomShareId: target.id,
          requesterId: user.id,
          OR: [
            { status: "CONFIRMED" },
            {
              status: "PENDING",
              startAt: { gt: now },
              createdAt: { gt: new Date(+now - responseWindow) },
            },
          ],
        },
      });
      return {
        data: {
          rejectedStart: current
            ? null
            : await tx.appointment
                .findFirst({
                  where: { roomShareId: target.id, requesterId: user.id },
                  orderBy: [{ createdAt: "desc" }, { id: "desc" }],
                  select: { status: true, startAt: true },
                })
                .then((a) => (a?.status === "REJECTED" ? a.startAt : null)),
          serverTime: now,
          hasPhone,
          current: current
            ? {
                ...receipt(current),
                change: changeView(
                  current.appointmentRescheduleAsAppointment[0],
                  user?.id ?? null,
                  current,
                ),
              }
            : null,
        },
      };
    });
  }
  @Post(":slug")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Gửi yêu cầu xem phòng 30 phút theo giờ Việt Nam" })
  @ApiBody({
    schema: z.toJSONSchema(viewingInput, {
      io: "input",
      target: "draft-7",
    }) as object,
  })
  async request(
    @Req() { user }: Actor,
    @Param("slug") slug: string,
    @Body() raw: unknown,
  ) {
    return book(this.db, slug, parseInput(viewingInput, raw), user);
  }
}
@Controller("guest-viewings")
class GuestViewings {
  constructor(private db: Database) {}
  private requests = new Map<string, number[]>();
  private limit(ip: string) {
    const now = Date.now();
    for (const [key, items] of this.requests)
      if (items[items.length - 1] <= now - 60000) this.requests.delete(key);
    const recent = (this.requests.get(ip) ?? []).filter((t) => t > now - 60000);
    if (recent.length >= 10 || this.requests.size >= 10000)
      throw new HttpException("Vui lòng thử lại sau một phút.", 429);
    this.requests.set(ip, [...recent, now]);
  }
  @Post(":slug")
  @ApiOperation({ summary: "Khách gửi lịch xem phòng bằng liên kết riêng" })
  @ApiBody({
    schema: z.toJSONSchema(guestViewingInput, {
      io: "input",
      target: "draft-7",
    }) as object,
  })
  @Header("Cache-Control", "private, no-store")
  request(
    @Req() req: { ip: string },
    @Param("slug") slug: string,
    @Body() raw: unknown,
  ) {
    this.limit(req.ip);
    const input = parseInput(guestViewingInput, raw);
    return book(this.db, slug, input, null, {
      guestName: input.guestName,
      guestPhone: input.guestPhone,
    });
  }
  @Post("receipt/:id")
  @ApiOperation({ summary: "Tra cứu bằng mã lịch và số điện thoại khách" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["guestPhone"],
      properties: { guestPhone: { type: "string" } },
    },
  })
  @Header("Cache-Control", "private, no-store")
  async lookup(
    @Req() req: { ip: string },
    @Param("id") id: string,
    @Body() raw: unknown,
  ) {
    this.limit(req.ip);
    const query = parseInput(guestViewingInput.pick({ guestPhone: true }), raw);
    const row = await this.db.appointment.findFirst({
      where: { id: parseInput(z.uuid(), id), ...query, requesterId: null },
      select: {
        status: true,
        startAt: true,
        endAt: true,
        createdAt: true,
        roomShare: {
          select: {
            status: true,
            unit: { select: { property: { select: { addressLine: true } } } },
          },
        },
      },
    });
    if (!row) throw new NotFoundException("Không tìm thấy lịch.");
    const status =
      row.status === "PENDING" &&
      viewingDeadline(row.createdAt, row.startAt) <= new Date()
        ? "EXPIRED"
        : row.status;
    return {
      data: {
        status,
        startAt: row.startAt,
        address:
          status === "CONFIRMED" &&
          row.endAt > new Date() &&
          ["PUBLISHED", "PAUSED", "EXPIRED"].includes(row.roomShare.status)
            ? row.roomShare.unit.property.addressLine
            : null,
      },
    };
  }
}
async function book(
  db: Database,
  slug: string,
  input: z.output<typeof viewingInput>,
  user: Principal | null,
  guest?: { guestName: string; guestPhone: string },
) {
  try {
    return await db.$transaction(async (tx) => {
      const { target, hasPhone } = await context(tx, user, slug, true);
      if (guest) {
        await lockGuest(tx, guest.guestPhone);
        if (
          (await tx.appointment.count({
            where: {
              guestPhone: guest.guestPhone,
              createdAt: { gte: new Date(Date.now() - 3600000) },
            },
          })) >= 5
        )
          throw new HttpException(
            "Bạn đã đạt giới hạn đặt lịch trong giờ.",
            429,
          );
      }
      if (!hasPhone)
        throw new BadRequestException({
          reason: "PHONE_REQUIRED",
          message: "Hãy bổ sung số điện thoại trong hồ sơ trước khi đặt lịch.",
        });
      const now = new Date();
      if (!viewingSlots(+now).some((s) => s.startAt === input.startAt))
        throw new BadRequestException(
          "Chọn giờ bắt đầu từ 07:00 đến 20:30, cách nhau 30 phút, trước ít nhất 2 giờ và tối đa 14 ngày.",
        );
      const startAt = new Date(input.startAt),
        endAt = new Date(+startAt + viewingDuration);
      const pair = {
        roomShareId: target.id,
        requesterId: user?.id ?? null,
        ...guest,
      };
      const old = await tx.appointment.findFirst({
        where: {
          roomShareId: target.id,
          ...(guest
            ? { guestPhone: guest.guestPhone }
            : { requesterId: pair.requesterId }),
          status: { in: ["PENDING", "CONFIRMED"] },
        },
      });
      if (old) {
        if (
          old.status === "CONFIRMED" ||
          viewingDeadline(old.createdAt, old.startAt) > now
        )
          throw duplicate();
        const changed = await tx.appointment.updateMany({
          where: { id: old.id, status: "PENDING", updatedAt: old.updatedAt },
          data: { status: "EXPIRED" },
        });
        if (!changed.count) throw duplicate();
        await expireProposals(tx, old.id, now);
        await log(
          tx,
          user?.id ?? null,
          old.id,
          "APPOINTMENT_EXPIRE",
          { status: "EXPIRED" },
          "Appointment",
        );
      }
      const ids = user ? [user.id, target.landlordId] : [target.landlordId];
      const conflict = await tx.appointment.findFirst({
        where: {
          status: "CONFIRMED",
          startAt: { lt: endAt },
          endAt: { gt: startAt },
          OR: [
            { landlordId: { in: ids } },
            { requesterId: { in: ids } },
            ...(guest ? [{ guestPhone: guest.guestPhone }] : []),
          ],
        },
        select: { id: true },
      });
      if (conflict)
        throw new ConflictException(
          "Khung giờ đã có lịch xác nhận. Hãy chọn giờ khác.",
        );
      const saved = await tx.appointment.create({
        data: {
          ...pair,
          landlordId: target.landlordId,
          startAt,
          endAt,
          createdAt: now,
          status: "PENDING",
          message: input.message || null,
        },
      });
      await log(
        tx,
        user?.id ?? null,
        saved.id,
        "APPOINTMENT_REQUEST",
        {
          roomShareId: target.id,
          startAt: input.startAt,
          status: saved.status,
        },
        "Appointment",
      );
      await notifyViewing(tx, saved.id, "REQUEST", user?.id);
      return { data: receipt(saved) };
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      throw duplicate();
    throw e;
  }
}
@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [
    AppointmentsController,
    GuestViewings,
    OwnerAppointments,
    ChangeController,
    CalendarController,
    ViewingInbox,
  ],
  providers: [ExpiryWorker, DeliveryWorker],
})
export class AppointmentsModule {}
