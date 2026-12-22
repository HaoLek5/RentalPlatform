"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import axios from "axios";
import { CalendarClock, X } from "lucide-react";
import {
  viewingState,
  viewingSlots,
  viewingReceipt,
  type ViewingState,
} from "@rent/shared";
import {
  api,
  authenticated,
  errorText,
  SessionExpired,
  syncEvent,
  tabChannel,
} from "@/lib/session";

const button =
  "flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#ae5021] px-4 py-3 font-semibold text-white hover:bg-[#8b411c] disabled:opacity-60";
const field =
  "mt-1 block min-w-0 w-full rounded-xl border border-stone-300 bg-white px-3 py-3";
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

export function Booking({ slug, title }: { slug: string; title: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, set] = useState<ViewingState | null>(null);
  const [busy, wait] = useState(false);
  const [login, askLogin] = useState(false);
  const [error, warn] = useState("");
  const [date, choose] = useState("");
  const [message, write] = useState("");
  const url = "/appointments/" + encodeURIComponent(slug);
  const current = data?.current;
  useEffect(() => {
    const clear = () => {
      set(null);
      write("");
      warn("");
    };
    const channel = tabChannel();
    channel?.addEventListener("message", clear);
    window.addEventListener(syncEvent, clear);
    window.addEventListener("pagehide", clear);
    return () => {
      channel?.removeEventListener("message", clear);
      window.removeEventListener(syncEvent, clear);
      window.removeEventListener("pagehide", clear);
    };
  }, []);
  async function refresh() {
    wait(true);
    warn("");
    askLogin(false);
    try {
      const state = viewingState.parse(await authenticated(url));
      set(state);
      const slots = viewingSlots(Date.parse(state.serverTime));
      choose((old) => (slots.some((s) => s.day === old) ? old : slots[0].day));
    } catch (e) {
      set(null);
      if (e instanceof SessionExpired) askLogin(true);
      else warn(errorText(e));
    } finally {
      wait(false);
    }
  }
  async function submit(startAt: string) {
    wait(true);
    warn("");
    try {
      const receipt = viewingReceipt.parse(
        await authenticated(url, {
          method: "POST",
          data: { startAt, message },
        }),
      );
      set((old) => (old ? { ...old, current: receipt } : null));
      write("");
    } catch (e) {
      if (e instanceof SessionExpired) askLogin(true);
      else if (
        axios.isAxiosError(e) &&
        [400, 409].includes(e.response?.status ?? 0)
      ) {
        await refresh();
        if (e.response?.data?.error?.reason !== "ACTIVE_APPOINTMENT")
          warn(errorText(e));
      } else {
        set(null);
        warn(errorText(e));
      }
    } finally {
      wait(false);
    }
  }
  const slots = data ? viewingSlots(Date.parse(data.serverTime)) : [];
  const days = [...new Set(slots.map((s) => s.day))];
  return (
    <>
      <button
        type="button"
        className={button}
        disabled={busy}
        onClick={() => {
          ref.current?.showModal();
          void refresh();
        }}
      >
        <CalendarClock size={18} />
        {current ? "Xem lịch đã gửi" : "Đặt lịch xem phòng"}
      </button>
      <dialog
        ref={ref}
        aria-labelledby="booking-title"
        className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,460px)] overflow-y-auto rounded-2xl bg-white p-5 text-[#163b36] shadow-xl backdrop:bg-black/45"
      >
        <div className="grid min-w-0 gap-4 text-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 id="booking-title" className="text-xl font-bold">
              Đặt lịch xem phòng
            </h2>
            <button
              aria-label="Đóng lịch hẹn"
              type="button"
              className="p-2"
              onClick={() => ref.current?.close()}
            >
              <X size={20} />
            </button>
          </div>
          <p className="break-words font-semibold">{title}</p>
          {error && (
            <p role="alert" className="text-red-800">
              {error}
            </p>
          )}
          {!current && data?.rejectedStart && (
            <p
              role="status"
              className="rounded-xl bg-amber-50 p-3 text-amber-950"
            >
              Chủ trọ đã từ chối lịch lúc {time(data.rejectedStart)} ngày{" "}
              {day(data.rejectedStart)}. Bạn có thể đề xuất giờ khác.
            </p>
          )}
          {busy && !data ? (
            <p role="status">Đang kiểm tra lịch…</p>
          ) : login ? (
            <GuestBooking slug={slug} />
          ) : !data ? (
            <button
              type="button"
              className="underline"
              onClick={() => void refresh()}
            >
              Kiểm tra lại
            </button>
          ) : current ? (
            <div className="grid gap-3 rounded-xl bg-emerald-50 p-4">
              <strong role="status">
                {current.status === "PENDING"
                  ? "Đang chờ chủ trọ xác nhận"
                  : "Lịch đã được xác nhận"}
              </strong>
              <p>
                {day(current.startAt)} · {time(current.startAt)} –{" "}
                {time(current.endAt)} (giờ Việt Nam)
              </p>
              {current.change?.status === "PENDING" && (
                <p>
                  Đề xuất giờ mới · {time(current.change.startAt)} ngày{" "}
                  {day(current.change.startAt)}
                </p>
              )}
              <Link className="underline font-semibold" href="/my-viewings">
                Quản lý lịch xem của tôi
              </Link>
              {current.message && (
                <p className="whitespace-pre-wrap break-words">
                  {current.message}
                </p>
              )}
              {current.deadline && (
                <p>
                  Yêu cầu chưa giữ chỗ và sẽ hết hạn lúc{" "}
                  {time(current.deadline)} ngày {day(current.deadline)} nếu chưa
                  được xác nhận.
                </p>
              )}
              <button
                type="button"
                disabled={busy}
                className="underline"
                onClick={() => void refresh()}
              >
                Cập nhật trạng thái
              </button>
            </div>
          ) : !data.hasPhone ? (
            <>
              <p>
                Hãy bổ sung số điện thoại trong hồ sơ để chủ trọ có thể liên hệ.
              </p>
              <Link href="/account" className={button}>
                Cập nhật hồ sơ
              </Link>
            </>
          ) : (
            <form
              className="grid min-w-0 gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (!busy)
                  void submit(
                    String(new FormData(e.currentTarget).get("startAt")),
                  );
              }}
            >
              <p>
                Thời lượng 30 phút, theo giờ Việt Nam. Chọn giờ trước ít nhất 2
                giờ và tối đa 14 ngày.
              </p>
              <label>
                Ngày xem
                <select
                  name="viewDay"
                  className={field}
                  value={date}
                  onChange={(e) => choose(e.target.value)}
                >
                  {days.map((d) => (
                    <option key={d} value={d}>
                      {d.split("-").reverse().join("/")}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Giờ bắt đầu
                <select
                  key={date}
                  name="startAt"
                  className={field}
                  required
                  defaultValue=""
                >
                  <option value="" disabled>
                    Chọn giờ
                  </option>
                  {slots
                    .filter((s) => s.day === date)
                    .map((s) => (
                      <option key={s.startAt} value={s.startAt}>
                        {s.time}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Lời nhắn (không bắt buộc)
                <textarea
                  className={field}
                  name="message"
                  maxLength={500}
                  rows={3}
                  value={message}
                  onChange={(e) => write(e.target.value)}
                />
              </label>
              <p className="text-xs text-stone-600">
                Chủ trọ cần xác nhận trước khi bạn đến xem. Yêu cầu hết hạn sau
                24 giờ hoặc khi đến giờ hẹn, tùy mốc nào đến trước.
              </p>
              <button disabled={busy} className={button}>
                {busy ? "Đang gửi…" : "Gửi yêu cầu xem phòng"}
              </button>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}

function GuestBooking({ slug }: { slug: string }) {
  const [slots] = useState(() => viewingSlots(Date.now()));
  const [date, pick] = useState(slots[0].day);
  const [id, save] = useState("");
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  if (id)
    return (
      <div role="status" className="grid gap-3 rounded-xl bg-emerald-50 p-4">
        <strong>Đang chờ chủ trọ xác nhận</strong>
        <p>Lưu mã lịch để tra cứu cùng số điện thoại của bạn.</p>
        <code className="select-all break-all">{id}</code>
        <Link className={button} href={"/tra-lich#" + id}>
          Tra lịch xem phòng
        </Link>
      </div>
    );
  return (
    <form
      className="grid min-w-0 gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const data = Object.fromEntries(new FormData(e.currentTarget));
        wait(true);
        warn("");
        try {
          const result = await api.post(
            "/guest-viewings/" + encodeURIComponent(slug),
            data,
          );
          save(viewingReceipt.parse(result.data.data).id);
        } catch (e) {
          warn(errorText(e));
        } finally {
          wait(false);
        }
      }}
    >
      <label>
        Họ và tên
        <input
          autoComplete="name"
          className={field}
          name="guestName"
          required
          minLength={2}
          maxLength={100}
        />
      </label>
      <label>
        Số điện thoại
        <input
          type="tel"
          autoComplete="tel"
          className={field}
          name="guestPhone"
          required
          maxLength={25}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label>
          Ngày xem
          <select
            className={field}
            value={date}
            onChange={(e) => pick(e.target.value)}
          >
            {[...new Set(slots.map((s) => s.day))].map((d) => (
              <option key={d} value={d}>
                {d.split("-").reverse().join("/")}
              </option>
            ))}
          </select>
        </label>
        <label>
          Giờ Việt Nam
          <select className={field} key={date} name="startAt">
            {slots
              .filter((s) => s.day === date)
              .map((s) => (
                <option key={s.startAt} value={s.startAt}>
                  {s.time}
                </option>
              ))}
          </select>
        </label>
      </div>
      <label>
        Lời nhắn (tùy chọn)
        <textarea name="message" maxLength={500} className={field} />
      </label>
      <p>
        Chủ trọ sẽ nhận thông tin liên hệ của bạn. Địa chỉ cụ thể hiện khi chủ
        trọ xác nhận.
      </p>
      {error && (
        <p role="alert" className="text-red-800">
          {error}
        </p>
      )}
      <button className={button} disabled={busy}>
        Gửi yêu cầu xem phòng
      </button>
      <Link
        className="text-center underline"
        href={"/login?listing=" + encodeURIComponent(slug)}
      >
        Đặt bằng tài khoản
      </Link>
    </form>
  );
}
