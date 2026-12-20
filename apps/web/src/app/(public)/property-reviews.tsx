"use client";
import { ReportReview } from "@/components/report-review";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, Star } from "lucide-react";
import { publicReviewPage, type MarketPage } from "@rent/shared";
import { api } from "@/lib/session";

const format = (value: number) =>
  value.toLocaleString("vi-VN", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
const criteria = [
  ["overallRating", "Tổng thể"],
  ["landlordRating", "Chủ trọ"],
  ["securityRating", "An ninh"],
  ["wifiRating", "Wi-Fi"],
  ["utilityTransparencyRating", "Minh bạch điện nước"],
] as const;
export function Rating({
  rating,
}: {
  rating: MarketPage["items"][number]["rating"];
}) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-stone-600">
      <Star
        size={16}
        aria-hidden
        className={rating ? "fill-amber-400 text-amber-600" : "text-stone-400"}
      />
      {rating ? (
        <>
          <strong className="text-stone-900">{format(rating.overall)}/5</strong>{" "}
          · {rating.count} đánh giá
        </>
      ) : (
        "Chưa có đánh giá"
      )}
    </span>
  );
}
export function PropertyReviews({ slug }: { slug: string }) {
  const [page, go] = useState(1);
  const q = useQuery({
    queryKey: ["public-reviews", slug, page],
    queryFn: async () =>
      publicReviewPage.parse(
        (
          await api.get("/market/" + encodeURIComponent(slug) + "/reviews", {
            params: { page },
          })
        ).data.data,
      ),
    retry: false,
    gcTime: 0,
    refetchInterval: 60000,
  });
  const data = q.data;
  return (
    <section
      id="danh-gia"
      aria-labelledby="reviews-heading"
      className="grid min-w-0 scroll-mt-6 gap-5 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 lg:col-start-1"
    >
      <div>
        <h2 id="reviews-heading" className="text-xl font-bold">
          Đánh giá khu trọ
        </h2>
        <p className="mt-2 flex items-start gap-2 text-sm text-emerald-900">
          <BadgeCheck className="shrink-0" size={18} />
          Từ cư dân đã xác minh tại khu trọ này, gồm cả các phòng khác.
        </p>
      </div>
      {q.error ? (
        <p role="alert">
          Chưa tải được đánh giá.{" "}
          <button className="underline" onClick={() => void q.refetch()}>
            Thử lại
          </button>
        </p>
      ) : !data ? (
        <p>Đang tải đánh giá…</p>
      ) : !data.total ? (
        <p>Chưa có đánh giá tại khu trọ này.</p>
      ) : (
        <>
          <div className="grid items-center gap-5 rounded-xl bg-stone-50 p-4 sm:grid-cols-[8rem_1fr]">
            <div className="text-center">
              <p className="text-3xl font-bold text-emerald-900">
                {format(data.averages.overallRating!)}
                <span className="text-base font-normal"> / 5</span>
              </p>
              <p className="text-sm">{data.total} đánh giá</p>
            </div>
            <dl className="grid gap-3 text-sm">
              {criteria.map(([key, label]) => {
                const score = data.averages[key];
                return (
                  <div key={key}>
                    <div className="flex flex-wrap items-baseline justify-between gap-1">
                      <dt>
                        {label}
                        {key === "wifiRating" && score !== null && (
                          <span className="text-xs text-stone-600">
                            {" "}
                            ({data.wifiCount} lượt)
                          </span>
                        )}
                      </dt>
                      <dd className="font-semibold">
                        {score === null ? "Chưa có điểm" : format(score)}
                      </dd>
                    </div>
                    {score !== null && (
                      <div
                        aria-hidden
                        className="mt-1 h-1.5 rounded-full bg-stone-200"
                      >
                        <div
                          className="h-full rounded-full bg-emerald-700"
                          style={{ width: score * 20 + "%" }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </dl>
          </div>
          <ul className="min-w-0 divide-y divide-stone-200">
            {data.items.map((r) => (
              <li key={r.id} className="grid min-w-0 gap-2 py-4">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <strong className="min-w-0 break-words">{r.author}</strong>
                  <span className="text-stone-500">{r.month}</span>
                  <span className="ml-auto flex items-center gap-1 font-semibold">
                    <Star
                      size={15}
                      className="fill-amber-400 text-amber-600"
                      aria-hidden
                    />
                    {r.overallRating}/5
                  </span>
                </div>
                {r.content ? (
                  <p className="whitespace-pre-wrap break-words text-sm leading-6">
                    {r.content}
                  </p>
                ) : (
                  <p className="text-sm italic text-stone-500">Chỉ chấm sao</p>
                )}
                {r.landlordReply && (
                  <div className="mt-2 min-w-0 rounded-xl bg-emerald-50 p-3 text-sm">
                    <strong className="text-emerald-900">
                      Phản hồi của chủ trọ
                    </strong>
                    <p className="mt-1 whitespace-pre-wrap break-words">
                      {r.landlordReply}
                    </p>
                  </div>
                )}
                <ReportReview id={r.id} />
              </li>
            ))}
          </ul>
          {(page > 1 || data.total > data.limit) && (
            <nav
              aria-label="Trang đánh giá"
              className="flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <button
                disabled={page === 1}
                className="rounded-lg border px-3 py-2 disabled:opacity-40"
                onClick={() => go(page - 1)}
              >
                Trang trước
              </button>
              <span>Trang {page}</span>
              <button
                disabled={page * data.limit >= data.total}
                className="rounded-lg border px-3 py-2 disabled:opacity-40"
                onClick={() => go(page + 1)}
              >
                Trang sau
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
