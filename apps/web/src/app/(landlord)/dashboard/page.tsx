"use client";
import { useState } from "react";
import Link from "next/link";
import { RefreshCw, ChartColumn, House, Wallet } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { ownerDashboard, type OwnerDashboard } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { OwnerPage } from "../properties/owner-page";
import { secondary, vnd } from "../properties/labels";

const card = "min-w-0 rounded-2xl border bg-white p-5 shadow-sm";
const date = (d: string) => d.split("-").reverse().join("/");
const link = "text-sm font-semibold text-emerald-800 hover:underline";
export default function Page() {
  return <OwnerPage>{(id) => <Dashboard key={id} owner={id} />}</OwnerPage>;
}
function Dashboard({ owner }: { owner: string }) {
  const [propertyId, select] = useState("");
  const q = useQuery({
    queryKey: ["owner-dashboard", owner, propertyId],
    retry: false,
    gcTime: 0,
    refetchInterval: 60000,
    queryFn: async ({ signal }) =>
      ownerDashboard.parse(
        await authenticated("/owner/dashboard", {
          signal,
          params: propertyId ? { propertyId } : undefined,
        }),
      ),
  });

  const pending = useQuery({
    queryKey: ["owner-pending", owner],
    gcTime: 0,
    refetchInterval: 60000,
    queryFn: async () =>
      (await authenticated("/owner/pending")) as {
        id: string;
        label: string;
        href: string;
      }[],
  });
  return (
    <div className="space-y-5">
      {pending.error ? (
        <p role="alert">{errorText(pending.error)}</p>
      ) : pending.data?.length ? (
        <details open className="rounded-xl border bg-white p-4">
          <summary className="cursor-pointer font-semibold">
            Cần xử lý · Tất cả khu ({pending.data.length})
          </summary>
          <div className="grid max-h-64 overflow-auto">
            {pending.data.map((x) => (
              <Link
                key={x.id}
                href={x.href}
                className="border-b py-3 text-emerald-900 underline"
              >
                {x.label}
              </Link>
            ))}
          </div>
        </details>
      ) : null}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Tổng quan vận hành
          </h1>
          {q.data && (
            <p className="mt-1 text-sm text-stone-600">
              Ngày {date(q.data.asOf)} · Giờ Việt Nam
            </p>
          )}
        </div>
        <div className="flex max-w-full flex-wrap items-end gap-2">
          {q.data && (
            <label className="grid min-w-0 gap-1 text-sm font-medium">
              Khu trọ
              <select
                className="h-10 w-56 max-w-full rounded-lg border bg-white px-3"
                value={propertyId}
                onChange={(e) => select(e.target.value)}
              >
                <option value="">Tất cả khu trọ</option>
                {q.data.properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            className={secondary}
            disabled={q.isFetching}
            onClick={() => q.refetch()}
          >
            <RefreshCw size={16} aria-hidden />
            Làm mới
          </button>
        </div>
      </header>
      {q.error ? (
        <p role="alert">
          {errorText(q.error)}{" "}
          {propertyId && (
            <button className={link} onClick={() => select("")}>
              Xem tất cả khu trọ
            </button>
          )}
        </p>
      ) : q.isPending ? (
        <p role="status">Đang tổng hợp…</p>
      ) : !q.data.properties.length ? (
        <div className={card}>
          Bạn chưa có khu trọ.{" "}
          <Link className={link} href="/properties">
            Thêm khu trọ đầu tiên
          </Link>
        </div>
      ) : (
        <Summary data={q.data} />
      )}
    </div>
  );
}
function Summary({ data }: { data: OwnerDashboard }) {
  const { rooms, months, debt, leases, repairs, asOf } = data;
  const total = rooms.occupied + rooms.available + rooms.unavailable;
  const peak = months.reduce(
    (max, m) => (BigInt(m.revenue) > max ? BigInt(m.revenue) : max),
    1n,
  );
  const current = months[5]!;
  return (
    <>
      <div className="grid gap-4 md:grid-cols-3">
        {[
          {
            icon: ChartColumn,
            title: "Doanh thu kỳ " + date(current.period),
            value: vnd(current.revenue),
            note: "Hóa đơn đã phát hành sau điều chỉnh, gồm cả phần chưa thu.",
            href: "/billing",
          },
          {
            icon: Wallet,
            title: "Còn phải thu · Tất cả kỳ",
            value: vnd(debt.remaining),
            note:
              "Quá hạn " +
              vnd(debt.overdue) +
              " · Chờ xác nhận " +
              vnd(debt.pending),
            href: "/debts",
          },
          {
            icon: House,
            title: "Tỷ lệ phòng đang ở",
            value: total
              ? Math.round((100 * rooms.occupied) / total) + "%"
              : "—",
            note:
              rooms.occupied +
              "/" +
              total +
              " phòng đang ở · " +
              rooms.available +
              " trống, sẵn sàng · " +
              rooms.unavailable +
              " tạm ngưng",
            href: "/properties",
          },
        ].map(({ title, value, note, href, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={card + " hover:border-emerald-600"}
          >
            <h2 className="flex items-center gap-2 text-sm font-medium text-emerald-800">
              <Icon size={18} aria-hidden />
              {title}
            </h2>
            <p className="my-2 break-words text-2xl font-bold tabular-nums">
              {value}
            </p>
            <p className="text-sm text-stone-600">{note}</p>
          </Link>
        ))}
      </div>
      <section className={card}>
        <h2 className="mb-4 font-semibold">
          Doanh thu theo kỳ hóa đơn · 6 tháng
        </h2>
        <ul className="space-y-3 text-sm tabular-nums">
          {months.map((m) => (
            <li
              key={m.period}
              className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 sm:grid-cols-[auto_1fr_14rem]"
            >
              <span>{date(m.period)}</span>
              <div className="col-span-3 row-start-2 mt-1 h-2 rounded-full bg-stone-100 sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:mt-0 sm:h-3">
                <div
                  className={
                    "h-full rounded-full " +
                    (m === current ? "bg-emerald-700" : "bg-emerald-400")
                  }
                  style={{
                    width:
                      Number((BigInt(m.revenue) * 1000n) / peak) / 10 + "%",
                  }}
                />
              </div>
              <span className="col-start-3 text-right font-medium break-all">
                {vnd(m.revenue)}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        {[
          {
            title: "Hợp đồng đến hạn",
            href: "/contracts",
            note:
              leases.due +
              " trong 30 ngày tới · " +
              leases.overdue +
              " quá hạn",
            items: leases.items.map((l) => ({
              ...l,
              label: l.code,
              alert: l.date < asOf,
              detail: (l.confirmed ? "Trả phòng " : "Hết hạn ") + date(l.date),
            })),
          },
          {
            title: "Bảo trì cần xử lý",
            href: "/maintenance",
            note: repairs.active + " yêu cầu · " + repairs.urgent + " khẩn cấp",
            items: repairs.items.map((r) => ({
              ...r,
              label: r.title,
              alert: r.urgent,
              detail: r.urgent ? "Khẩn cấp" : "Đang mở",
            })),
          },
        ].map(({ title, href, note, items }) => (
          <section key={href} className={card}>
            <h2 className="font-semibold">{title}</h2>
            <p className="mb-3 text-sm text-stone-600">{note}</p>
            {items.length ? (
              <ul className="divide-y border-t text-sm">
                {items.map((i) => (
                  <li
                    key={"id" in i ? i.id : i.code}
                    className="flex flex-wrap justify-between gap-2 py-3"
                  >
                    <div className="min-w-0 break-words">
                      <p className="font-medium">{i.label}</p>
                      {i.property} · {i.unit}
                    </div>
                    <span
                      className={
                        i.alert ? "font-medium text-red-700" : "text-stone-600"
                      }
                    >
                      {i.detail}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-4 text-sm">Không có mục cần xử lý.</p>
            )}
            <Link href={href} className={link}>
              Xem tất cả {href === "/contracts" ? "hợp đồng" : "yêu cầu"} →
            </Link>
          </section>
        ))}
      </div>
    </>
  );
}
