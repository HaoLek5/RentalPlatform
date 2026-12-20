"use client";
import { useState, type FormEvent } from "react";
import { Star } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import {
  reviewDraft,
  reviewEditDays,
  reviewTextLimit,
  type MyReview,
  type ReviewDraft,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";

const criteria = [
  ["overallRating", "Tổng thể"],
  ["landlordRating", "Chủ trọ"],
  ["securityRating", "An ninh"],
  ["wifiRating", "Wi-Fi"],
  ["utilityTransparencyRating", "Minh bạch điện nước"],
] as const;
const status = {
  PUBLISHED: "Đã đăng",
  HIDDEN: "Đã ẩn",
  REMOVED: "Đã gỡ",
  UNDER_REVIEW: "Đang kiểm duyệt",
};
const primary =
  "rounded-xl bg-emerald-900 px-4 py-2.5 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50";
const stamp = (s: string) =>
  new Date(s).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    dateStyle: "short",
    timeStyle: "short",
  });
type Props = {
  propertyId: string;
  review?: MyReview;
  refresh: () => Promise<void>;
};

function Visibility({
  review,
  refresh,
}: {
  review: MyReview;
  refresh: () => Promise<void>;
}) {
  const [confirm, ask] = useState(false);
  const remove = review.status === "PUBLISHED";
  const save = useMutation({
    mutationFn: () =>
      authenticated("/reviews/" + review.id + "/visibility", {
        method: "PATCH",
        data: {
          action: remove ? "REMOVE" : "RESTORE",
          updatedAt: review.updatedAt,
        },
      }),
    onSettled: async () => {
      await refresh();
    },
  });
  if (!remove && review.status !== "REMOVED") return null;
  return (
    <div className="grid gap-2">
      {!confirm ? (
        <button
          className={
            "justify-self-start underline " +
            (remove ? "text-red-800" : "text-emerald-900")
          }
          onClick={() => {
            save.reset();
            ask(true);
          }}
        >
          {remove ? "Gỡ đánh giá" : "Khôi phục đánh giá"}
        </button>
      ) : (
        <>
          <p>
            {remove
              ? "Bài và phản hồi sẽ ngừng hiển thị. Điểm sẽ không còn được tính."
              : "Bài và phản hồi cũ sẽ hiện lại nếu bạn vẫn đủ điều kiện. Thời hạn sửa giữ nguyên."}
          </p>
          {save.error && (
            <p role="alert" className="text-red-800">
              {errorText(save.error)}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              className={primary}
              disabled={save.isPending}
              onClick={() => save.mutate()}
            >
              {remove ? "Xác nhận gỡ" : "Xác nhận khôi phục"}
            </button>
            <button disabled={save.isPending} onClick={() => ask(false)}>
              Quay lại
            </button>
          </div>
        </>
      )}
    </div>
  );
}
export function ReviewComposer({ propertyId, review, refresh }: Props) {
  const [open, toggle] = useState(false);
  const [notice, announce] = useState("");
  return (
    <div className="mt-1 grid min-w-0 gap-3 border-t border-stone-200 pt-3">
      {notice && (
        <p role="status" className="text-emerald-900">
          {notice}
        </p>
      )}
      {!open && review && (
        <>
          <p className="font-medium">
            {status[review.status]} ·{" "}
            {review.isAnonymous ? "Ẩn danh" : "Hiện tên"}
            {review.lastEditedAt && " · Đã sửa"}
          </p>
          <dl className="grid gap-1">
            {criteria.map(([key, label]) => (
              <div key={key} className="flex flex-wrap justify-between gap-1">
                <dt>{label}</dt>
                <dd className="font-semibold">
                  {review[key] ? review[key] + " / 5" : "Không áp dụng"}
                </dd>
              </div>
            ))}
          </dl>
          {review.content && (
            <p className="whitespace-pre-wrap break-words">{review.content}</p>
          )}
          {review.landlordReply && (
            <div className="rounded-xl bg-emerald-50 p-3">
              <strong>Phản hồi của chủ trọ</strong>
              <p className="mt-1 whitespace-pre-wrap break-words">
                {review.landlordReply}
              </p>
            </div>
          )}
          <Visibility
            key={review.updatedAt}
            review={review}
            refresh={refresh}
          />
          {review.status === "PUBLISHED" && (
            <p className="text-xs text-stone-600">
              {review.canEdit
                ? "Có thể sửa đến " +
                  stamp(review.editUntil) +
                  " (giờ Việt Nam)."
                : "Đã hết thời hạn sửa."}
            </p>
          )}
        </>
      )}
      {open ? (
        <Editor
          propertyId={propertyId}
          review={review}
          refresh={refresh}
          close={(msg) => {
            toggle(false);
            announce(msg);
          }}
        />
      ) : (
        (!review || review.canEdit) && (
          <button
            className={primary + " justify-self-start"}
            onClick={() => {
              announce("");
              toggle(true);
            }}
          >
            {review ? "Sửa đánh giá" : "Viết đánh giá"}
          </button>
        )
      )}
    </div>
  );
}
function Editor({
  propertyId,
  review,
  refresh,
  close,
}: Props & { close: (msg: string) => void }) {
  // Keep the original version even when background queries refresh while typing.
  const [original] = useState(review);
  const [values, set] = useState<Partial<ReviewDraft>>(() => ({
    overallRating: original?.overallRating,
    landlordRating: original?.landlordRating,
    securityRating: original?.securityRating,
    utilityTransparencyRating: original?.utilityTransparencyRating,
    wifiRating: original?.wifiRating ?? null,
    content: original?.content ?? "",
    isAnonymous: original?.isAnonymous ?? false,
  }));
  const [warning, warn] = useState("");
  const save = useMutation({
    mutationFn: (draft: ReviewDraft) =>
      original
        ? authenticated("/reviews/" + original.id, {
            method: "PATCH",
            data: { ...draft, updatedAt: original.updatedAt },
          })
        : authenticated("/reviews/property/" + propertyId, {
            method: "POST",
            data: draft,
          }),
    onSuccess: async () => {
      await refresh();
      close(original ? "Đã lưu đánh giá." : "Đã đăng đánh giá.");
    },
    onError: async () => {
      await refresh();
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (save.isPending) return;
    const result = reviewDraft.safeParse(values);
    if (!result.success) {
      warn("Vui lòng chấm đủ bốn tiêu chí bắt buộc.");
      return;
    }
    warn("");
    save.mutate(result.data);
  }
  return (
    <form onSubmit={submit} className="grid min-w-0 gap-4">
      <p>Chọn từ 1 đến 5 sao cho mỗi tiêu chí. Bạn có thể bỏ qua Wi-Fi.</p>
      <fieldset disabled={save.isPending} className="grid min-w-0 gap-4">
        {criteria.map(([key, label]) => (
          <fieldset key={key} className="min-w-0">
            <legend className="mb-1 font-semibold">{label}</legend>
            <div className="flex flex-wrap gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className="cursor-pointer">
                  <input
                    type="radio"
                    name={key}
                    aria-label={label + " " + n + " sao"}
                    className="peer sr-only"
                    value={n}
                    checked={values[key] === n}
                    onChange={() => set({ ...values, [key]: n })}
                  />
                  <span className="grid size-10 place-items-center rounded-lg border border-stone-200 bg-white peer-checked:border-emerald-700 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-800">
                    <Star
                      size={22}
                      aria-hidden
                      className={
                        n <= (values[key] ?? 0)
                          ? "fill-amber-400 text-amber-600"
                          : "text-stone-400"
                      }
                    />
                  </span>
                </label>
              ))}
            </div>
            {key === "wifiRating" && (
              <label className="mt-2 flex items-center gap-2">
                <input
                  type="radio"
                  name={key}
                  checked={values[key] === null}
                  onChange={() => set({ ...values, wifiRating: null })}
                />
                Không áp dụng
              </label>
            )}
          </fieldset>
        ))}
        <label className="grid min-w-0 gap-1">
          Nhận xét (tùy chọn)
          <textarea
            name="content"
            className="min-w-0 w-full rounded-xl border bg-white p-3"
            rows={4}
            maxLength={reviewTextLimit}
            value={values.content ?? ""}
            onChange={(e) => set({ ...values, content: e.target.value })}
          />
          <span className="text-right text-xs text-stone-600">
            {values.content?.length ?? 0}/{reviewTextLimit}
          </span>
        </label>
        <label className="flex items-center gap-2 font-medium">
          <input
            type="checkbox"
            name="isAnonymous"
            checked={values.isAnonymous}
            onChange={(e) => set({ ...values, isAnonymous: e.target.checked })}
          />
          Đăng ẩn danh
        </label>
        <p className="text-xs leading-5 text-stone-600">
          Khi ẩn danh, chủ trọ và người xem không thấy tên bạn. Quản trị viên
          vẫn có thể xác minh tác giả. Tránh ghi số phòng, số điện thoại hoặc
          chi tiết có thể nhận diện bạn.
        </p>
        {!original && (
          <p>Bạn có thể sửa trong {reviewEditDays} ngày kể từ lúc đăng.</p>
        )}
        {(warning || save.error) && (
          <p role="alert" className="text-red-800">
            {warning || errorText(save.error)}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={primary}>
            {save.isPending
              ? "Đang lưu…"
              : original
                ? "Lưu thay đổi"
                : "Đăng đánh giá"}
          </button>
          <button
            type="button"
            className="px-3 py-2 underline"
            onClick={() => close("")}
          >
            Hủy
          </button>
        </div>
      </fieldset>
    </form>
  );
}
