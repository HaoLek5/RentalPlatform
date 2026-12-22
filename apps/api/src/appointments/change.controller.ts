import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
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
import { z } from "zod";
import {
  viewingAction,
  viewingDeadline,
  viewingDuration,
  viewingSlots,
} from "@rent/shared";
import { notifyViewing } from "./notices";
import { Database } from "../database";
import { AccessGuard } from "../auth/access.guard";
import { OwnerGuard } from "../properties/owner.guard";
import { parseInput } from "../parse-input";
import { log, nextTime, version } from "../properties/unit-store";
import { visible } from "../listings/visibility";
import { publicText } from "../listings/public-text";
import {
  changeView,
  changeDeadline,
  lastChange,
  ensureFree,
  lockPeople,
} from "./changes";
import { expireProposals } from "./expiry";

type Actor = { user: { id: string } };
const stale = () =>
  new ConflictException("Lịch hoặc đề xuất không còn hiệu lực. Hãy tải lại.");
@ApiTags("Quản lý lịch xem phòng")
@ApiBearerAuth()
@UseGuards(AccessGuard, OwnerGuard)
@Controller("viewings")
export class ChangeController {
  constructor(private db: Database) {}
  @Get()
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Lịch của người đặt, kể cả khi tin tạm dừng" })
  async list(@Req() { user }: Actor, @Query() query: unknown) {
    const { page } = parseInput(
      z.strictObject({
        page: z.coerce.number().int().min(1).max(1000000).default(1),
      }),
      query,
    );
    const limit = 12,
      where = { requesterId: user.id };
    const [total, rows] = await this.db.$transaction(
      [
        this.db.appointment.count({ where }),
        this.db.appointment.findMany({
          where,
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          skip: (page - 1) * limit,
          take: limit,
          include: {
            appointmentRescheduleAsAppointment: lastChange,
            roomShare: {
              select: {
                title: true,
                status: true,
                unit: {
                  select: { property: { select: { addressLine: true } } },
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
        total,
        page,
        limit,
        items: rows.map((r) => {
          const deadline = viewingDeadline(r.createdAt, r.startAt);
          const status =
            r.status === "PENDING" && deadline <= new Date()
              ? "EXPIRED"
              : r.status;
          return {
            id: r.id,
            status,
            startAt: r.startAt,
            endAt: r.endAt,
            updatedAt: r.updatedAt,
            deadline: status === "PENDING" ? deadline : null,
            message: r.message,
            cancellationReason: r.cancellationReason,
            change: changeView(
              r.appointmentRescheduleAsAppointment[0],
              user.id,
              r,
            ),

            title:
              r.roomShare.status === "BLOCKED"
                ? "Tin không còn hiển thị"
                : publicText(
                    r.roomShare.title,
                    r.roomShare.unit.property.addressLine,
                  ),
          };
        }),
      },
    };
  }
  @Patch(":id")
  @ApiBody({
    schema: z.toJSONSchema(viewingAction, {
      target: "draft-7",
      io: "input",
    }) as object,
  })
  @ApiOperation({ summary: "Đề xuất, phản hồi, rút đề xuất hoặc hủy lịch" })
  async change(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() raw: unknown,
  ) {
    const input = parseInput(viewingAction, raw);
    return this.db.$transaction(async (tx) => {
      const [target] = await tx.$queryRaw<
        {
          roomShareId: string;
          requesterId: string | null;
          landlordId: string;
        }[]
      >`
 SELECT a."listingId" AS "roomShareId",a."requesterId",a."landlordId" FROM "Appointment" a JOIN "Listing" l ON l.id=a."listingId" JOIN "Unit" u ON u.id=l."unitId"
 WHERE a.id=${id}::uuid AND (a."requesterId"=${user.id}::uuid OR a."landlordId"=${user.id}::uuid) FOR UPDATE OF u`;
      if (!target) throw new NotFoundException("Không tìm thấy lịch.");
      const moving = input.action === "PROPOSE" || input.action === "ACCEPT";
      if (moving && !target.requesterId)
        throw new ConflictException("Hãy liên hệ khách để hủy và đặt lại giờ.");
      if (moving) {
        await tx.$queryRaw`SELECT id FROM "Listing" WHERE id=${target.roomShareId}::uuid FOR UPDATE`;
        await lockPeople(tx, target.landlordId, target.requesterId);
      }
      await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id=${id}::uuid FOR UPDATE`;
      const row = await tx.appointment.findUniqueOrThrow({
        where: { id },
        include: {
          appointmentRescheduleAsAppointment: { where: { status: "PENDING" } },
          roomShare: {
            select: {
              status: true,
              unit: { select: { property: { select: { ownerId: true } } } },
            },
          },
        },
      });
      version(row.updatedAt, input.updatedAt);
      const now = new Date(),
        updatedAt = nextTime(row.updatedAt);
      const pending = row.status === "PENDING";
      if (
        (!pending && row.status !== "CONFIRMED") ||
        row.startAt <= now ||
        (pending && viewingDeadline(row.createdAt, row.startAt) <= now)
      )
        throw stale();
      if (moving) {
        if (row.roomShare.unit.property.ownerId !== row.landlordId)
          throw stale();
        if (pending || !["PAUSED", "EXPIRED"].includes(row.roomShare.status)) {
          const [live] = await tx.$queryRaw<
            { expiresAt: Date }[]
          >`SELECT l."expiresAt" ${visible()} AND l.id=${row.roomShareId}::uuid`;
          if (!live) throw stale();
        }
      }
      let proposal = row.appointmentRescheduleAsAppointment.at(0);
      if (proposal && changeDeadline(proposal, row) <= now) {
        await expireProposals(tx, id, now);
        proposal = undefined;
      }
      const free = (start: Date, end: Date) =>
        ensureFree(
          tx,
          [row.landlordId, row.requesterId ?? row.landlordId],
          start,
          end,
          id,
        );
      let status: typeof row.status = row.status,
        startAt = row.startAt,
        endAt = row.endAt;
      let proposalId = proposal?.id;
      if (input.action === "CANCEL") {
        status = "CANCELLED";
        if (proposal)
          await tx.appointmentReschedule.update({
            where: { id: proposal.id },
            data: {
              status: "CANCELLED",
              respondedAt: now,
              respondedById: user.id,
            },
          });
      } else if (input.action === "PROPOSE") {
        if (pending && user.id !== row.landlordId)
          throw new ForbiddenException(
            "Chỉ chủ trọ có thể đề xuất giờ khác khi yêu cầu chưa xác nhận.",
          );
        if (proposal)
          throw new ConflictException("Đã có một đề xuất đang chờ.");
        if (
          !viewingSlots(+now).some((s) => s.startAt === input.startAt) ||
          input.startAt === row.startAt.toISOString()
        )
          throw new BadRequestException(
            "Chọn giờ mới khác giờ cũ, trước 2 giờ đến 14 ngày.",
          );
        const proposedStartAt = new Date(input.startAt),
          proposedEndAt = new Date(+proposedStartAt + viewingDuration);
        await free(proposedStartAt, proposedEndAt);
        proposalId = (
          await tx.appointmentReschedule.create({
            data: {
              appointmentId: id,
              requestedById: user.id,
              originalStartAt: startAt,
              originalEndAt: endAt,
              proposedStartAt,
              proposedEndAt,
              reason: input.reason || null,
              createdAt: now,
            },
          })
        ).id;
      } else {
        if (
          !proposal ||
          proposal.id !== input.proposalId ||
          +proposal.originalStartAt !== +row.startAt
        )
          throw stale();
        if (
          (input.action === "WITHDRAW") !==
          (proposal.requestedById === user.id)
        )
          throw new ForbiddenException("Bạn không thể thực hiện phản hồi này.");
        if (input.action === "ACCEPT") {
          startAt = proposal.proposedStartAt;
          endAt = proposal.proposedEndAt;
          await free(startAt, endAt);
          status = "CONFIRMED";
        }
        await tx.appointmentReschedule.update({
          where: { id: proposal.id },
          data: {
            status:
              input.action === "ACCEPT"
                ? "ACCEPTED"
                : input.action === "DECLINE"
                  ? "REJECTED"
                  : "CANCELLED",
            respondedById: user.id,
            respondedAt: now,
          },
        });
      }
      await tx.appointment.update({
        where: { id },
        data: {
          updatedAt,
          status,
          startAt,
          endAt,
          ...(input.action === "CANCEL"
            ? { cancelledById: user.id, cancellationReason: input.reason }
            : {}),
          ...(pending && status === "CONFIRMED" ? { confirmedAt: now } : {}),
        },
      });
      await log(
        tx,
        user.id,
        id,
        "APPOINTMENT_" + input.action,
        {
          status,
          startAt: startAt.toISOString(),
          proposalId: proposalId ?? null,
        },
        "Appointment",
      );
      await notifyViewing(
        tx,
        id,
        input.action,
        user.id,
        input.action === "PROPOSE" ? new Date(input.startAt) : undefined,
      );
      return { data: { id, status, updatedAt } };
    });
  }
}
