import { createHash } from "node:crypto";
import { Prisma } from "@rent/database";
import type { UsageRow, UsageSegment, Utility } from "@rent/shared";
import { periodDate, vnDate } from "./reading-sheet";

export const shift = (period: string, delta: number) => {
  const d = periodDate(period);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 7);
};
export type Point = {
  id: string;
  meterId: string;
  readingAt: Date;
  readingType: string;
  status: string;
  approvedValue: Prisma.Decimal | null;
  billingPeriod: Date | null;
  meter: { serialNumber: string | null; type: string; unitId: string };
  meterEventAsFinalReading: {
    initialReadingId: string | null;
    oldMeterId: string;
    newMeterId: string | null;
  }[];
};
type Fee = {
  id: string;
  category: string;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  unitPrice: Prisma.Decimal;
};
type Billed = {
  startReadingId: string | null;
  endReadingId: string | null;
  startReading: { readingAt: Date; meterId: string } | null;
  endReading: { readingAt: Date; meterId: string } | null;
};
export type Input = {
  contractId: string;
  code: string;
  room: string;
  unitId: string;
  moveIn: Date;
  moveOut: Date | null;
  type: Utility;
  points: Point[];
  fees: Fee[];
  billed: Billed[];
};
const date = (v: Date) => v.toISOString().slice(0, 10);
const month = (r: Point) =>
  r.billingPeriod
    ? date(r.billingPeriod).slice(0, 7)
    : vnDate(r.readingAt).slice(0, 7);
const opening = (r: Point) =>
  ["MOVE_IN", "METER_INSTALLATION"].includes(r.readingType);
const closing = (r: Point) => ["PERIODIC", "MOVE_OUT"].includes(r.readingType);
const order = [
  "METER_REMOVAL",
  "METER_INSTALLATION",
  "MOVE_IN",
  "RATE_CHANGE",
  "PERIODIC",
  "MOVE_OUT",
];
const sum = (rows: UsageSegment[]) =>
  rows.reduce((n, r) => n.plus(r.quantity), new Prisma.Decimal(0));

function calculate(input: Input, period: string) {
  const problems = new Set<string>();
  const segments: UsageSegment[] = [];
  const fail = (text: string) => problems.add(text);
  const points = input.points
    .filter((p) => p.status === "APPROVED" && p.approvedValue !== null)
    .sort(
      (a, b) =>
        +a.readingAt - +b.readingAt ||
        order.indexOf(a.readingType) - order.indexOf(b.readingType),
    );
  const previous = points
    .filter(
      (p) => month(p) === shift(period, -1) && p.readingType === "PERIODIC",
    )
    .at(-1);
  // A handback on the first closes the preceding rental period.
  const handback = input.moveOut ? date(input.moveOut) : null;
  const endsAtBoundary = handback === shift(period, 1) + "-01";
  const current = points.filter(
    (p) =>
      month(p) === period ||
      (endsAtBoundary &&
        p.readingType === "MOVE_OUT" &&
        vnDate(p.readingAt) === handback),
  );
  const start = previous ?? current.find(opening);
  const end = current.filter(closing).at(-1);
  if (
    !start ||
    (!previous &&
      start.readingType === "METER_INSTALLATION" &&
      points.some((p) => p.readingAt < start.readingAt))
  )
    fail("Thiếu chỉ số đầu kỳ hoặc mốc bàn giao.");
  if (!end) fail("Thiếu chỉ số cuối kỳ đã duyệt.");
  if (input.points.some((p) => month(p) === period && p.status === "PENDING"))
    fail("Còn ảnh chờ duyệt.");
  if (
    input.moveOut &&
    (endsAtBoundary || date(input.moveOut).slice(0, 7) === period) &&
    (end?.readingType !== "MOVE_OUT" || vnDate(end.readingAt) !== handback)
  )
    fail("Thiếu chỉ số trả phòng.");
  if (start && end) {
    const duration = +end.readingAt - +start.readingAt;
    if (
      duration <= 0 ||
      vnDate(start.readingAt) < date(input.moveIn) ||
      (input.moveOut && vnDate(end.readingAt) > date(input.moveOut))
    )
      fail("Mốc ghi nằm ngoài thời gian thuê.");
    if (
      current.some(
        (p) => p.readingAt > end.readingAt && p.readingType !== "RATE_CHANGE",
      )
    )
      fail("Có thay đổi đồng hồ sau lần chốt cuối. Cần chốt lại chu kỳ mới.");
    const chain = points.slice(points.indexOf(start), points.indexOf(end) + 1);
    const changes = input.fees.filter(
      (f) =>
        date(f.effectiveFrom).slice(0, 7) === period &&
        date(f.effectiveFrom) > vnDate(start.readingAt) &&
        date(f.effectiveFrom) <= vnDate(end.readingAt) &&
        !date(f.effectiveFrom).endsWith("-01"),
    );
    for (const fee of changes) {
      if (
        !chain.some(
          (r) =>
            r.readingType === "RATE_CHANGE" &&
            vnDate(r.readingAt) === date(fee.effectiveFrom),
        )
      )
        fail("Thiếu mốc đổi giá ngày " + date(fee.effectiveFrom) + ".");
    }
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i - 1]!,
        b = chain[i]!;
      if (a.meter.unitId !== input.unitId || b.meter.unitId !== input.unitId) {
        fail("Đồng hồ không thuộc phòng.");
        continue;
      }
      if (a.meterId !== b.meterId) {
        const linked = a.meterEventAsFinalReading.some(
          (e) =>
            e.initialReadingId === b.id &&
            e.oldMeterId === a.meterId &&
            e.newMeterId === b.meterId,
        );
        if (
          !linked ||
          a.readingType !== "METER_REMOVAL" ||
          b.readingType !== "METER_INSTALLATION" ||
          +a.readingAt !== +b.readingAt
        )
          fail("Thiếu cặp chỉ số thay hoặc đặt lại đồng hồ.");
        continue;
      }
      const amount = b.approvedValue!.minus(a.approvedValue!);
      if (
        amount.isNegative() ||
        (+a.readingAt === +b.readingAt && !amount.isZero())
      ) {
        fail("Chỉ số giảm hoặc sai thứ tự thời gian.");
        continue;
      }
      if (+a.readingAt === +b.readingAt) continue;
      // A monthly tariff starts at the preceding period's closing reading.
      let on =
        vnDate(a.readingAt) < period + "-01"
          ? period + "-01"
          : vnDate(a.readingAt);
      // A replacement earlier on the day of a price change still uses the old rate.
      if (
        chain.some(
          (p) =>
            p.readingType === "RATE_CHANGE" &&
            vnDate(p.readingAt) === on &&
            p.readingAt > a.readingAt,
        ) &&
        changes.some((f) => date(f.effectiveFrom) === on)
      ) {
        on = date(new Date(+new Date(on) - 86400000));
      }
      const rates = input.fees.filter(
        (f) =>
          date(f.effectiveFrom) <= on &&
          (!f.effectiveTo || on < date(f.effectiveTo)),
      );
      const fee = rates[0];
      if (!fee || rates.length !== 1) {
        fail("Thiếu hoặc trùng đơn giá trong kỳ.");
        continue;
      }
      segments.push({
        meterId: a.meterId,
        serial: a.meter.serialNumber,
        startId: a.id,
        endId: b.id,
        from: a.readingAt.toISOString(),
        to: b.readingAt.toISOString(),
        start: a.approvedValue!.toFixed(),
        end: b.approvedValue!.toFixed(),
        quantity: amount.toFixed(),
        unitPrice: fee.unitPrice.toFixed(),
        feeId: fee.id,
      });
    }
  }
  if (!segments.length && !problems.size)
    fail("Không có đoạn tiêu thụ hợp lệ.");
  return {
    segments,
    problems: [...problems],
    duration: start && end ? +end.readingAt - +start.readingAt : 0,
    total: sum(segments),
  };
}
export function usageFor(input: Input, period: string): UsageRow {
  const { contractId, code, room, type } = input;
  const current = calculate(input, period);
  const { segments, problems, duration, total } = current;
  const history = [-3, -2, -1].map((n) => calculate(input, shift(period, n)));
  const comparable = history.every(
    (h) =>
      !h.problems.length &&
      h.duration > 0 &&
      Math.abs(h.duration - duration) <= h.duration * 0.2,
  );
  const prior = history.reduce(
    (n, h) => n.plus(h.total),
    new Prisma.Decimal(0),
  );
  const spike =
    !problems.length && comparable && total.times(3).gt(prior.times(2));
  const quantity = problems.length ? null : total.toFixed();
  if (
    segments.some((s) =>
      input.billed.some(
        (b) =>
          b.startReadingId === s.startId ||
          b.endReadingId === s.endId ||
          (b.startReading?.meterId === s.meterId &&
            b.endReading?.meterId === s.meterId &&
            +b.startReading.readingAt < Date.parse(s.to) &&
            +b.endReading.readingAt > Date.parse(s.from)),
      ),
    )
  )
    problems.push("Khoảng tiêu thụ đã có trên hóa đơn chưa hủy.");
  const revision = createHash("sha256")
    .update(
      JSON.stringify([
        contractId,
        type,
        period,
        segments,
        history.map((h) => h.segments),
      ]),
    )
    .digest("hex");
  return {
    contractId,
    code,
    room,
    type,
    period,
    quantity,
    segments: quantity === null ? [] : segments,
    average: comparable ? prior.div(3).toDecimalPlaces(3).toFixed() : null,
    problems,
    spike,
    revision,
    confirmed: false,
    status: problems.length ? "BLOCKED" : spike ? "REVIEW" : "READY",
  };
}
