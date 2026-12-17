"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { debtReport, debtTotals, type DebtRow } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { OwnerPage } from "../properties/owner-page";
import { field, secondary, vnd } from "../properties/labels";

const labels = {
  PAID: "Đã tất toán",
  OPEN: "Chưa quá hạn",
  OVERDUE: "Quá hạn",
};
const date = (v: string) => v.split("-").reverse().join("/");
export default function Debts() {
  return (
    <OwnerPage>{(owner) => <Report key={owner} owner={owner} />}</OwnerPage>
  );
}
function Report({ owner }: { owner: string }) {
  const [property, setProperty] = useState(""),
    [room, setRoom] = useState(""),
    [lease, setLease] = useState(""),
    [status, setStatus] = useState(""),
    [pending, setPending] = useState(false);
  const q = useQuery({
    queryKey: ["debts", owner],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) =>
      debtReport.parse(await authenticated("/debts", { signal })),
  });
  if (q.error)
    return (
      <p role="alert">
        {errorText(q.error)}{" "}
        <button onClick={() => q.refetch()}>Thử lại</button>
      </p>
    );
  if (!q.data) return <p>Đang tổng hợp công nợ…</p>;
  const all = q.data.rows;
  const units = all.filter((r) => !property || r.propertyId === property);
  const contracts = units.filter((r) => !room || r.unitId === room);
  const rows = contracts.filter(
    (r) =>
      (!lease || lease === r.contractId) &&
      (!status || r.status === status) &&
      (!pending || r.pending !== "0"),
  );
  const totals = debtTotals(rows);
  const cards = [
    ["Tổng hóa đơn", totals.total],
    ["Đã thanh toán", totals.paid],
    ["Còn thu", totals.remaining],
    ["Quá hạn", totals.overdue],
    ["Chờ xác nhận", totals.pending],
  ] as const;
  function filter(
    title: string,
    value: string,
    change: (v: string) => void,
    options: Map<string, string>,
  ) {
    return (
      <label className="min-w-0">
        {title}
        <select
          className={field}
          value={value}
          onChange={(e) => change(e.target.value)}
        >
          <option value="">Tất cả</option>
          {Array.from(options, ([id, text]) => (
            <option key={id} value={id}>
              {text}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <section className="grid min-w-0 gap-5 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Công nợ</h1>
          <p className="mt-1">
            Hóa đơn định kỳ đã phát hành · {date(q.data.asOf)} theo giờ Việt Nam
          </p>
        </div>
        <button
          className={secondary}
          disabled={q.isFetching}
          onClick={() => q.refetch()}
        >
          Cập nhật
        </button>
      </header>
      <div className="grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        {filter(
          "Khu trọ",
          property,
          (v) => {
            setProperty(v);
            setRoom("");
            setLease("");
          },
          new Map(all.map((r) => [r.propertyId, r.propertyName])),
        )}
        {filter(
          "Phòng",
          room,
          (v) => {
            setRoom(v);
            setLease("");
          },
          new Map(
            units.map((r) => [r.unitId, r.propertyName + " · " + r.room]),
          ),
        )}
        {filter(
          "Hợp đồng",
          lease,
          setLease,
          new Map(contracts.map((r) => [r.contractId, r.contractCode])),
        )}
        {filter(
          "Trạng thái",
          status,
          setStatus,
          new Map(Object.entries(labels)),
        )}
        <label className="flex gap-2 sm:col-span-2">
          <input
            type="checkbox"
            checked={pending}
            onChange={(e) => setPending(e.target.checked)}
          />
          Chỉ hiện khoản chờ xác nhận
        </label>
        <button
          className="justify-self-start underline"
          onClick={() => {
            setProperty("");
            setRoom("");
            setLease("");
            setStatus("");
            setPending(false);
          }}
        >
          Xóa bộ lọc
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {cards.map(([label, amount]) => (
          <div
            key={label}
            className={
              "rounded-2xl border p-4 " +
              (label === "Còn thu"
                ? "bg-emerald-900 text-white"
                : label === "Quá hạn"
                  ? "bg-amber-50 text-amber-900"
                  : "bg-white")
            }
          >
            <p>{label}</p>
            <strong className="mt-1 block break-words text-lg tabular-nums">
              {vnd(amount)}
            </strong>
          </div>
        ))}
      </div>
      <p>
        {rows.length} hóa đơn theo bộ lọc. Khoản quá hạn và khoản chờ xác nhận
        có thể trùng nhau và đều nằm trong số còn thu.
      </p>
      {rows.length === 0 ? (
        <p className="rounded-xl border bg-white p-6">
          Không có hóa đơn phù hợp.
        </p>
      ) : (
        rows.map((r) => <Entry key={r.id} row={r} />)
      )}
    </section>
  );
}
function Entry({ row: r }: { row: DebtRow }) {
  return (
    <details className="min-w-0 rounded-2xl border bg-white p-4">
      <summary className="cursor-pointer break-words">
        <strong>
          {r.propertyName} · Phòng {r.room} · {r.period}
        </strong>{" "}
        · {r.contractCode} · {r.payer}
        <p className="mt-2">
          {r.code} · Hạn {date(r.dueDate)} ·{" "}
          <strong className={r.status === "OVERDUE" ? "text-red-800" : ""}>
            {labels[r.status]}
          </strong>{" "}
          · Còn thu {vnd(r.payments.remaining)}
        </p>
        {r.pending !== "0" && (
          <p className="text-amber-800">Chờ xác nhận {vnd(r.pending)}</p>
        )}
      </summary>
      <p className="mt-3 border-t pt-3">
        Tổng {vnd(r.totalAmount)} · Đã thanh toán {vnd(r.payments.paid)}
        {r.payments.credit && r.payments.credit !== "0" && (
          <span className="block">
            Đã giảm {vnd(r.payments.credit)} · Đã hoàn{" "}
            {vnd(r.payments.refunded ?? "0")}
          </span>
        )}
      </p>
      {!r.payments.receipts.length && <p>Chưa có phiếu thu.</p>}
      {r.payments.receipts.map((p) => (
        <p key={p.code} className="mt-2 break-all">
          {new Date(p.paidAt).toLocaleString("vi-VN", {
            timeZone: "Asia/Ho_Chi_Minh",
          })}{" "}
          · {p.code} ·{" "}
          {p.method === "CASH"
            ? "Tiền mặt"
            : p.method === "BANK_TRANSFER"
              ? "Chuyển khoản"
              : "Cọc"}{" "}
          · {p.reference} · {vnd(p.amount)}
        </p>
      ))}
    </details>
  );
}
