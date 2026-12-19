"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { moderatedPage, listingStatuses } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import Link from "next/link";
export function Moderation() {
  const [query, search] = useState(""),
    [page, go] = useState(1),
    [selected, select] = useState("");
  const cache = useQueryClient();
  const list = useQuery({
    queryKey: ["admin-listings", query, page],
    queryFn: async () =>
      moderatedPage.parse(
        await authenticated("/admin/listings?page=" + page + query),
      ),
    retry: false,
  });
  const change = useMutation({
    mutationFn: ({
      id,
      ...data
    }: {
      id: string;
      updatedAt: string;
      action: string;
      reason: string;
    }) => authenticated("/admin/listings/" + id, { method: "PATCH", data }),
    onSuccess: async () => {
      select("");
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["admin-listings"] }),
        cache.invalidateQueries({ queryKey: ["public-market"] }),
        cache.invalidateQueries({ queryKey: ["market-detail"] }),
      ]);
    },
  });
  const data = list.data;
  const field = "min-w-0 rounded-lg border border-stone-300 bg-white px-3 py-2";
  return (
    <div className="grid gap-4 p-4 sm:p-6">
      <h2 className="text-lg font-semibold">Kiểm duyệt tin đăng</h2>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          select("");
          go(1);
          change.reset();
          search(
            "&q=" +
              encodeURIComponent(String(values.get("q") ?? "")) +
              (values.get("status") ? "&status=" + values.get("status") : ""),
          );
          void list.refetch();
        }}
      >
        <input
          className={field + " flex-1 basis-52"}
          name="q"
          maxLength={160}
          placeholder="Tiêu đề hoặc mã đường dẫn"
          aria-label="Tìm tin"
        />
        <select name="status" aria-label="Trạng thái tin" className={field}>
          <option value="">Tất cả</option>
          <option value="PUBLISHED">Đang đăng</option>
          <option value="BLOCKED">Bị khóa</option>
        </select>
        <button className={field}>Tìm tin</button>
      </form>
      {change.error && (
        <p role="alert" className="text-red-800">
          {errorText(change.error)}
        </p>
      )}
      {list.error ? (
        <p role="alert">{errorText(list.error)}</p>
      ) : !data ? (
        <p>Đang tải…</p>
      ) : (
        <>
          {!data.items.length && <p>Không có tin phù hợp.</p>}
          {data.items.map((r) => {
            const blocked = r.status === "BLOCKED",
              label = blocked ? "Gỡ khóa tin" : "Khóa tin";
            return (
              <article
                key={r.id}
                className="grid min-w-0 gap-2 border-t border-stone-200 pt-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <strong className="min-w-0 flex-1 basis-48 break-words">
                    {r.title}
                  </strong>
                  <span>{listingStatuses[r.status]}</span>
                </div>
                <small className="break-all">{r.slug}</small>
                {r.moderationReason && (
                  <p className="break-words">
                    Lý do khóa · {r.moderationReason}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {!blocked && (
                    <Link
                      href={"/tin/" + encodeURIComponent(r.slug)}
                      target="_blank"
                      rel="noreferrer"
                      className="underline"
                    >
                      Xem tin
                    </Link>
                  )}
                  <button
                    className={field}
                    disabled={change.isPending}
                    onClick={() => {
                      change.reset();
                      select(selected === r.id ? "" : r.id);
                    }}
                  >
                    {selected === r.id ? "Hủy" : label}
                  </button>
                </div>
                {selected === r.id && (
                  <form
                    key={r.updatedAt}
                    className="grid gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      change.mutate({
                        id: r.id,
                        updatedAt: r.updatedAt,
                        action: blocked ? "UNBLOCK" : "BLOCK",
                        reason: String(
                          new FormData(e.currentTarget).get("reason"),
                        ),
                      });
                    }}
                  >
                    {blocked && <p>Gỡ khóa không tự đăng lại tin.</p>}
                    <label>
                      Lý do
                      <textarea
                        required
                        maxLength={500}
                        name="reason"
                        className={field + " mt-1 w-full"}
                      />
                    </label>
                    <button
                      disabled={change.isPending}
                      className="rounded-lg bg-emerald-900 p-3 text-white"
                    >
                      Xác nhận {label.toLowerCase()}
                    </button>
                  </form>
                )}
              </article>
            );
          })}
          {(page > 1 || data.total > data.limit) && (
            <div className="flex justify-between">
              <button disabled={page === 1} onClick={() => go(page - 1)}>
                Trang trước
              </button>
              {page}
              <button
                disabled={page * data.limit >= data.total}
                onClick={() => go(page + 1)}
              >
                Trang sau
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
