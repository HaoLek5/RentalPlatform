"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Phone, RefreshCw } from "lucide-react";
import { ownerStatuses, ownerViewings, type OwnerViewing } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { ViewingCalendar } from "@/components/viewing-calendar";
import { ViewingActions } from "@/components/viewing-actions";
import { OwnerPage } from "../properties/owner-page";

const endpoint = "/owner/appointments";
const clock = (s: string) =>
  new Date(s).toLocaleTimeString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
const date = (s: string) =>
  new Date(s).toLocaleDateString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
const secondary =
  "rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold hover:bg-stone-50 disabled:opacity-50";
type Choice = {
  row: OwnerViewing;
  action: "CONFIRM" | "REJECT" | "COMPLETED" | "NO_SHOW";
};
function Inbox({ owner }: { owner: string }) {
  const [status, filter] = useState<OwnerViewing["status"]>("PENDING");
  const [page, go] = useState(1);
  const [choice, choose] = useState<Choice | null>(null);
  const [notice, notify] = useState("");
  const client = useQueryClient();
  const list = useQuery({
    queryKey: ["owner-appointments", owner, status, page],
    queryFn: async () =>
      ownerViewings.parse(
        await authenticated(endpoint + "?status=" + status + "&page=" + page),
      ),
    retry: false,
    refetchInterval: choice ? false : 30000,
  });
  const data = list.data;
  const decision = useMutation({
    mutationFn: ({ row, action }: Choice) =>
      authenticated(
        action === "COMPLETED" || action === "NO_SHOW"
          ? "/viewings/" + row.id + "/result"
          : endpoint + "/" + row.id,
        {
          method: "PATCH",
          data: { action, updatedAt: row.updatedAt },
        },
      ),
    onSuccess: (_, v) => {
      notify(
        (v.action === "CONFIRM"
          ? "Đã xác nhận"
          : v.action === "REJECT"
            ? "Đã từ chối"
            : "Đã ghi nhận “" + ownerStatuses[v.action] + "” cho") +
          " lịch của " +
          v.row.name +
          " lúc " +
          clock(v.row.startAt) +
          " ngày " +
          date(v.row.startAt) +
          ".",
      );
      if (page > 1 && data?.items.length === 1) go(page - 1);
    },
    onSettled: async () => {
      choose(null);
      void client.invalidateQueries({ queryKey: ["viewing-calendar"] });
      await client.invalidateQueries({
        queryKey: ["owner-appointments", owner],
      });
    },
  });
  const reset = () => {
    notify("");
    choose(null);
    decision.reset();
  };
  const busy = decision.isPending;
  return (
    <div className="grid min-w-0 gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Lịch xem phòng</h1>
          <p className="mt-1 text-sm text-stone-600">
            Giờ Việt Nam · Lịch chờ chưa giữ chỗ.
          </p>
        </div>
        <button
          className={secondary + " flex items-center gap-2"}
          disabled={busy || list.isFetching}
          onClick={() => {
            reset();
            void client.invalidateQueries({ queryKey: ["viewing-calendar"] });
            void list.refetch();
          }}
        >
          <RefreshCw size={16} />
          Tải lại
        </button>
      </header>
      <ViewingCalendar />
      <div className="flex flex-wrap gap-2">
        {(Object.keys(ownerStatuses) as OwnerViewing["status"][]).map((key) => (
          <button
            key={key}
            disabled={busy}
            aria-pressed={key === status}
            className={
              secondary +
              " aria-pressed:border-emerald-900 aria-pressed:bg-emerald-900 aria-pressed:text-white"
            }
            onClick={() => {
              reset();
              filter(key);
              go(1);
            }}
          >
            {ownerStatuses[key]}
          </button>
        ))}
      </div>
      {notice && (
        <p role="status" className="rounded-xl bg-emerald-100 p-3 break-words">
          {notice}
        </p>
      )}
      {decision.error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800">
          {errorText(decision.error)}
        </p>
      )}
      {list.error ? (
        <p role="alert">{errorText(list.error)}</p>
      ) : !data ? (
        <p>Đang tải lịch…</p>
      ) : (
        <>
          <h2 className="text-lg font-bold">
            {ownerStatuses[status]} · {data.total}
          </h2>
          {!data.items.length && (
            <p className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
              Không có lịch trong mục này.
            </p>
          )}
          {data.items.map((row) => (
            <article
              key={row.id}
              className="grid min-w-0 gap-4 rounded-2xl border border-stone-200 bg-white p-4 text-sm sm:p-6 lg:grid-cols-[190px_minmax(0,1fr)_auto]"
            >
              <div className="grid content-start gap-1">
                <strong className="flex items-center gap-2 text-base">
                  <CalendarClock size={18} />
                  {date(row.startAt)}
                </strong>
                <span className="text-xl font-bold text-emerald-800">
                  {clock(row.startAt)} – {clock(row.endAt)}
                </span>
                {row.deadline && (
                  <p className="text-xs text-amber-900">
                    Hạn trả lời {clock(row.deadline)} · {date(row.deadline)}
                  </p>
                )}
              </div>
              <div className="grid min-w-0 content-start gap-2 break-words">
                <h3 className="text-base font-bold">
                  {row.property} · {row.unit}
                </h3>
                <p className="text-stone-600">{row.title}</p>
                <div className="flex flex-wrap items-center gap-3">
                  <strong className="min-w-0">{row.name}</strong>
                  {row.phone && (
                    <a
                      className="flex items-center gap-1 underline"
                      href={"tel:" + row.phone}
                    >
                      <Phone size={15} />
                      {row.phone}
                    </a>
                  )}
                </div>
                {row.message && (
                  <p className="rounded-xl bg-stone-50 p-3 whitespace-pre-wrap">
                    {row.message}
                  </p>
                )}
              </div>
              {status === "PENDING" && row.change?.status !== "PENDING" && (
                <div className="flex flex-wrap content-start items-start gap-2 lg:max-w-64">
                  {choice?.row.id === row.id ? (
                    <>
                      <p className="w-full font-semibold">
                        {choice.action === "CONFIRM" ? "Xác nhận" : "Từ chối"}{" "}
                        lịch lúc {clock(row.startAt)} ngày {date(row.startAt)}?
                      </p>
                      <button
                        className="rounded-xl bg-emerald-900 px-4 py-2.5 font-semibold text-white disabled:opacity-50"
                        disabled={busy}
                        onClick={() => decision.mutate(choice)}
                      >
                        {choice.action === "CONFIRM"
                          ? "Đồng ý xác nhận"
                          : "Đồng ý từ chối"}
                      </button>
                      <button
                        className={secondary}
                        disabled={busy}
                        onClick={() => choose(null)}
                      >
                        Quay lại
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        className="rounded-xl bg-emerald-900 px-4 py-2.5 font-semibold text-white disabled:opacity-50"
                        disabled={busy}
                        onClick={() => {
                          reset();
                          choose({ row, action: "CONFIRM" });
                        }}
                      >
                        Xác nhận
                      </button>
                      <button
                        className={secondary + " text-red-800"}
                        disabled={busy}
                        onClick={() => {
                          reset();
                          choose({ row, action: "REJECT" });
                        }}
                      >
                        Từ chối
                      </button>
                    </>
                  )}
                </div>
              )}
              <div className="lg:col-span-3 min-w-0">
                {row.status === "CONFIRMED" &&
                  Date.parse(row.endAt) <= Date.parse(data.serverTime) && (
                    <div className="flex flex-wrap items-center gap-2">
                      {choice?.row.id === row.id ? (
                        <>
                          <p className="w-full">
                            Ghi nhận “
                            {choice.action === "COMPLETED"
                              ? "Đã xem phòng"
                              : "Không đến"}
                            ” cho {row.name}? Kết quả chỉ ghi một lần.
                          </p>
                          <button
                            className={secondary}
                            disabled={busy}
                            onClick={() => decision.mutate(choice)}
                          >
                            Lưu kết quả
                          </button>
                          <button
                            className={secondary}
                            disabled={busy}
                            onClick={() => choose(null)}
                          >
                            Quay lại
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            className={secondary}
                            disabled={busy}
                            onClick={() => {
                              reset();
                              choose({ row, action: "COMPLETED" });
                            }}
                          >
                            Ghi nhận đã xem
                          </button>
                          <button
                            className={secondary}
                            disabled={busy}
                            onClick={() => {
                              reset();
                              choose({ row, action: "NO_SHOW" });
                            }}
                          >
                            Ghi nhận không đến
                          </button>
                        </>
                      )}
                    </div>
                  )}
                <ViewingActions
                  key={row.updatedAt}
                  owner
                  row={row}
                  refresh={async (m) => {
                    reset();
                    notify(m);
                    void client.invalidateQueries({
                      queryKey: ["viewing-calendar"],
                    });
                    await list.refetch();
                  }}
                />
              </div>
            </article>
          ))}
          {(page > 1 || data.total > data.limit) && (
            <div className="flex items-center justify-between">
              <button
                className={secondary}
                disabled={busy || page === 1}
                onClick={() => {
                  reset();
                  go(page - 1);
                }}
              >
                Trang trước
              </button>
              {page}
              <button
                className={secondary}
                disabled={busy || page * data.limit >= data.total}
                onClick={() => {
                  reset();
                  go(page + 1);
                }}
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
export default function Appointments() {
  return <OwnerPage>{(id) => <Inbox owner={id} key={id} />}</OwnerPage>;
}
