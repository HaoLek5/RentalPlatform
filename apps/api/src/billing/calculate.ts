import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@rent/database";
import type {
  BillLine,
  BillPreview,
  PreviewInput,
  UsageRow,
} from "@rent/shared";
import { shift } from "../meters/usage-calculation";
import type { Rental } from "./billing.service";

// Keep intermediates independent of the global Prisma Decimal configuration.
const D = Prisma.Decimal.clone({
  precision: 60,
  rounding: Prisma.Decimal.ROUND_HALF_UP,
});
const dayMs = 86400000;
type Span = { start: number; end: number };
type Timing = "PREPAID" | "POSTPAID";
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const days = (s: Span) => (s.end - s.start) / dayMs;
export const windowFor = (month: string) => ({
  start: Date.parse(month + "-01"),
  end: Date.parse(shift(month, 1) + "-01"),
});
export function overlap(a: Span, b: Span) {
  const start = Math.max(a.start, b.start),
    end = Math.min(a.end, b.end);
  return start < end ? { start, end } : null;
}
const effective = (v: { effectiveFrom: Date; effectiveTo: Date | null }) => ({
  start: +v.effectiveFrom,
  end: v.effectiveTo?.getTime() ?? Infinity,
});
const dates = (s: Span) => ({
  periodStart: iso(s.start),
  periodEnd: iso(s.end),
});
const zero = () => new D(0);
const asBound = (d: Date | null) => d?.getTime() ?? Infinity;

export function compute(
  c: Rental,
  input: PreviewInput,
  usage: Map<string, UsageRow[]>,
  repairs: NonNullable<BillPreview["repairs"]> = [],
): BillPreview {
  const { period } = input;
  const current = windowFor(period);
  const dueDate = iso(
    current.start + (Math.min(c.paymentDueDay, days(current)) - 1) * dayMs,
  );
  const problems = new Set<string>(),
    lines: BillLine[] = [],
    manualFees: BillPreview["manualFees"] = [];
  const fail = (s: string) => problems.add(s);
  const previous = shift(period, -1);
  const monthFor = (timing: Timing) =>
    timing === "PREPAID" ? period : previous;
  const tenancy = {
    start: +c.actualMoveInDate!,
    end: Math.min(
      asBound(c.actualMoveOutDate ?? c.confirmedMoveOutDate),
      asBound(c.endDate),
    ),
  };
  const stay = (timing: Timing) =>
    overlap(tenancy, windowFor(monthFor(timing)));
  if (c.status !== "ACTIVE" && !c.actualMoveOutDate)
    fail("Hợp đồng đã kết thúc nhưng thiếu ngày trả phòng thực tế.");
  if (c.actualMoveOutDate && c.endDate && c.actualMoveOutDate > c.endDate)
    fail("Cần đối chiếu thời gian ở quá hạn.");
  if (
    c.invoiceAsContract.some(
      (i) => i.type === "PERIODIC" && +i.billingPeriod === current.start,
    )
  )
    fail("Đã có hóa đơn định kỳ chưa hủy cho tháng này.");
  const existing = c.invoiceAsContract.flatMap((i) => i.invoiceItemAsInvoice);
  function add(
    line: Omit<BillLine, "amount" | "quantity">,
    units: Prisma.Decimal,
    divisor = 1,
  ) {
    const price = new D(line.unitPrice);
    const quantity = units.div(divisor);
    const money = price.times(units).div(divisor).toDecimalPlaces(0);
    if (
      price.gte("1e14") ||
      quantity.toDecimalPlaces(4).gte("1e10") ||
      money.gte("1e18")
    )
      fail("Vượt giới hạn lưu hóa đơn ở dòng " + line.name + ".");
    if (
      !line.startReadingId &&
      existing.some((old) => {
        const same =
          (line.rentPeriodId && old.rentPeriodId === line.rentPeriodId) ||
          (line.contractServiceId &&
            old.contractServiceId === line.contractServiceId);
        return (
          same &&
          (!old.periodStart ||
            !old.periodEnd ||
            (+old.periodStart < Date.parse(line.periodEnd) &&
              +old.periodEnd > Date.parse(line.periodStart)))
        );
      })
    )
      fail(line.name + " · Khoảng thu đã nằm trên hóa đơn chưa hủy.");
    lines.push({
      ...line,
      quantity: quantity.toDecimalPlaces(4).toFixed(),
      amount: (line.type === "DISCOUNT" ? money.negated() : money).toFixed(),
    });
  }

  const rental = stay(c.rentTiming);
  if (rental) {
    let cursor = rental.start;
    for (const rate of c.contractRentPeriodAsContract) {
      const span = overlap(rental, effective(rate));
      if (!span) continue;
      if (cursor !== span.start || !rate.confirmedAt)
        fail("Kỳ giá thuê thiếu, trùng hoặc chưa xác nhận.");
      cursor = span.end;
      const divisor =
        c.rentProration === "FULL_PERIOD"
          ? days(rental)
          : days(windowFor(monthFor(c.rentTiming)));
      add(
        {
          type: "RENT",
          name: "Tiền phòng",
          ...dates(span),
          rentPeriodId: rate.id,
          unitPrice: rate.monthlyRent.toFixed(),
          unitLabel: "tháng",
          calculationSnapshot: {
            basis: c.rentProration,
            timing: c.rentTiming,
            days: days(span),
            divisor,
          },
        },
        new D(days(span)),
        divisor,
      );
    }
    if (cursor !== rental.end) fail("Giá thuê chưa phủ kín thời gian ở.");
  }
  const manual = new Map(input.manual.map((r) => [r.feeId, r.amount]));
  const groups = new Map<
    string,
    { fee: Rental["contractServiceAsContract"][number]; span: Span }[]
  >();
  const usedSegments = new Set<string>();
  const includedMeters = new Set<string>();
  for (const fee of c.contractServiceAsContract) {
    const range = stay(fee.billingTiming);
    if (!range) continue;
    const span = overlap(range, effective(fee));
    if (!span) continue;
    const month = monthFor(fee.billingTiming);
    const base = {
      name: fee.name,
      contractServiceId: fee.id,
      ...dates(span),
      unitLabel: fee.unitLabel,
      unitPrice: fee.unitPrice.toFixed(),
    };
    const snapshot = { timing: fee.billingTiming, basis: fee.billingMethod };
    if (fee.billingMethod === "METERED") {
      includedMeters.add(month + fee.category);
      const report = usage.get(month)?.find((r) => r.type === fee.category);
      if (!report || report.status !== "READY") {
        const message =
          report?.status === "REVIEW"
            ? "Cần xác nhận mức tiêu thụ tăng đột biến."
            : report?.problems.join(" ") || "Chưa có dữ liệu tiêu thụ hợp lệ.";
        fail(fee.name + " · " + month + " · " + message);
        continue;
      }
      for (const s of report.segments.filter((s) => s.feeId === fee.id)) {
        const key = s.startId + "-" + s.endId;
        if (usedSegments.has(key)) {
          fail("Trùng đoạn tiêu thụ " + fee.name + ".");
          continue;
        }
        usedSegments.add(key);
        add(
          {
            ...base,
            type: report.type,
            unitPrice: s.unitPrice,
            startReadingId: s.startId,
            endReadingId: s.endId,
            calculationSnapshot: {
              ...snapshot,
              from: s.from,
              to: s.to,
              initial: s.start,
              final: s.end,
              usageRevision: report.revision,
            },
          },
          new D(s.quantity),
        );
      }
      continue;
    }
    if (fee.billingMethod === "MANUAL") {
      manualFees.push({ feeId: fee.id, name: fee.name, period: month });
      const value = manual.get(fee.id);
      if (value === undefined) {
        fail("Cần nhập số tiền cho " + fee.name + " · " + month + ".");
        continue;
      }
      manual.delete(fee.id);
      add(
        {
          ...base,
          type: "SERVICE",
          unitPrice: value,
          unitLabel: "kỳ",
          calculationSnapshot: snapshot,
        },
        new D(1),
      );
      continue;
    }
    if (fee.billingMethod === "INCLUDED") {
      add(
        {
          ...base,
          type: "SERVICE",
          unitPrice: "0",
          calculationSnapshot: snapshot,
        },
        new D(1),
      );
      continue;
    }
    const key = (fee.serviceId ?? fee.id) + ":" + month;
    const group = groups.get(key) ?? [];
    group.push({ fee, span });
    groups.set(key, group);
  }
  if (manual.size)
    throw new BadRequestException(
      "Khoản nhập tay không thuộc kỳ hoặc hợp đồng này.",
    );
  for (const [month, rows] of usage) {
    for (const row of rows) {
      if (
        includedMeters.has(month + row.type) &&
        row.status === "READY" &&
        row.segments.some((s) => !usedSegments.has(s.startId + "-" + s.endId))
      )
        fail(
          "Cần kiểm tra lại các phiên bản giá điện nước tháng " + month + ".",
        );
    }
  }
  // FULL_PERIOD counts a person only once even if their role changes.
  for (const group of groups.values()) {
    const totalDays = group.reduce((n, r) => n + days(r.span), 0);
    const people = new Map<string, number[]>();
    if (group.some((r) => r.fee.billingMethod === "PER_PERSON")) {
      for (const m of c.contractMemberAsContract) {
        const resident = people.get(m.residentId) ?? group.map(() => 0);
        group.forEach(({ span }, index) => {
          const part = overlap(span, {
            start: +m.moveInDate,
            end: asBound(m.moveOutDate),
          });
          if (part) resident[index] = resident[index]! + days(part);
        });
        people.set(m.residentId, resident);
      }
    }
    group.forEach(({ fee, span }, index) => {
      const full = fee.prorationPolicy === "FULL_PERIOD";
      const monthDays = days(windowFor(monthFor(fee.billingTiming)));
      let divisor = full ? totalDays : monthDays;
      let units = new D(days(span));
      let personDays: number | undefined;
      const factors: string[] = [];
      if (fee.billingMethod === "PER_PERSON") {
        personDays = 0;
        units = zero();
        // LCM(1..31) keeps all person-day shares exact until line rounding.
        const scale = 72201776446800;
        for (const dates of people.values()) {
          const occupied = dates[index]!;
          if (!occupied) continue;
          personDays += occupied;
          if (full) {
            const all = dates.reduce((a, b) => a + b, 0);
            factors.push(occupied + "/" + all);
            units = units.plus(new D(occupied).times(scale).div(all));
          } else units = units.plus(occupied);
        }
        if (!personDays) fail("Thiếu lịch cư trú cho " + fee.name + ".");
        if (full) divisor = scale;
      } else if (fee.billingMethod === "PER_QUANTITY") {
        if (!fee.quantity?.isPositive())
          fail("Thiếu số lượng cho " + fee.name + ".");
        units = units.times(fee.quantity?.toFixed() ?? "0");
      }
      add(
        {
          type: "SERVICE",
          name: fee.name,
          contractServiceId: fee.id,
          ...dates(span),
          unitLabel: fee.unitLabel,
          unitPrice: fee.unitPrice.toFixed(),
          calculationSnapshot: {
            timing: fee.billingTiming,
            basis: fee.billingMethod + "_" + fee.prorationPolicy,
            days: days(span),
            divisor: factors.length ? undefined : divisor,
            personDays,
            factors,
          },
        },
        units,
        divisor,
      );
    });
  }
  for (const r of repairs)
    add(
      {
        type: "MAINTENANCE",
        name: r.name,
        maintenanceRequestId: r.id,
        unitPrice: r.amount,
        unitLabel: "lần",
        ...dates(current),
        calculationSnapshot: { basis: "MAINTENANCE" },
      },
      new D(1),
    );
  if (!lines.length && !manualFees.length && !problems.size)
    fail("Không có khoản thu thuộc kỳ này.");
  for (const extra of input.extras) {
    add(
      {
        type: extra.type,
        name: extra.name,
        unitPrice: extra.amount,
        unitLabel: "lần",
        ...dates(current),
        calculationSnapshot: { basis: extra.type },
      },
      new D(1),
    );
  }
  let subtotal = zero(),
    discount = zero();
  for (const line of lines) {
    if (line.type === "DISCOUNT") discount = discount.minus(line.amount);
    else subtotal = subtotal.plus(line.amount);
  }
  if (discount.gt(subtotal)) fail("Tổng giảm giá vượt số tiền trước giảm.");
  if (subtotal.gte("1e18") || discount.gte("1e18"))
    fail("Tổng tiền vượt giới hạn lưu hóa đơn.");
  return {
    contract: { id: c.id, code: c.code, room: c.unit.code },
    period,
    dueDate,
    lines,
    manualFees,
    problems: [...problems],
    subtotal: subtotal.toFixed(),
    discountTotal: discount.toFixed(),
    totalAmount: problems.size ? null : subtotal.minus(discount).toFixed(),
  };
}
