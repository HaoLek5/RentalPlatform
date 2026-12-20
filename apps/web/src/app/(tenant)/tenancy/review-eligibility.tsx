"use client";
import { ReviewComposer } from "./review-composer";
import { myReviews } from "@rent/shared";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, RefreshCw } from "lucide-react";
import {
  reviewEligibility,
  requiredStayDays,
  reviewWindowDays,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";

const labels = {
  ELIGIBLE: "Đủ điều kiện",
  INSUFFICIENT: "Chưa đủ ngày",
  EXPIRED: "Đã hết hạn",
  EXISTING: "Đã có đánh giá",
};
export function ReviewEligibilityPanel() {
  const mine = useQuery({
    queryKey: ["my-reviews"],
    queryFn: async () => myReviews.parse(await authenticated("/reviews/mine")),
    retry: false,
    gcTime: 0,
    refetchInterval: 60000,
  });
  const refresh = async () => {
    await Promise.all([q.refetch(), mine.refetch()]);
  };
  const q = useQuery({
    queryKey: ["review-eligibility"],
    queryFn: async () =>
      reviewEligibility.parse(await authenticated("/reviews/eligibility")),
    retry: false,
    gcTime: 0,
    refetchInterval: 60000,
  });
  return (
    <section
      className="grid min-w-0 gap-4 rounded-2xl border bg-white p-5 sm:p-6"
      aria-labelledby="reviews-title"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="reviews-title"
          className="flex items-center gap-2 text-lg font-bold"
        >
          <BadgeCheck className="shrink-0 text-emerald-800" size={21} />
          Điều kiện đánh giá
        </h2>
        <button
          className="rounded-lg border p-2 hover:bg-stone-50 disabled:opacity-50"
          aria-label="Cập nhật điều kiện đánh giá"
          disabled={q.isFetching}
          onClick={() => void refresh()}
        >
          <RefreshCw size={16} />
        </button>
      </div>
      <p className="text-sm text-stone-600">
        Cần {requiredStayDays} ngày cư trú đã xác nhận tại cùng khu trọ. Ngày
        trùng chỉ tính một lần. Bạn có thể đánh giá trong vòng{" "}
        {reviewWindowDays} ngày sau khi chuyển đi.
      </p>
      {q.error ? (
        <p role="alert">{errorText(q.error)}</p>
      ) : !q.data ? (
        <p>Đang kiểm tra…</p>
      ) : !q.data.length ? (
        <p className="text-sm">
          Chưa có thời gian cư trú đã xác nhận để tính ngày đánh giá.
        </p>
      ) : (
        <ul className="grid min-w-0 gap-3">
          {q.data.map((r) => (
            <li
              key={r.propertyId}
              className="grid min-w-0 gap-2 rounded-xl bg-stone-50 p-4 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="break-words font-bold min-w-0">
                  {r.propertyName}
                </h3>
                <span
                  className={
                    "rounded-full px-3 py-1 text-xs font-semibold " +
                    (r.status === "ELIGIBLE"
                      ? "bg-emerald-100 text-emerald-900"
                      : "bg-stone-200 text-stone-800")
                  }
                >
                  {labels[r.status]}
                </span>
              </div>
              <p>
                {r.verifiedStayDays} ngày đã xác nhận
                {r.status === "INSUFFICIENT" &&
                  " · Còn thiếu " +
                    (requiredStayDays - r.verifiedStayDays) +
                    " ngày"}
              </p>
              {r.status === "INSUFFICIENT" && (
                <progress
                  className="h-2 w-full accent-emerald-800"
                  aria-label={"Số ngày cư trú tại " + r.propertyName}
                  max={requiredStayDays}
                  value={r.verifiedStayDays}
                />
              )}
              {r.deadline && r.status !== "EXISTING" && (
                <p className="text-stone-600">
                  Hạn đánh giá đến hết{" "}
                  {r.deadline.split("-").reverse().join("/")}
                </p>
              )}
              {(r.status === "ELIGIBLE" || r.status === "EXISTING") &&
                (mine.error ? (
                  <p role="alert">{errorText(mine.error)}</p>
                ) : !mine.data ? (
                  <p>Đang tải đánh giá…</p>
                ) : r.status === "EXISTING" &&
                  !mine.data.some((x) => x.propertyId === r.propertyId) ? (
                  <p>Hãy cập nhật để xem đánh giá mới nhất.</p>
                ) : (
                  <ReviewComposer
                    propertyId={r.propertyId}
                    review={mine.data.find(
                      (x) => x.propertyId === r.propertyId,
                    )}
                    refresh={refresh}
                  />
                ))}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
