import { type BillLine } from "@rent/shared";
import { timing, vnd } from "../properties/labels";
const date = (day: string) => day.split("-").reverse().join("/");
const decimal = (v: string) => v.replace(".", ",");
export function Detail({ line: l }: { line: BillLine }) {
  const s = l.calculationSnapshot;
  const quantity =
    s.personDays && s.basis.endsWith("ACTUAL_DAYS")
      ? s.personDays + " ngày-người / " + s.divisor + " ngày"
      : decimal(l.quantity) + " " + l.unitLabel;
  return (
    <article className="grid min-w-0 gap-1 border-t px-5 py-4 text-sm">
      <div className="flex flex-wrap justify-between gap-2 font-semibold">
        <span className="break-all">{l.name}</span>
        <span className={l.type === "DISCOUNT" ? "text-emerald-800" : ""}>
          {vnd(l.amount)}
        </span>
      </div>
      <p className="text-xs text-stone-600">
        {s.timing && timing[s.timing] + " · "}
        {date(l.periodStart)} đến trước {date(l.periodEnd)}
      </p>
      {s.basis === "INCLUDED" ? (
        <p>Đã bao gồm</p>
      ) : (
        s.timing && (
          <p>
            {quantity} × {decimal(l.unitPrice)} ₫
          </p>
        )
      )}
      {s.days && (
        <p className="text-xs text-stone-600">
          {s.basis.endsWith("FULL_PERIOD") ? "Trọn kỳ" : "Theo ngày thực tế"} ·{" "}
          {s.days} ngày áp dụng
          {s.divisor && s.divisor > 1 ? " / " + s.divisor + " ngày" : ""}
        </p>
      )}
      {s.initial && s.final && (
        <p>
          Chỉ số {decimal(s.initial)} → {decimal(s.final)}
        </p>
      )}
    </article>
  );
}
