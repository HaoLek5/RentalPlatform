"use client";
import { useState } from "react";
import Link from "next/link";
import { NoticeBell } from "@/components/notice-bell";
import { Address, ViewingCalendar } from "@/components/viewing-calendar";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { myViewings, ownerStatuses } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { stamp, ViewingActions } from "@/components/viewing-actions";
export default function Viewings() {
  const client = useQueryClient();
  const [page, go] = useState(1);
  const [notice, notify] = useState("");
  const q = useQuery({
    queryKey: ["my-viewings", page],
    queryFn: async () =>
      myViewings.parse(await authenticated("/viewings?page=" + page)),
    retry: false,
    gcTime: 0,
    refetchInterval: 30000,
  });
  const data = q.data;
  return (
    <main className="mx-auto grid max-w-3xl gap-5 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Lịch xem của tôi</h1>
        {data && !q.error && <NoticeBell />}
        <Link href="/" className="underline">
          Trang chủ
        </Link>
      </header>
      {data && !q.error && <ViewingCalendar />}
      <div className="flex justify-between text-sm">
        <p>Giờ Việt Nam · 30 phút mỗi lượt</p>
        <button
          className="underline"
          onClick={() => {
            void client.invalidateQueries({ queryKey: ["viewing-calendar"] });
            void q.refetch();
          }}
        >
          Tải lại
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {q.error ? (
        <p role="alert">
          {errorText(q.error)}{" "}
          <Link className="underline" href="/login">
            Đăng nhập
          </Link>
        </p>
      ) : !data ? (
        <p>Đang tải…</p>
      ) : (
        <>
          {!data.total && <p>Bạn chưa gửi yêu cầu xem phòng.</p>}
          {data.items.map((row) => (
            <article
              className="grid min-w-0 gap-3 rounded-2xl border border-stone-200 bg-white p-5"
              key={row.id}
            >
              <div className="flex flex-wrap justify-between gap-2">
                <h2 className="min-w-0 break-words font-bold">{row.title}</h2>
                <strong className="text-emerald-800">
                  {ownerStatuses[row.status]}
                </strong>
              </div>
              <p>{stamp(row.startAt)}</p>
              {row.deadline && (
                <p className="text-sm">Hạn phản hồi {stamp(row.deadline)}</p>
              )}
              {row.message && (
                <p className="break-words text-sm">{row.message}</p>
              )}
              {row.status === "CONFIRMED" && (
                <Address key={"address" + row.updatedAt} id={row.id} />
              )}
              <ViewingActions
                key={row.updatedAt}
                row={row}
                refresh={async (m) => {
                  notify(m);
                  void client.invalidateQueries({
                    queryKey: ["viewing-calendar"],
                  });
                  await q.refetch();
                }}
              />
            </article>
          ))}
          {data.total > data.limit && (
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
    </main>
  );
}
