"use client";
import { useState } from "react";
import { createPortal, flushSync } from "react-dom";
import type { SettlementView } from "@rent/shared";
import { Button } from "@/components/ui/button";
import { vnd, secondary } from "@/app/(landlord)/properties/labels";

const date = (v: string) => v.split("-").reverse().join("/");
const time = (v: string) =>
  new Date(v).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
export function Liquidation({
  s,
  tenant,
  confirm,
}: {
  s: SettlementView;
  tenant: boolean;
  confirm: () => void;
}) {
  const [printing, setPrinting] = useState(false);
  const r = s.liquidation;
  if (!r) return null;
  const p = s.plan;
  const offset = p.bills.reduce((sum, b) => sum + BigInt(b.offset), 0n);
  const record = (
    <article className="grid min-w-0 gap-3 break-words text-sm">
      <header className="border-b pb-3">
        <h2 className="text-lg font-bold">
          {r.finalizedAt
            ? "Biên bản thanh lý hợp đồng"
            : "Đối chiếu trước khi thanh lý"}
        </h2>
        <p>
          Hợp đồng {s.code} · {r.property} · Phòng {r.room}
        </p>
        <p>{r.address}</p>
      </header>
      <div>
        <p>Chủ trọ · {r.landlord || "Chưa ghi tên"}</p>
        <p>Đại diện người thuê · {r.representative || "Chưa ghi tên"}</p>
        <p>
          Nhận phòng {date(r.start)} · Trả phòng {date(r.end)}
        </p>
        {r.reason && <p>Lý do · {r.reason}</p>}
        {r.inspection && (
          <p className="whitespace-pre-wrap">Hiện trạng · {r.inspection}</p>
        )}
      </div>
      <div className="border-y py-3">
        <h3 className="font-bold">
          Quyết toán {s.appliedAt && time(s.appliedAt)}
        </h3>
        <p>
          {s.exception
            ? "Chủ trọ đã ghi nhận ngoại lệ có căn cứ."
            : "Đại diện người thuê đã đồng ý quyết toán."}
        </p>
        {p.bills.map((b) => (
          <div
            key={b.id}
            className="break-inside-avoid border-b border-dotted py-2"
          >
            <strong>
              {b.period} · {b.code}
            </strong>
            <p>
              Nợ trước bù trừ {vnd(b.debt)} · Trừ cọc {vnd(b.offset)}
            </p>
            {b.credit !== "0" && (
              <p>
                Giảm {vnd(b.credit)} · Hoàn thu thừa {vnd(b.refund)}
              </p>
            )}
          </div>
        ))}
        <p className="mt-2">
          Cọc đã giữ {vnd(p.deposit)} · Đã bù nợ {vnd(String(offset))}
        </p>
        {p.repairs?.map((r) => (
          <p key={r.id}>
            {r.name} · Trừ cọc {vnd(r.amount)}
          </p>
        ))}
        {p.cost && (
          <p>
            Chi phí {vnd(p.cost.amount)} · {p.cost.reason} · {p.cost.evidence}
          </p>
        )}
        <p>
          Hoàn cọc {vnd(p.returnDeposit)} · Tổng đã hoàn {vnd(p.refund)}{" "}
          {s.method === "CASH"
            ? "bằng tiền mặt"
            : s.method
              ? "bằng chuyển khoản"
              : ""}
        </p>
        {p.outstanding !== "0" && (
          <p>Nợ tại thời điểm quyết toán {vnd(p.outstanding)}</p>
        )}
      </div>
      <div className="break-inside-avoid font-semibold">
        <p>
          Công nợ {vnd(r.debt)} · Cọc còn giữ {vnd(r.balance)}
        </p>
        {r.finalizedAt && (
          <>
            <p>
              Chủ trọ xác nhận thanh lý lúc {time(r.finalizedAt)} (giờ Việt
              Nam).
            </p>
            <div className="mt-8 hidden grid-cols-2 text-center print:grid">
              <p>Chủ trọ</p>
              <p>Đại diện người thuê</p>
            </div>
          </>
        )}
      </div>
    </article>
  );
  if (r.finalizedAt)
    return (
      <div className="grid min-w-0 gap-4">
        {record}
        <button
          type="button"
          className={secondary}
          onClick={() => {
            flushSync(() => setPrinting(true));
            try {
              window.print();
            } finally {
              setPrinting(false);
            }
          }}
        >
          In biên bản / Lưu PDF
        </button>
        {printing &&
          createPortal(
            <main className="invoice-paper hidden text-black">{record}</main>,
            document.body,
          )}
      </div>
    );
  return (
    <div className="grid min-w-0 gap-3 border-t pt-3">
      <strong>
        Công nợ hiện tại {vnd(r.debt)} · Cọc còn giữ {vnd(r.balance)}
      </strong>
      {!s.blockers.length &&
        (tenant ? (
          <p>Đang chờ chủ trọ xác nhận thanh lý.</p>
        ) : (
          <details>
            <summary className="cursor-pointer font-bold">
              Kiểm tra và thanh lý hợp đồng
            </summary>
            <div className="my-4">{record}</div>
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                confirm();
              }}
            >
              <label>
                <input type="checkbox" required /> Tôi đã đối chiếu biên bản và
                đồng ý khóa hồ sơ. Thao tác này không thể hoàn tác.
              </label>
              <Button>Xác nhận thanh lý</Button>
            </form>
          </details>
        ))}
    </div>
  );
}
