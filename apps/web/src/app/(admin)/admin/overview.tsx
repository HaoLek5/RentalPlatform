"use client";
import { useQuery } from "@tanstack/react-query";
import {
  UsersRound,
  Newspaper,
  Flag,
  ArrowUpRight,
  History,
} from "lucide-react";
import { adminDashboard } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { actions } from "./users";
const time = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    dateStyle: "short",
    timeStyle: "short",
  });
const number = (n: number) => n.toLocaleString("vi-VN");
export function Overview({ open }: { open: (section: string) => void }) {
  const q = useQuery({
    queryKey: ["admin-dashboard"],
    gcTime: 0,
    retry: false,
    refetchInterval: 60000,
    queryFn: async ({ signal }) =>
      adminDashboard.parse(await authenticated("/admin/dashboard", { signal })),
  });
  if (q.error)
    return (
      <p className="p-6" role="alert">
        {errorText(q.error)}{" "}
        <button className="underline" onClick={() => q.refetch()}>
          Thử lại
        </button>
      </p>
    );
  if (q.isPending)
    return (
      <p role="status" className="p-6">
        Đang tổng hợp…
      </p>
    );
  const { users, properties, units, contracts, logs, asOf } = q.data;
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Tổng quan hệ thống</h2>
          <p className="text-xs text-stone-600">
            Cập nhật {time(asOf)} · Giờ Việt Nam
          </p>
        </div>
        <button
          className="rounded-lg border px-3 py-2 font-medium hover:bg-stone-50"
          disabled={q.isFetching}
          onClick={() => q.refetch()}
        >
          Làm mới
        </button>
      </header>
      <div className="grid gap-3 md:grid-cols-3">
        {[
          {
            icon: UsersRound,
            title: "Tài khoản",
            value: users.total,
            note:
              number(users.active) +
              " hoạt động · " +
              number(users.suspended) +
              " bị khóa · " +
              number(users.deactivated) +
              " ngừng hoạt động",
            section: "Người dùng",
          },
          {
            icon: Newspaper,
            title: "Khu trọ",
            value: properties,
            note: number(units) + " phòng đang quản lý",
            section: "properties",
          },
          {
            icon: Flag,
            title: "Hợp đồng đang hiệu lực",
            value: contracts,
            note: "Toàn hệ thống",
            section: "contracts",
          },
        ].map(({ icon: Icon, title, value, note, section }) => (
          <button
            key={section}
            disabled={section !== "Người dùng"}
            onClick={() => open(section)}
            className="flex min-w-0 flex-col gap-2 rounded-xl border p-4 text-left hover:border-emerald-700"
          >
            <span className="flex w-full items-center gap-2 font-medium">
              <Icon
                size={18}
                className="shrink-0 text-emerald-700"
                aria-hidden
              />
              {title}
              {section === "Người dùng" && (
                <ArrowUpRight size={16} aria-hidden />
              )}
            </span>
            <strong className="text-3xl tabular-nums">{number(value)}</strong>
            <span className="text-xs text-stone-600">{note}</span>
          </button>
        ))}
      </div>

      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-bold">
            <History size={18} aria-hidden />
            Hoạt động quản trị gần đây
          </h3>
          <button
            className="font-semibold text-emerald-800 hover:underline"
            onClick={() => open("Nhật ký")}
          >
            Xem nhật ký ({number(logs.total)})
          </button>
        </div>
        {logs.recent.length ? (
          <ul className="divide-y border-t">
            {logs.recent.map((r) => (
              <li
                className="flex flex-wrap justify-between gap-2 py-3"
                key={r.id}
              >
                {actions[r.action] ?? r.action}
                <time className="text-stone-600" dateTime={r.createdAt}>
                  {time(r.createdAt)}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <p>Chưa có hoạt động quản trị.</p>
        )}
      </div>
    </div>
  );
}
