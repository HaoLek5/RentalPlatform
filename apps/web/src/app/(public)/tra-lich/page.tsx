"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api, errorText } from "@/lib/session";
const labels: Record<string, string> = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  EXPIRED: "Hết hạn",
  CANCELLED: "Đã hủy",
  REJECTED: "Đã từ chối",
  COMPLETED: "Đã xem phòng",
  NO_SHOW: "Vắng mặt",
};
export default function Lookup() {
  const [id, set] = useState("");
  const [result, show] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    set(location.hash.slice(1));
  }, []);
  return (
    <main className="mx-auto grid max-w-md gap-6 px-5 py-12 text-emerald-950">
      <Link href="/" className="underline">
        Trang chủ
      </Link>
      <h1 className="text-3xl font-bold">Tra lịch xem phòng</h1>
      <form
        className="grid gap-5"
        onChange={() => show("")}
        onSubmit={async (e) => {
          e.preventDefault();
          const guestPhone = new FormData(e.currentTarget).get("guestPhone");
          wait(true);
          show("");
          try {
            const {
              data: { data },
            } = await api.post(
              "/guest-viewings/receipt/" + encodeURIComponent(id.trim()),
              { guestPhone },
            );
            show(
              [
                labels[data.status],
                new Date(data.startAt).toLocaleString("vi-VN", {
                  timeZone: "Asia/Ho_Chi_Minh",
                }) + " (giờ Việt Nam)",
                data.address,
              ]
                .filter(Boolean)
                .join(" · "),
            );
          } catch (e) {
            show(errorText(e));
          } finally {
            wait(false);
          }
        }}
      >
        <label>
          Mã lịch
          <input
            className="mt-2 w-full rounded-xl border p-3"
            required
            value={id}
            onChange={(e) => set(e.target.value)}
            maxLength={36}
          />
        </label>
        <label>
          Số điện thoại
          <input
            className="mt-2 w-full rounded-xl border p-3"
            name="guestPhone"
            type="tel"
            required
            maxLength={25}
          />
        </label>
        <button
          disabled={busy}
          className="rounded-xl bg-emerald-900 p-3 font-semibold text-white"
        >
          Tra cứu
        </button>
      </form>
      <p role="status" className="break-words">
        {result}
      </p>
    </main>
  );
}
