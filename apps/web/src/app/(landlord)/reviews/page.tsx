"use client";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Star, MessageSquare } from "lucide-react";
import {
  receivedReviews,
  reviewTextLimit,
  type ReceivedReview,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { ReportReview } from "@/components/report-review";
import { OwnerPage } from "../properties/owner-page";

const button =
  "rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-stone-50 disabled:opacity-50";
function Reply({
  item,
  refresh,
}: {
  item: ReceivedReview;
  refresh: () => Promise<void>;
}) {
  const [draft, set] = useState<{ reply: string; updatedAt: string } | null>(
    null,
  );
  const [notice, notify] = useState("");
  const save = useMutation({
    mutationFn: (data: { reply: string; updatedAt: string }) =>
      authenticated("/reviews/" + item.id + "/reply", {
        method: "PATCH",
        data,
      }),
    onSuccess: async () => {
      set(null);
      notify("Đã lưu phản hồi.");
      await refresh();
    },
    onError: async () => {
      await refresh();
    },
  });
  return (
    <article className="grid min-w-0 gap-3 rounded-2xl border border-stone-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="min-w-0 break-words font-bold">{item.propertyName}</h2>
        <span className="inline-flex items-center gap-1 text-sm font-semibold">
          <Star size={16} className="fill-amber-400 text-amber-600" />
          {item.overallRating}/5
        </span>
      </div>
      <p className="break-words text-sm text-stone-600">{item.author}</p>
      <p className="whitespace-pre-wrap break-words">
        {item.content ?? "Chỉ chấm sao"}
      </p>
      {item.landlordReply && (
        <div className="rounded-xl bg-emerald-50 p-3 text-sm">
          <strong>Phản hồi của bạn</strong>
          <p className="mt-1 whitespace-pre-wrap break-words">
            {item.landlordReply}
          </p>
        </div>
      )}
      {notice && (
        <p role="status" className="text-sm text-emerald-900">
          {notice}
        </p>
      )}
      {draft ? (
        <form
          className="grid min-w-0 gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.reply.trim() && !save.isPending) save.mutate(draft);
          }}
        >
          <label className="grid min-w-0 gap-2 text-sm font-semibold">
            Phản hồi công khai
            <textarea
              name="reply"
              rows={4}
              maxLength={reviewTextLimit}
              disabled={save.isPending}
              required
              className="w-full min-w-0 rounded-xl border p-3 font-normal"
              value={draft.reply}
              onChange={(e) => set({ ...draft, reply: e.target.value })}
            />
          </label>
          <p className="text-xs text-stone-600">
            Không nêu tên người thuê, số phòng, hợp đồng hoặc thông tin liên hệ.
          </p>
          {save.error && <p role="alert">{errorText(save.error)}</p>}
          <div className="flex flex-wrap gap-3">
            <button
              disabled={
                save.isPending ||
                !draft.reply.trim() ||
                draft.updatedAt !== item.updatedAt
              }
              className="rounded-xl bg-emerald-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Lưu phản hồi
            </button>
            <button
              className={button}
              type="button"
              disabled={save.isPending}
              onClick={() => set(null)}
            >
              Hủy
            </button>
          </div>
          {draft.updatedAt !== item.updatedAt && (
            <p role="alert">
              Đánh giá đã thay đổi. Hãy hủy bản nháp rồi mở lại.
            </p>
          )}
        </form>
      ) : (
        <button
          className={
            button + " inline-flex items-center gap-2 justify-self-start"
          }
          onClick={() => {
            notify("");
            save.reset();
            set({ updatedAt: item.updatedAt, reply: item.landlordReply ?? "" });
          }}
        >
          <MessageSquare size={16} />
          {item.landlordReply ? "Sửa phản hồi" : "Phản hồi"}
        </button>
      )}
      <ReportReview id={item.id} />
    </article>
  );
}
function Inbox({ owner }: { owner: string }) {
  const [page, go] = useState(1);
  const q = useQuery({
    queryKey: ["received-reviews", owner, page],
    queryFn: async () =>
      receivedReviews.parse(
        await authenticated("/reviews/received?page=" + page),
      ),
    retry: false,
    gcTime: 0,
    refetchInterval: 60000,
  });
  const refresh = async () => {
    await q.refetch();
  };
  const data = q.data;
  return (
    <div className="mx-auto grid min-w-0 max-w-3xl gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Đánh giá của cư dân</h1>
        <button className={button} onClick={refresh} disabled={q.isFetching}>
          Tải lại
        </button>
      </header>
      <p className="text-sm text-stone-600">
        Mỗi đánh giá có một phản hồi công khai. Bạn có thể sửa sau khi đăng.
      </p>
      {q.error ? (
        <p role="alert">{errorText(q.error)}</p>
      ) : !data ? (
        <p>Đang tải…</p>
      ) : (
        <>
          {!data.items.length && (
            <p>Chưa có đánh giá công khai trên trang này.</p>
          )}
          {data.items.map((item) => (
            <Reply key={item.id} item={item} refresh={refresh} />
          ))}
          {(data.total > data.limit || page > 1) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                className={button}
                disabled={page === 1}
                onClick={() => go(page - 1)}
              >
                Trang trước
              </button>
              Trang {page}
              <button
                className={button}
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
export default function Reviews() {
  return <OwnerPage>{(id) => <Inbox owner={id} key={id} />}</OwnerPage>;
}
