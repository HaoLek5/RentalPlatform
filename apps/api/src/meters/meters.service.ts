import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@rent/database";
import type {
  installMeter,
  switchMeter,
  meterMark,
  MeterSheet,
} from "@rent/shared";
import type { z } from "zod";
import { Database } from "../database";
import {
  unit,
  nextTime,
  version,
  log,
  type Tx,
} from "../properties/unit-store";

const date = (v: Date) => v.toISOString().slice(0, 10);
const local = (v: Date) => date(new Date(+v + 7 * 3600000));
const instant = (v: string) => {
  const at = new Date(v);
  if (+at > Date.now())
    throw new BadRequestException("Thời điểm ghi không được ở tương lai.");
  return at;
};
async function writable(tx: Tx, owner: string, room: string) {
  const { parent, view } = await unit(tx, owner, room, true);
  if (
    parent.status !== "ACTIVE" ||
    view.status === "ARCHIVED" ||
    view.status === "INACTIVE"
  )
    throw new ConflictException("Khu trọ hoặc phòng đã ngừng hoạt động.");
}
async function active(tx: Tx, room: string) {
  const c = await tx.contract.findFirst({
    where: { unitId: room, status: "ACTIVE" },
    select: {
      id: true,
      code: true,
      actualMoveInDate: true,
      actualMoveOutDate: true,
      contractServiceAsContract: {
        where: { billingMethod: "METERED" },
        select: { category: true },
      },
    },
  });
  if (!c?.actualMoveInDate) return null;
  return {
    id: c.id,
    code: c.code,
    moveIn: date(c.actualMoveInDate),
    moveOut: c.actualMoveOutDate && date(c.actualMoveOutDate),
    types: [
      ...new Set(
        c.contractServiceAsContract
          .map((s) => s.category)
          .filter((v) => v === "WATER" || v === "ELECTRICITY"),
      ),
    ],
  };
}
type Kind = Prisma.MeterReadingUncheckedCreateInput["readingType"];
function approve(
  tx: Tx,
  owner: string,
  meterId: string,
  contractId: string | null,
  readingAt: Date,
  readingType: Kind,
  value: string,
) {
  return tx.meterReading.create({
    data: {
      meterId,
      contractId,
      readingType,
      readingAt,
      submittedValue: value,
      approvedValue: value,
      submittedById: owner,
      approvedById: owner,
      approvedAt: new Date(),
      source: "LANDLORD",
      status: "APPROVED",
    },
  });
}
@Injectable()
export class Meters {
  constructor(private db: Database) {}
  list(owner: string, room: string): Promise<MeterSheet> {
    return this.db.$transaction(
      async (tx) => {
        await unit(tx, owner, room);
        const contract = await active(tx, room);
        const rows = await tx.meter.findMany({
          where: { unitId: room },
          orderBy: { installedAt: "desc" },
          include: {
            meterEventAsOldMeter: { select: { type: true, reason: true } },
            meterReadingAsMeter: {
              where: { status: "APPROVED" },
              orderBy: [{ readingAt: "desc" }, { createdAt: "desc" }],
              include: { contract: { select: { code: true, unitId: true } } },
            },
          },
        });
        return {
          contract,
          meters: rows.map((m) => ({
            id: m.id,
            type: m.type,
            serialNumber: m.serialNumber,
            initialValue: m.initialValue.toFixed(),
            installedAt: m.installedAt.toISOString(),
            removedAt: m.removedAt?.toISOString() ?? null,
            updatedAt: m.updatedAt.toISOString(),
            event: m.meterEventAsOldMeter[0] ?? null,
            readings: m.meterReadingAsMeter.map((r) => ({
              kind: r.readingType,
              value: r.approvedValue!.toFixed(),
              at: r.readingAt.toISOString(),
              contractId: r.contract?.unitId === room ? r.contractId : null,
              code: r.contract?.unitId === room ? r.contract.code : null,
            })),
          })),
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  install(owner: string, room: string, input: z.infer<typeof installMeter>) {
    return this.db.$transaction(async (tx) => {
      await writable(tx, owner, room);
      const { type, serialNumber, initialValue } = input;
      const at = instant(input.at);
      if (
        await tx.meter.count({
          where: {
            unitId: room,
            type,
            OR: [{ status: "ACTIVE" }, { removedAt: { gt: at } }],
          },
        })
      )
        throw new ConflictException(
          "Phòng đã có đồng hồ loại này trong khoảng đã chọn.",
        );
      const m = await tx.meter.create({
        data: {
          unitId: room,
          type,
          installedAt: at,
          serialNumber,
          initialValue,
        },
      });
      const c = await active(tx, room);
      const linked =
        c &&
        c.types.includes(type) &&
        local(at) > c.moveIn &&
        (!c.moveOut || local(at) < c.moveOut)
          ? c.id
          : null;
      await approve(
        tx,
        owner,
        m.id,
        linked,
        at,
        linked ? "METER_INSTALLATION" : "INITIAL",
        initialValue,
      );
      await log(
        tx,
        owner,
        m.id,
        "METER_INSTALL",
        { room, type, initialValue },
        "Meter",
      );
      return { id: m.id };
    });
  }
  record(
    owner: string,
    room: string,
    id: string,
    input: z.infer<typeof switchMeter> | z.infer<typeof meterMark>,
  ) {
    return this.db.$transaction(async (tx) => {
      await writable(tx, owner, room);
      const m = await tx.meter.findFirst({ where: { id, unitId: room } });
      if (!m) throw new NotFoundException("Không tìm thấy đồng hồ.");
      if (m.status !== "ACTIVE")
        throw new ConflictException("Chu kỳ này đã đóng.");
      version(m.updatedAt, input.updatedAt);
      const at = instant(input.at),
        day = local(at);
      const last = await tx.meterReading.findFirst({
        where: { meterId: id, status: "APPROVED" },
        orderBy: [{ readingAt: "desc" }, { createdAt: "desc" }],
      });
      const value = "kind" in input ? input.value : input.finalValue;
      if (at < m.installedAt || (last && at < last.readingAt))
        throw new ConflictException(
          "Thời điểm ghi phải từ mốc gần nhất trở đi.",
        );
      if ((last?.approvedValue ?? m.initialValue).gt(value))
        throw new ConflictException(
          "Chỉ số không được giảm trong cùng chu kỳ.",
        );
      if (last && +at === +last.readingAt && !last.approvedValue?.equals(value))
        throw new ConflictException(
          "Hai chỉ số cùng thời điểm phải bằng nhau.",
        );
      if (
        await tx.meterReading.count({
          where: { meterId: id, status: "PENDING" },
        })
      )
        throw new ConflictException("Hãy xử lý chỉ số đang chờ duyệt trước.");
      const c = await active(tx, room);
      const belongs =
        c &&
        c.types.includes(m.type) &&
        day >= c.moveIn &&
        (!c.moveOut || day <= c.moveOut);
      const prior = belongs
        ? await tx.meterReading.findMany({
            where: {
              contractId: c.id,
              meter: { unitId: room, type: m.type },
              status: "APPROVED",
            },
            select: { readingType: true, readingAt: true },
          })
        : [];
      const closed = prior.some((r) => r.readingType === "MOVE_OUT");
      const started = prior.some(
        (r) =>
          r.readingType === "MOVE_IN" || r.readingType === "METER_INSTALLATION",
      );
      if ("kind" in input) {
        if (!belongs || c.id !== input.contractId)
          throw new ConflictException(
            "Cần hợp đồng đang ở có dịch vụ theo đồng hồ đúng loại.",
          );
        if (closed) throw new ConflictException("Đã chốt chỉ số trả phòng.");
        if (input.kind === "MOVE_IN") {
          if (started || day !== c.moveIn)
            throw new ConflictException(
              "Chỉ chốt một lần đúng ngày nhận phòng thực tế.",
            );
        } else if (!started)
          throw new ConflictException("Hãy ghi chỉ số nhận phòng trước.");
        if (
          input.kind === "RATE_CHANGE" &&
          prior.some(
            (r) =>
              r.readingType === "RATE_CHANGE" && local(r.readingAt) === day,
          )
        )
          throw new ConflictException("Đã chốt mốc đổi giá ngày này.");
        const reading = await approve(
          tx,
          owner,
          id,
          c.id,
          at,
          input.kind,
          value,
        );
        await tx.meter.update({
          where: { id },
          data: { updatedAt: nextTime(m.updatedAt) },
        });
        await log(
          tx,
          owner,
          id,
          "METER_" + input.kind,
          { room, readingId: reading.id, contractId: c.id },
          "Meter",
        );
        return { id, readingId: reading.id };
      }
      if (at <= m.installedAt)
        throw new ConflictException(
          "Ngày giờ thay hoặc đặt lại phải sau thời điểm lắp.",
        );
      if (belongs && !started && day > c.moveIn)
        throw new ConflictException(
          "Hãy ghi chỉ số nhận phòng trước khi đóng chu kỳ.",
        );
      const contractId = belongs && started && !closed ? c.id : null;
      const final = await approve(
        tx,
        owner,
        id,
        contractId,
        at,
        "METER_REMOVAL",
        value,
      );
      await tx.meter.update({
        where: { id },
        data: {
          status: "RETIRED",
          removedAt: at,
          updatedAt: nextTime(m.updatedAt),
        },
      });
      const fresh = await tx.meter.create({
        data: {
          unitId: room,
          type: m.type,
          serialNumber:
            input.event === "RESET" ? m.serialNumber : input.serialNumber,
          installedAt: at,
          initialValue: input.initialValue,
        },
      });
      const initial = await approve(
        tx,
        owner,
        fresh.id,
        contractId,
        at,
        "METER_INSTALLATION",
        input.initialValue,
      );
      const event = await tx.meterEvent.create({
        data: {
          oldMeterId: id,
          newMeterId: fresh.id,
          type: input.event,
          finalReadingId: final.id,
          initialReadingId: initial.id,
          occurredAt: at,
          reason: input.reason,
          recordedById: owner,
        },
      });
      await log(
        tx,
        owner,
        id,
        "METER_" + input.event,
        { room, eventId: event.id, newMeterId: fresh.id },
        "Meter",
      );
      return { id: fresh.id };
    });
  }
}
