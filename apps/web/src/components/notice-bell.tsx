"use client";
import Link from "next/link";
import { Bell } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { noticeCounter } from "@rent/shared";
import { authenticated } from "@/lib/session";

export function NoticeBell() {
  const q = useQuery({
    queryKey: ["notice-count"],
    queryFn: async () =>
      noticeCounter.parse(await authenticated("/notifications/count")),
    gcTime: 0,
    retry: false,
    refetchInterval: 30000,
  });
  const count = q.error ? undefined : q.data?.unread;
  return (
    <Link
      href="/notifications"
      aria-label={
        "Trung tâm thông báo" +
        (count === undefined ? "" : ", " + count + " chưa đọc")
      }
      title="Trung tâm thông báo"
      className="relative inline-flex size-10 shrink-0 items-center justify-center justify-self-start rounded-full border border-emerald-900/15 bg-white text-emerald-900 hover:bg-emerald-50"
    >
      <Bell size={19} />
      {!!count && (
        <span className="absolute -right-1 -top-1 rounded-full bg-orange-700 px-1.5 text-xs font-bold text-white">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
