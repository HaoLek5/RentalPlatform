import { lockGuest } from "./changes";
import {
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
  Body,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from "@nestjs/swagger";
import { z } from "zod";
import { Prisma } from "@rent/database";
import {
  viewingFilter,
  viewingDeadline,
  viewingDecision,
  responseWindow,
} from "@rent/shared";
import { notifyViewing } from "./notices";
import { Database } from "../database";
import { changeView, lastChange, lockPeople, ensureFree } from "./changes";
import { AccessGuard } from "../auth/access.guard";
import { OwnerGuard } from "../properties/owner.guard";
import { parseInput } from "../parse-input";
import { visible } from "../listings/visibility";
import { log, version, nextTime } from "../properties/unit-store";

type Actor = { user: { id: string } };
const stale = () =>
  new ConflictException(
    "Yêu cầu đã được xử lý hoặc quá hạn. Hãy tải lại danh sách.",
  );
@ApiTags("Chủ trọ · lịch xem phòng")
@ApiBearerAuth()
@Controller("owner/appointments")
@UseGuards(AccessGuard, OwnerGuard)
export class OwnerAppointments {
  constructor(private db: Database) {}
  @Get()
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Lịch xem phòng theo trạng thái của chủ trọ" })
  @ApiQuery({
    name: "status",
    required: false,
    enum: [
      "PENDING",
      "CONFIRMED",
      "REJECTED",
      "EXPIRED",
      "CANCELLED",
      "COMPLETED",
      "NO_SHOW",
    ],
  })
  @ApiQuery({ name: "page", required: false, type: Number })
  async list(@Req() { user }: Actor, @Query() query: unknown) {
    const { page, status } = parseInput(viewingFilter, query);
    const now = new Date(),
      cutoff = new Date(+now - responseWindow),
      limit = 12;
    const where: Prisma.AppointmentWhereInput = {
      landlordId: user.id,
      roomShare: { unit: { property: { ownerId: user.id } } },
      ...(status === "EXPIRED"
        ? {
            OR: [
              { status: "EXPIRED" },
              {
                status: "PENDING",
                OR: [{ startAt: { lte: now } }, { createdAt: { lte: cutoff } }],
              },
            ],
          }
        : status === "PENDING"
          ? { status, startAt: { gt: now }, createdAt: { gt: cutoff } }
          : { status }),
    };
    const [total, rows] = await this.db.$transaction(
      [
        this.db.appointment.count({ where }),
        this.db.appointment.findMany({
          where,
          orderBy: [
            { startAt: status === "PENDING" ? "asc" : "desc" },
            { id: "asc" },
          ],
          skip: (page - 1) * limit,
          take: limit,
          select: {
            id: true,
            startAt: true,
            endAt: true,
            updatedAt: true,
            createdAt: true,
            message: true,
            cancellationReason: true,
            appointmentRescheduleAsAppointment: lastChange,
            guestName: true,
            guestPhone: true,
            requester: { select: { fullName: true, phone: true } },
            roomShare: {
              select: {
                slug: true,
                title: true,
                unit: {
                  select: { code: true, property: { select: { name: true } } },
                },
              },
            },
          },
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return {
      data: {
        serverTime: now,
        total,
        page,
        limit,
        items: rows.map(
          ({
            roomShare,
            requester,
            guestName,
            guestPhone,
            createdAt,
            appointmentRescheduleAsAppointment,
            ...r
          }) => ({
            change: changeView(appointmentRescheduleAsAppointment[0], user.id, {
              status,
              createdAt,
            }),
            ...r,
            status,
            deadline:
              status === "PENDING"
                ? viewingDeadline(createdAt, r.startAt)
                : null,
            guest: !requester,
            name: requester?.fullName ?? guestName,
            phone: ["PENDING", "CONFIRMED"].includes(status)
              ? (requester?.phone ?? guestPhone)
              : null,
            title: roomShare.title,
            slug: roomShare.slug,
            unit: roomShare.unit.code,
            property: roomShare.unit.property.name,
          }),
        ),
      },
    };
  }
  @Patch(":id")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Xác nhận hoặc từ chối một yêu cầu còn hạn" })
  @ApiBody({
    schema: z.toJSONSchema(viewingDecision, {
      target: "draft-7",
      io: "input",
    }) as object,
  })
  async decide(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    const input = parseInput(viewingDecision, body);
    const confirm = input.action === "CONFIRM";
    return this.db.$transaction(async (tx) => {
      const [target] = await tx.$queryRaw<
        { roomShareId: string; requesterId: string | null }[]
      >`
 SELECT a."listingId" AS "roomShareId",a."requesterId" FROM "Appointment" a
 JOIN "Listing" l ON l.id=a."listingId" JOIN "Unit" u ON u.id=l."unitId"
 JOIN "Property" p ON p.id=u."propertyId"
 WHERE a.id=${id}::uuid AND a."landlordId"=${user.id}::uuid AND p."ownerId"=${user.id}::uuid
 FOR UPDATE OF u`;
      if (!target)
        throw new NotFoundException("Không tìm thấy yêu cầu xem phòng.");
      const ids = target.requesterId
        ? [user.id, target.requesterId]
        : [user.id];
      if (confirm) {
        await tx.$queryRaw`SELECT id FROM "Listing" WHERE id=${target.roomShareId}::uuid FOR UPDATE`;
        await lockPeople(tx, user.id, target.requesterId);
        const [live] = await tx.$queryRaw<
          { expiresAt: Date }[]
        >`SELECT l."expiresAt" ${visible()} AND l.id=${target.roomShareId}::uuid`;
        if (!live)
          throw new ConflictException("Tin không còn nhận lịch xem phòng.");
      }
      const row = await tx.appointment.findUniqueOrThrow({
        where: { id },
        include: { appointmentRescheduleAsAppointment: lastChange },
      });
      if (
        changeView(row.appointmentRescheduleAsAppointment[0], user.id, row)
          ?.status === "PENDING"
      )
        throw new ConflictException("Hãy xử lý đề xuất đổi giờ trước.");
      version(row.updatedAt, input.updatedAt);
      if (
        row.status !== "PENDING" ||
        viewingDeadline(row.createdAt, row.startAt) <= new Date()
      )
        throw stale();
      if (confirm) {
        if (row.guestPhone) {
          await lockGuest(tx, row.guestPhone);
          if (
            await tx.appointment.findFirst({
              where: {
                guestPhone: row.guestPhone,
                status: "CONFIRMED",
                startAt: { lt: row.endAt },
                endAt: { gt: row.startAt },
              },
            })
          )
            throw new ConflictException("Khách đã có lịch trùng giờ.");
        }
        await ensureFree(tx, ids, row.startAt, row.endAt);
      }
      const now = new Date(),
        status = confirm ? "CONFIRMED" : "REJECTED";
      const updated = await tx.appointment.updateMany({
        where: {
          id,
          landlordId: user.id,
          status: "PENDING",
          updatedAt: row.updatedAt,
          startAt: { gt: now },
          createdAt: { gt: new Date(+now - responseWindow) },
        },
        data: {
          status,
          updatedAt: nextTime(row.updatedAt),
          confirmedAt: confirm ? now : null,
        },
      });
      if (!updated.count) throw stale();
      await log(
        tx,
        user.id,
        id,
        "APPOINTMENT_" + input.action,
        { status, roomShareId: row.roomShareId },
        "Appointment",
      );
      await notifyViewing(tx, id, input.action, user.id);
      return { data: { id, status } };
    });
  }
}
