"use client";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { reportQueue, reportReasons, type ReportItem } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
const btn =
  "rounded-lg border border-stone-300 px-3 py-2 font-semibold disabled:opacity-50";
const path = "/admin/review-reports";
function Case({
  item,
  onFinish,
}: {
  item: ReportItem;
  onFinish: (message: string) => Promise<void>;
}) {
  const r = item.review;
  const [action, choose] = useState<"HIDE" | "KEEP" | null>(null);
  const [note, set] = useState("");
  const decision = useMutation({
    mutationFn: () =>
      authenticated(path + "/" + item.id, {
        method: "PATCH",
        data: {
          action,
          note,
          updatedAt: item.updatedAt,
          reviewVersion: r.updatedAt,
        },
      }),
    onSuccess: () =>
      onFinish(
        action === "HIDE"
          ? "Đã ẩn bài và xử lý các báo cáo liên quan."
          : "Đã bác báo cáo và giữ nguyên trạng thái bài.",
      ),
  });
  return (
    <article className="grid min-w-0 gap-3 border-t p-4 break-words sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold">{r.property.name}</h3>
        <time className="text-xs text-stone-600">
          {new Date(item.createdAt).toLocaleString("vi-VN", {
            timeZone: "Asia/Ho_Chi_Minh",
          })}
        </time>
      </div>
      <div className="rounded-xl bg-amber-50 p-3">
        <strong>{reportReasons[item.reason]}</strong>
        <p className="whitespace-pre-wrap">{item.description}</p>
      </div>
      <p>
        Tác giả · {r.author.fullName} · {r.overallRating}/5
      </p>
      <details>
        <summary>Mã tài khoản tác giả</summary>
        <code className="break-all">{r.author.id}</code>
      </details>
      {r.status !== "PUBLISHED" && (
        <p className="font-semibold">Bài hiện không công khai.</p>
      )}
      <p className="whitespace-pre-wrap">{r.content || "Chỉ chấm sao"}</p>
      {r.landlordReply && (
        <p className="whitespace-pre-wrap rounded-xl bg-stone-50 p-3">
          Chủ trọ phản hồi · {r.landlordReply}
        </p>
      )}
      {!action ? (
        <div className="flex flex-wrap gap-2">
          <button className={btn} onClick={() => choose("KEEP")}>
            Giữ bài
          </button>
          <button
            className={btn + " text-red-800"}
            onClick={() => choose("HIDE")}
          >
            Ẩn bài
          </button>
        </div>
      ) : (
        <>
          <p>
            {action === "HIDE"
              ? "Ẩn bài và đóng tất cả báo cáo đang mở cho bài này."
              : "Bác riêng báo cáo này, giữ nguyên trạng thái bài."}
          </p>
          <label className="grid min-w-0 gap-1">
            Lý do xử lý nội bộ
            <textarea
              className="min-w-0 rounded-lg border p-2"
              value={note}
              onChange={(e) => set(e.target.value)}
              maxLength={1000}
            />
          </label>
          {decision.error && (
            <p role="alert" className="text-red-800">
              {errorText(decision.error)}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              className={btn + " bg-emerald-900 text-white"}
              disabled={!note.trim() || decision.isPending}
              onClick={() => decision.mutate()}
            >
              {action === "HIDE" ? "Xác nhận ẩn" : "Xác nhận giữ"}
            </button>
            <button
              disabled={decision.isPending}
              onClick={() => {
                choose(null);
                decision.reset();
              }}
            >
              Quay lại
            </button>
          </div>
        </>
      )}
    </article>
  );
}
export function ReviewReports() {
  const [page, go] = useState(1);
  const [notice, notify] = useState("");
  const q = useQuery({
    queryKey: ["review-reports", page],
    queryFn: async () =>
      reportQueue.parse(await authenticated(path + "?page=" + page)),
    retry: false,
    gcTime: 0,
    refetchInterval: 60000,
  });
  const d = q.data;
  return (
    <div className="grid min-w-0">
      <header className="flex flex-wrap items-center justify-between gap-3 p-4">
        <h2 className="text-lg font-bold">
          Báo cáo đánh giá {d && "(" + d.total + ")"}
        </h2>
        <button className={btn} onClick={() => void q.refetch()}>
          Tải lại
        </button>
      </header>
      {notice && (
        <p role="status" className="p-4 text-emerald-900">
          {notice}
        </p>
      )}
      {q.error ? (
        <p role="alert">{errorText(q.error)}</p>
      ) : !d ? (
        <p>Đang tải…</p>
      ) : (
        <>
          {!d.items.length && (
            <p className="p-4">Không có báo cáo chờ xử lý trên trang này.</p>
          )}
          {d.items.map((item) => (
            <Case
              key={item.id + item.review.updatedAt}
              item={item}
              onFinish={async (message) => {
                notify(message);
                await q.refetch();
              }}
            />
          ))}
          {(page > 1 || d.total > d.limit) && (
            <div className="flex justify-between p-4">
              <button
                className={btn}
                disabled={page === 1}
                onClick={() => go(page - 1)}
              >
                Trang trước
              </button>
              <button
                className={btn}
                disabled={page * d.limit >= d.total}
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
