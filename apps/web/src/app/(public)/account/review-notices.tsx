"use client";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { reviewNotices } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
export function ReviewNotices() {
  const [page, go] = useState(1);
  const [open, toggle] = useState(false);
  const path = "/reviews/notices";
  const q = useQuery({
    queryKey: ["review-notices", page],
    queryFn: async () =>
      reviewNotices.parse(await authenticated(path + "?page=" + page)),
    gcTime: 0,
    retry: false,
    refetchInterval: 30000,
  });
  const cache = useQueryClient();
  const mark = useMutation({
    mutationFn: (id: string) =>
      authenticated(path + "/" + id + "/read", { method: "PATCH" }),
    onSuccess: async () => {
      await Promise.all([
        q.refetch(),
        cache.invalidateQueries({ queryKey: ["notice-count"] }),
      ]);
    },
  });
  const data = q.data;
  return (
    <section className="min-w-0 rounded-2xl border border-stone-200 bg-white p-5 text-sm">
      <button
        className="flex w-full flex-wrap items-center justify-between gap-2 text-left font-semibold"
        aria-expanded={open}
        onClick={() => {
          toggle(!open);
          if (!open) void q.refetch();
        }}
      >
        <span>
          Thông báo đánh giá{" "}
          {data && !q.error && "(" + data.unread + " chưa đọc)"}
        </span>
        <span className="text-emerald-900 underline">
          {open ? "Thu gọn" : "Xem"}
        </span>
      </button>
      {open &&
        (q.error ? (
          <p role="alert">{errorText(q.error)}</p>
        ) : !data ? (
          <p>Đang tải…</p>
        ) : (
          <>
            {!data.total && <p className="mt-3">Chưa có thông báo đánh giá.</p>}
            {mark.error && <p role="alert">{errorText(mark.error)}</p>}
            <ul className="mt-3 grid gap-2">
              {data.items.map((n) => (
                <li
                  key={n.id}
                  className={
                    "grid min-w-0 gap-1 rounded-xl p-3 break-words " +
                    (n.readAt ? "bg-stone-50" : "bg-emerald-50")
                  }
                >
                  <strong>{n.title}</strong>
                  <p>{n.message}</p>
                  <time className="text-xs text-stone-600">
                    {new Date(n.createdAt).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                  </time>
                  {!n.readAt && (
                    <button
                      className="justify-self-start text-emerald-900 underline"
                      disabled={mark.isPending}
                      onClick={() => mark.mutate(n.id)}
                    >
                      Đánh dấu đã đọc
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {data.total > data.limit && (
              <div className="mt-3 flex justify-between">
                <button disabled={page === 1} onClick={() => go(page - 1)}>
                  Trang trước
                </button>
                <button
                  disabled={page * data.limit >= data.total}
                  onClick={() => go(page + 1)}
                >
                  Trang sau
                </button>
              </div>
            )}
          </>
        ))}
    </section>
  );
}
