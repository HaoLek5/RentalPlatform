import {
  ApiBearerAuth,
  ApiTags,
  ApiOperation,
  ApiQuery,
  ApiBody,
} from "@nestjs/swagger";
import {
  Controller,
  Get,
  Patch,
  Body,
  Param,
  ParseUUIDPipe,
  Req,
  UseGuards,
  Query,
  Header,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import { calendarWeek, responseWindow, viewingResult } from "@rent/shared";
import { Database } from "../database";
import { AccessGuard } from "../auth/access.guard";
import { OwnerGuard } from "../properties/owner.guard";
import { names } from "../properties/locations";
import { log, version, nextTime } from "../properties/unit-store";
import { parseInput } from "../parse-input";
import { publicText } from "../listings/public-text";

type Actor = { user: { id: string } };
const owned = (landlordId: string) => ({
  landlordId,
  roomShare: { unit: { property: { ownerId: landlordId } } },
});
@ApiTags("Quản lý lịch xem phòng")
@ApiBearerAuth()
@UseGuards(AccessGuard, OwnerGuard)
@Controller("viewings")
export class CalendarController {
  constructor(private db: Database) {}
  @Get("calendar")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Bảy ngày lịch hai vai trò theo giờ Việt Nam" })
  @ApiQuery({ name: "from", type: String, example: "2026-12-19" })
  async week(@Req() { user }: Actor, @Query() query: unknown) {
    const { from } = parseInput(calendarWeek, query);
    const start = new Date(from + "T00:00:00+07:00"),
      now = new Date();
    const rows = await this.db.appointment.findMany({
      where: {
        startAt: { gte: start, lt: new Date(+start + 7 * 86400000) },
        AND: [
          { OR: [{ requesterId: user.id }, owned(user.id)] },
          {
            OR: [
              { status: { in: ["CONFIRMED", "COMPLETED", "NO_SHOW"] } },
              {
                status: "PENDING",
                startAt: { gt: now },
                createdAt: { gt: new Date(+now - responseWindow) },
              },
            ],
          },
        ],
      },
      select: {
        id: true,
        status: true,
        startAt: true,
        endAt: true,
        landlordId: true,
        roomShare: {
          select: {
            status: true,
            title: true,
            unit: { select: { property: { select: { addressLine: true } } } },
          },
        },
      },
      orderBy: [{ startAt: "asc" }, { id: "asc" }],
    });
    return {
      data: rows.map(
        ({ id, status, startAt, endAt, landlordId, roomShare }) => ({
          id,
          status,
          startAt,
          endAt,
          role: landlordId === user.id ? "LANDLORD" : "REQUESTER",
          title:
            roomShare.status === "BLOCKED"
              ? "Tin đã bị khóa"
              : publicText(
                  roomShare.title,
                  roomShare.unit.property.addressLine,
                ),
        }),
      ),
    };
  }
  @Get(":id/address")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({
    summary: "Địa chỉ dành riêng cho người đặt đã được xác nhận",
  })
  async address(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const row = await this.db.appointment.findFirst({
      where: {
        id,
        requesterId: user.id,
        status: "CONFIRMED",
        roomShare: { status: { in: ["PUBLISHED", "PAUSED", "EXPIRED"] } },
      },
      select: {
        landlordId: true,
        roomShare: {
          select: {
            unit: {
              select: {
                property: {
                  select: {
                    ownerId: true,
                    addressLine: true,
                    provinceCode: true,
                    wardCode: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!row || row.landlordId !== row.roomShare.unit.property.ownerId)
      throw new NotFoundException("Địa chỉ không khả dụng.");
    const p = row.roomShare.unit.property;
    const { wardName, provinceName } = names(p.provinceCode, p.wardCode);
    return {
      data: {
        address: [p.addressLine, wardName, provinceName]
          .filter(Boolean)
          .join(", "),
      },
    };
  }

  @Patch(":id/result")
  @ApiOperation({ summary: "Chủ trọ ghi nhận kết quả sau giờ kết thúc" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["updatedAt", "action"],
      properties: {
        updatedAt: { type: "string", format: "date-time" },
        action: { type: "string", enum: ["COMPLETED", "NO_SHOW"] },
      },
    },
  })
  async result(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    const { action: status, updatedAt } = parseInput(viewingResult, body);
    return this.db.$transaction(async (tx) => {
      const where = { id, ...owned(user.id) };
      const row = await tx.appointment.findFirst({
        where,
        select: { updatedAt: true, roomShareId: true },
      });
      if (!row) throw new NotFoundException("Không tìm thấy lịch.");
      version(row.updatedAt, updatedAt);
      const now = new Date();
      const saved = await tx.appointment.updateMany({
        where: {
          ...where,
          updatedAt: row.updatedAt,
          status: "CONFIRMED",
          endAt: { lte: now },
        },
        data: {
          status,
          updatedAt: nextTime(row.updatedAt),
          completedAt: status === "COMPLETED" ? now : null,
        },
      });
      if (!saved.count)
        throw new ConflictException(
          "Chỉ ghi nhận một lần khi lịch đã xác nhận kết thúc.",
        );
      await log(
        tx,
        user.id,
        id,
        "APPOINTMENT_" + status,
        { status, roomShareId: row.roomShareId },
        "Appointment",
      );
      return { data: { id, status } };
    });
  }
}
