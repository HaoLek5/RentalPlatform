"use client";
import { useState } from "react";
import {
  viewingSlots,
  type ViewingSummary,
  type ViewingAction,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
export const stamp = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
const labels = {
  PROPOSE: "Đề xuất giờ khác",
  CANCEL: "Hủy lịch",
  WITHDRAW: "Rút đề xuất",
  ACCEPT: "Đồng ý đổi giờ",
  DECLINE: "Từ chối đổi giờ",
};
const states = {
  ACCEPTED: "Đã chấp nhận giờ mới",
  REJECTED: "Đề xuất đã bị từ chối",
  CANCELLED: "Đề xuất đã hủy",
  EXPIRED: "Đề xuất đã hết hạn",
  PENDING: "Đề xuất đang chờ",
};
const button =
  "rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-stone-50 disabled:opacity-50";
type Item = Omit<ViewingSummary, "slug" | "title">;
export function ViewingActions({
  row,
  owner = false,
  refresh,
}: {
  row: Item & { guest?: boolean };
  owner?: boolean;
  refresh: (message: string) => Promise<void>;
}) {
  const [mode, choose] = useState<keyof typeof labels | null>(null);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [date, pick] = useState("");
  const slots =
    mode === "PROPOSE"
      ? viewingSlots(Date.now()).filter((s) => s.startAt !== row.startAt)
      : [];
  const days = [...new Set(slots.map((s) => s.day))];
  const selected = days.includes(date) ? date : days[0];
  const c = row.change;
  const pending = c?.status === "PENDING";
  const active =
    ["PENDING", "CONFIRMED"].includes(row.status) &&
    Date.parse(row.startAt) > Date.now();
  async function send(values: FormData) {
    if (!mode || busy) return;
    const reason = String(values.get("reason") ?? "").trim();
    const updatedAt = row.updatedAt;
    if (mode === "CANCEL" && !reason) {
      warn("Cần nhập lý do hủy lịch.");
      return;
    }
    const data: ViewingAction =
      mode === "PROPOSE"
        ? {
            action: mode,
            updatedAt,
            startAt: String(values.get("newTime")),
            reason,
          }
        : mode === "CANCEL"
          ? { action: mode, updatedAt, reason }
          : { action: mode, updatedAt, proposalId: c!.id };
    wait(true);
    warn("");
    try {
      await authenticated("/viewings/" + row.id, { method: "PATCH", data });
      choose(null);
      await refresh(
        {
          PROPOSE: "Đã gửi đề xuất đổi giờ.",
          CANCEL: "Đã hủy lịch.",
          ACCEPT: "Đã xác nhận giờ mới.",
          WITHDRAW: "Đã rút đề xuất.",
          DECLINE: "Đã từ chối đề xuất.",
        }[mode],
      );
    } catch (e) {
      warn(errorText(e));
    } finally {
      wait(false);
    }
  }
  const option = (m: keyof typeof labels) => (
    <button
      type="button"
      className={button + (m === "CANCEL" ? " text-red-800" : "")}
      onClick={() => {
        warn("");
        choose(m);
      }}
    >
      {labels[m]}
    </button>
  );
  return (
    <div className="grid min-w-0 gap-3 text-sm break-words">
      {row.cancellationReason && <p>Lý do hủy · {row.cancellationReason}</p>}
      {c && (
        <div className="grid gap-1 rounded-xl bg-amber-50 p-3 text-amber-950">
          <strong>
            {states[c.status]} · {stamp(c.startAt)}
          </strong>
          {c.reason && <p>{c.reason}</p>}
          {pending && (
            <>
              <p>
                {c.byMe ? "Đang chờ bên kia trả lời." : "Bạn có đề xuất mới."}{" "}
                Hạn phản hồi {stamp(c.deadline)}.
              </p>
              <p>
                {row.status === "CONFIRMED"
                  ? "Giờ cũ vẫn có hiệu lực đến khi cả hai đồng ý."
                  : "Đồng ý sẽ xác nhận lịch theo giờ mới."}
              </p>
            </>
          )}
        </div>
      )}
      {active && !mode && (
        <div className="flex flex-wrap gap-2">
          {pending ? (
            c.byMe ? (
              option("WITHDRAW")
            ) : (
              <>
                {option("ACCEPT")}
                {option("DECLINE")}
              </>
            )
          ) : (
            !row.guest &&
            (owner || row.status === "CONFIRMED") &&
            option("PROPOSE")
          )}
          {option("CANCEL")}
        </div>
      )}
      {active && mode && (
        <form
          className="grid min-w-0 gap-3 rounded-xl border border-stone-200 bg-white p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send(new FormData(e.currentTarget));
          }}
        >
          <strong>
            {labels[mode]} ·{" "}
            {stamp(mode === "ACCEPT" ? c!.startAt : row.startAt)}
          </strong>
          {mode === "PROPOSE" && (
            <>
              <p>
                Giờ Việt Nam · Mỗi lượt 30 phút, đặt trước từ 2 giờ đến 14 ngày.
              </p>
              <label>
                Ngày mới
                <select
                  name="newDay"
                  className={button + " mt-1 w-full"}
                  value={selected}
                  onChange={(e) => pick(e.target.value)}
                >
                  {days.map((d) => (
                    <option key={d} value={d}>
                      {d.split("-").reverse().join("/")}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Giờ mới
                <select
                  name="newTime"
                  key={selected}
                  className={button + " mt-1 w-full"}
                  required
                  defaultValue=""
                >
                  <option disabled value="">
                    Chọn giờ
                  </option>
                  {slots
                    .filter((s) => s.day === selected)
                    .map((s) => (
                      <option key={s.startAt} value={s.startAt}>
                        {s.time}
                      </option>
                    ))}
                </select>
              </label>
            </>
          )}
          {(mode === "PROPOSE" || mode === "CANCEL") && (
            <label>
              {mode === "CANCEL"
                ? "Lý do hủy (bắt buộc)"
                : "Lý do đổi giờ (tùy chọn)"}
              <textarea
                name="reason"
                className="mt-1 block w-full rounded-lg border p-2"
                required={mode === "CANCEL"}
                maxLength={500}
              />
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              className="rounded-lg bg-emerald-900 px-3 py-2 font-semibold text-white"
              disabled={busy}
            >
              {mode === "PROPOSE"
                ? "Gửi đề xuất"
                : mode === "CANCEL"
                  ? "Xác nhận hủy lịch"
                  : "Xác nhận phản hồi"}
            </button>
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() => {
                choose(null);
                warn("");
              }}
            >
              Quay lại
            </button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
