"use client";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { reportReasons } from "@rent/shared";
import { authenticated, errorText, SessionExpired } from "@/lib/session";
import Link from "next/link";

export function ReportReview({ id }: { id: string }) {
  const [open, set] = useState(false);
  const send = useMutation({
    mutationFn: (data: FormData) =>
      authenticated("/reviews/" + id + "/reports", {
        method: "POST",
        data: Object.fromEntries(data),
      }),
  });
  if (send.isSuccess)
    return (
      <p role="status" className="text-sm text-emerald-800">
        Đã gửi báo cáo đến quản trị viên.
      </p>
    );
  if (!open)
    return (
      <button
        className="justify-self-start text-xs text-stone-600 underline"
        onClick={() => set(true)}
      >
        Báo cáo đánh giá
      </button>
    );
  return (
    <form
      className="grid min-w-0 gap-3 rounded-xl border p-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (!send.isPending) send.mutate(new FormData(e.currentTarget));
      }}
    >
      <label className="grid gap-1">
        Lý do báo cáo
        <select
          name="reason"
          required
          defaultValue=""
          className="min-w-0 rounded-lg border bg-white p-2"
        >
          <option value="" disabled>
            Chọn lý do
          </option>
          {Object.entries(reportReasons).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid min-w-0 gap-1">
        Mô tả thêm (tùy chọn)
        <textarea
          className="min-w-0 rounded-lg border p-2"
          name="description"
          maxLength={1000}
        />
      </label>
      {send.error && (
        <p role="alert" className="text-red-800">
          {send.error instanceof SessionExpired ? (
            <Link href="/login" className="underline">
              Đăng nhập để báo cáo
            </Link>
          ) : (
            errorText(send.error)
          )}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          className="rounded-lg bg-emerald-900 px-3 py-2 font-semibold text-white"
          disabled={send.isPending}
        >
          Gửi báo cáo
        </button>
        <button
          type="button"
          disabled={send.isPending}
          onClick={() => {
            send.reset();
            set(false);
          }}
        >
          Hủy
        </button>
      </div>
    </form>
  );
}
