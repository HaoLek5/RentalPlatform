"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  calendarEvents,
  localDay,
  ownerStatuses,
  viewingAddress,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { stamp } from "./viewing-actions";
import { CalendarDays, MapPin } from "lucide-react";

const btn =
  "rounded-lg border border-stone-300 px-3 py-2 text-sm font-semibold hover:bg-stone-50";
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const weekStart = () => {
  const date = new Date(localDay());
  return +date - ((date.getUTCDay() + 6) % 7) * 86400000;
};
export function ViewingCalendar() {
  const [open, toggle] = useState(false);
  const [start, set] = useState(weekStart);
  const from = day(start);
  const week = useQuery({
    queryKey: ["viewing-calendar", from],
    enabled: open,
    retry: false,
    gcTime: 0,
    refetchInterval: 30000,
    queryFn: async () =>
      calendarEvents.parse(
        await authenticated("/viewings/calendar?from=" + from),
      ),
  });
  return (
    <section className="min-w-0 rounded-2xl border border-stone-200 bg-white p-4">
      <button
        className="flex w-full items-center gap-2 font-semibold text-emerald-900"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <CalendarDays size={18} />
        Lịch tuần
        <span className="ml-auto text-sm">{open ? "Thu gọn" : "Mở lịch"}</span>
      </button>
      {open && (
        <div className="mt-4 grid min-w-0 gap-3 text-sm">
          <p className="font-semibold">
            {from.split("-").reverse().join("/")} –{" "}
            {day(start + 6 * 86400000)
              .split("-")
              .reverse()
              .join("/")}
          </p>
          <div className="flex flex-wrap gap-2">
            <button className={btn} onClick={() => set(start - 7 * 86400000)}>
              Tuần trước
            </button>
            <button className={btn} onClick={() => set(weekStart())}>
              Tuần này
            </button>
            <button className={btn} onClick={() => set(start + 7 * 86400000)}>
              Tuần sau
            </button>
          </div>
          <p className="text-stone-600">
            Cả hai vai trò · Giờ Việt Nam · Lịch chờ chưa giữ chỗ.
          </p>
          {week.error ? (
            <p role="alert">{errorText(week.error)}</p>
          ) : !week.data ? (
            <p>Đang tải…</p>
          ) : !week.data.length ? (
            <p>Tuần này chưa có lịch.</p>
          ) : (
            <ul className="min-w-0 divide-y divide-stone-200">
              {week.data.map((e) => (
                <li key={e.id} className="grid gap-1 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <time className="font-semibold" dateTime={e.startAt}>
                      {stamp(e.startAt)}
                    </time>
                    <span className="rounded-md bg-emerald-50 px-2 py-1 text-emerald-900">
                      {e.role === "LANDLORD" ? "Đón khách" : "Đi xem"}
                    </span>
                    <span>{ownerStatuses[e.status]}</span>
                  </div>
                  <p className="break-words">{e.title}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
export function Address({ id }: { id: string }) {
  const [open, toggle] = useState(false);
  return (
    <div>
      <button
        aria-expanded={open}
        className={btn + " flex items-center gap-2"}
        onClick={() => toggle(!open)}
      >
        <MapPin size={16} />
        {open ? "Ẩn địa chỉ" : "Xem địa chỉ"}
      </button>
      {open && <PrivateAddress id={id} />}
    </div>
  );
}
function PrivateAddress({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ["viewing-address", id],
    retry: false,
    gcTime: 0,
    refetchInterval: 30000,
    queryFn: async () =>
      viewingAddress.parse(await authenticated("/viewings/" + id + "/address")),
  });
  return (
    <p className="mt-2 break-words" role="status">
      {q.error ? errorText(q.error) : (q.data?.address ?? "Đang tải…")}
    </p>
  );
}
