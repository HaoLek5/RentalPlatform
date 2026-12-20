import {
  BadRequestException,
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
  viewingDuration,
  viewingSlots,
  viewingDeadline,
  responseWindow,
} from "@rent/shared";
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
type Target = { id: string; landlordId: string; expiresAt: Date };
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
async function context(tx: Tx, user: Principal, slug: string, write: boolean) {
  if (user.role !== "USER")
    throw new ForbiddenException("Chỉ tài khoản người dùng có thể đặt lịch.");
  const [target] = await tx.$queryRaw<
    Target[]
  >`SELECT l.id,p."ownerId" AS "landlordId",l."expiresAt" ${visible()} AND l.slug=${slug} ${write ? Prisma.sql`FOR UPDATE OF l` : Prisma.empty}`;
  if (!target || target.expiresAt <= new Date())
    throw new NotFoundException("Tin không còn nhận lịch xem phòng.");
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
          listingId: target.id,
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
                  where: { listingId: target.id, requesterId: user.id },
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
                  user.id,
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
    const input = parseInput(viewingInput, raw);
    try {
      return await this.db.$transaction(async (tx) => {
        const { target, hasPhone } = await context(tx, user, slug, true);
        if (!hasPhone)
          throw new BadRequestException({
            reason: "PHONE_REQUIRED",
            message:
              "Hãy bổ sung số điện thoại trong hồ sơ trước khi đặt lịch.",
          });
        const now = new Date();
        if (!viewingSlots(+now).some((s) => s.startAt === input.startAt))
          throw new BadRequestException(
            "Chọn giờ bắt đầu từ 07:00 đến 20:30, cách nhau 30 phút, trước ít nhất 2 giờ và tối đa 14 ngày.",
          );
        const startAt = new Date(input.startAt),
          endAt = new Date(+startAt + viewingDuration);
        const pair = { listingId: target.id, requesterId: user.id };
        const old = await tx.appointment.findFirst({
          where: { ...pair, status: { in: ["PENDING", "CONFIRMED"] } },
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
            user.id,
            old.id,
            "APPOINTMENT_EXPIRE",
            { status: "EXPIRED" },
            "Appointment",
          );
        }
        const ids = [user.id, target.landlordId];
        const conflict = await tx.appointment.findFirst({
          where: {
            status: "CONFIRMED",
            startAt: { lt: endAt },
            endAt: { gt: startAt },
            OR: [{ landlordId: { in: ids } }, { requesterId: { in: ids } }],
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
          user.id,
          saved.id,
          "APPOINTMENT_REQUEST",
          {
            listingId: target.id,
            startAt: input.startAt,
            status: saved.status,
          },
          "Appointment",
        );
        await notifyViewing(tx, saved.id, "REQUEST", user.id);
        return { data: receipt(saved) };
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002"
      )
        throw duplicate();
      throw e;
    }
  }
}
@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [
    AppointmentsController,
    OwnerAppointments,
    ChangeController,
    CalendarController,
    ViewingInbox,
  ],
  providers: [ExpiryWorker, DeliveryWorker],
})
export class AppointmentsModule {}
