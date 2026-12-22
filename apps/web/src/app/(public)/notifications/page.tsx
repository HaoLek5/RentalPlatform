"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  Check,
  CheckCheck,
  RefreshCw,
} from "lucide-react";
import { notificationPage, noticeLabels, type NoticeKind } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
const btn =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-stone-50 disabled:opacity-50";
const tabs = { ALL: "Tất cả", UNREAD: "Chưa đọc", READ: "Đã đọc" } as const;
const routes = {
  "/account": "Tài khoản",
  "/appointments": "Lịch xem phòng",
  "/my-viewings": "Lịch xem của tôi",
  "/tenancy": "Hợp đồng của tôi",
  "/contracts": "Hợp đồng",
  "/maintenance": "Bảo trì",
  "/reviews": "Đánh giá của cư dân",
  "/listings": "Chia sẻ phòng",
  "/admin": "Quản trị",
};
export default function Notifications() {
  const router = useRouter(),
    client = useQueryClient();
  const [state, change] = useState<keyof typeof tabs>("ALL");
  const [type, filter] = useState<NoticeKind | "">("");
  const [page, go] = useState(1);
  const [notice, notify] = useState("");
  const params = new URLSearchParams({ page: String(page), state });
  if (type) params.set("type", type);
  const q = useQuery({
    queryKey: ["notifications", state, type, page],
    queryFn: async () =>
      notificationPage.parse(await authenticated("/notifications?" + params)),
    gcTime: 0,
    retry: false,
    refetchInterval: 30000,
  });
  const data = q.data;
  const mark = useMutation({
    mutationFn: ({ ids }: { ids: string[]; href?: string }) =>
      authenticated("/notifications/read", { method: "PATCH", data: { ids } }),
    onSuccess: async (_, { ids, href }) => {
      await Promise.all(
        [
          "notifications",
          "notice-count",
          "viewing-notices",
          "review-notices",
        ].map((key) => client.invalidateQueries({ queryKey: [key] })),
      );
      if (href) {
        router.push(href);
        return;
      }
      notify(
        ids.length === 1
          ? "Đã đánh dấu thông báo là đã đọc."
          : "Đã đánh dấu các thông báo trên trang này là đã đọc.",
      );
      if (
        state === "UNREAD" &&
        page > 1 &&
        data &&
        data.total - ids.length <= (page - 1) * data.limit
      )
        go(page - 1);
    },
  });
  const unread = data?.items.filter((n) => !n.readAt).map((n) => n.id) ?? [];
  const reset = () => {
    go(1);
    notify("");
    mark.reset();
  };
  return (
    <main className="min-h-dvh bg-[#f6f7f2] px-4 py-7">
      <div className="mx-auto grid min-w-0 max-w-3xl gap-5">
        <Link
          href="/account"
          className="flex items-center gap-2 text-sm font-semibold text-emerald-900"
        >
          <ArrowLeft size={16} />
          Tài khoản
        </Link>
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Trung tâm thông báo
            </h1>
            {data && !q.error && (
              <p className="mt-1 text-sm text-stone-600">
                Tổng cộng {data.unread} thông báo chưa đọc
              </p>
            )}
          </div>
          <button
            className={btn}
            disabled={q.isFetching || mark.isPending}
            onClick={() => {
              notify("");
              void q.refetch();
            }}
          >
            <RefreshCw size={16} />
            Tải lại
          </button>
        </header>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1 rounded-xl bg-stone-200/70 p-1">
            {(Object.keys(tabs) as (keyof typeof tabs)[]).map((key) => (
              <button
                className="rounded-lg px-3 py-2 text-sm font-semibold aria-pressed:bg-emerald-900 aria-pressed:text-white"
                disabled={mark.isPending}
                key={key}
                aria-pressed={state === key}
                onClick={() => {
                  change(key);
                  reset();
                }}
              >
                {tabs[key]}
              </button>
            ))}
          </div>
          <select
            aria-label="Phân hệ"
            className={btn + " max-w-full"}
            disabled={mark.isPending}
            value={type}
            onChange={(e) => {
              filter(e.target.value as NoticeKind | "");
              reset();
            }}
          >
            <option value="">Tất cả phân hệ</option>
            {Array.from(
              new Set([...(data?.types ?? []), ...(type ? [type] : [])]),
            ).map((k) => (
              <option key={k} value={k}>
                {noticeLabels[k]}
              </option>
            ))}
          </select>
        </div>
        {notice && (
          <p role="status" className="text-sm text-emerald-900">
            {notice}
          </p>
        )}
        {mark.error && <p role="alert">{errorText(mark.error)}</p>}
        {q.error ? (
          <p role="alert">
            {errorText(q.error)}{" "}
            <Link href="/login" className="underline">
              Đăng nhập
            </Link>
          </p>
        ) : !data ? (
          <p>Đang tải…</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>{data.total} thông báo</span>
              {unread.length > 0 && (
                <button
                  className={btn}
                  disabled={mark.isPending}
                  onClick={() => mark.mutate({ ids: unread })}
                >
                  <CheckCheck size={16} />
                  Đánh dấu đã đọc trang này
                </button>
              )}
            </div>
            {!data.items.length ? (
              <div className="grid justify-items-center gap-3 rounded-2xl border bg-white p-8 text-center">
                <Bell className="text-emerald-800" />
                <p>Không có thông báo phù hợp.</p>
              </div>
            ) : (
              <ul className="min-w-0 divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
                {data.items.map((n) => (
                  <li
                    key={n.id}
                    className={
                      "grid min-w-0 gap-2 p-5 " +
                      (!n.readAt ? "bg-emerald-50/70" : "")
                    }
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-emerald-900">
                        {noticeLabels[n.type]}
                      </span>
                      {!n.readAt && (
                        <span className="rounded-full bg-emerald-800 px-2 py-0.5 text-white">
                          Chưa đọc
                        </span>
                      )}
                      <time
                        className="text-stone-600 sm:ml-auto"
                        dateTime={n.createdAt}
                      >
                        {new Date(n.createdAt).toLocaleString("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                          dateStyle: "short",
                          timeStyle: "short",
                        })}{" "}
                        · giờ VN
                      </time>
                    </div>
                    <h2 className="break-words font-bold">{n.title}</h2>
                    <p className="whitespace-pre-wrap break-words text-sm text-stone-700">
                      {n.message}
                    </p>
                    <div className="mt-1 flex flex-wrap justify-between gap-3 text-sm">
                      <button
                        className="inline-flex items-center gap-1 font-semibold text-emerald-900 hover:underline"
                        disabled={mark.isPending}
                        onClick={() =>
                          n.readAt
                            ? router.push(n.href)
                            : mark.mutate({ ids: [n.id], href: n.href })
                        }
                      >
                        {routes[n.href]}
                        <ArrowUpRight size={16} />
                      </button>
                      {!n.readAt && (
                        <button
                          className="inline-flex items-center gap-1 hover:underline"
                          disabled={mark.isPending}
                          onClick={() => mark.mutate({ ids: [n.id] })}
                        >
                          <Check size={15} />
                          Đánh dấu đã đọc
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {(page > 1 || data.total > data.limit) && (
              <nav className="flex flex-wrap items-center justify-between gap-2">
                <button
                  className={btn}
                  disabled={page === 1 || mark.isPending}
                  onClick={() => {
                    notify("");
                    go(page - 1);
                  }}
                >
                  Trang trước
                </button>
                Trang {page}
                <button
                  className={btn}
                  disabled={page * data.limit >= data.total || mark.isPending}
                  onClick={() => {
                    notify("");
                    go(page + 1);
                  }}
                >
                  Trang sau
                </button>
              </nav>
            )}
          </>
        )}
      </div>
    </main>
  );
}
