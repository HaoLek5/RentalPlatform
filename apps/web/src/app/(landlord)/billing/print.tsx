import { useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { QRCodeSVG } from "qrcode.react";
import { vietQR, type InvoiceView } from "@rent/shared";
import { secondary, vnd } from "../properties/labels";
const date = (s: string) => s.split("-").reverse().join("/");
function Payment({ i }: { i: InvoiceView }) {
  const b = i.bank,
    ref = i.paymentReference;
  if (i.payments.remaining === "0")
    return (
      <p>
        {i.totalAmount === "0"
          ? "Không phát sinh số tiền phải thu."
          : "Đã thanh toán đủ."}
      </p>
    );
  if (!b || !ref)
    return <p>Hóa đơn phát hành không kèm tài khoản chuyển khoản.</p>;
  const qr = vietQR(b, i.payments.remaining, ref);
  return (
    <div className="flex flex-wrap items-center gap-4 break-inside-avoid">
      {qr && (
        <QRCodeSVG
          value={qr}
          size={196}
          level="M"
          marginSize={4}
          title="VietQR chuyển khoản"
        />
      )}
      <div className="grid min-w-0 flex-1 gap-1 break-words">
        <strong>
          {b.bankName} · {b.accountNumber}
        </strong>
        <span>{b.accountHolder}</span>
        <span>Nội dung chuyển khoản</span>
        <strong className="break-all">{ref}</strong>
        {!qr && <p>Không thể tạo QR cho dữ liệu này.</p>}
        <p className="text-xs">
          Đối chiếu người nhận và số tiền trên ứng dụng ngân hàng trước khi xác
          nhận.
        </p>
      </div>
    </div>
  );
}
export function PrintInvoice({
  i,
  period,
}: {
  i: InvoiceView;
  period: string;
}) {
  const [printing, set] = useState(false);
  return (
    <div className="grid gap-3 border-t p-5">
      <Payment i={i} />
      <button
        className={secondary}
        onClick={() => {
          flushSync(() => set(true));
          try {
            window.print();
          } finally {
            set(false);
          }
        }}
      >
        In hóa đơn / Lưu PDF
      </button>
      {printing &&
        createPortal(
          <main className="invoice-paper hidden text-sm text-black">
            <header className="mb-6 border-b pb-4">
              <h1 className="text-2xl font-bold">
                Hóa đơn tiền thuê · {period}
              </h1>
              <p>
                {i.code} · Phát hành{" "}
                {i.issuedAt &&
                  new Date(i.issuedAt).toLocaleDateString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}
              </p>
              <p className="mt-3">
                {i.propertyName} · {i.address}
              </p>
              <p>
                Phòng {i.room} · {i.contractCode} · {i.payer}
              </p>
            </header>
            <table className="w-full text-right">
              <thead>
                <tr>
                  <th className="text-left">Khoản thu · đến trước ngày cuối</th>
                  <th>Số lượng</th>
                  <th>Đơn giá</th>
                  <th>Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                {i.lines.map((l, n) => (
                  <tr key={n} className="break-inside-avoid border-b">
                    <td className="py-2 text-left">
                      {l.name}
                      <br />
                      <small>
                        {date(l.periodStart)} – {date(l.periodEnd)}{" "}
                        {l.startReadingId &&
                          " · " +
                            l.calculationSnapshot.initial +
                            " → " +
                            l.calculationSnapshot.final}
                      </small>
                    </td>
                    <td>
                      {l.quantity} {l.unitLabel}
                    </td>
                    <td>{l.unitPrice}</td>
                    <td>{vnd(l.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <footer className="break-inside-avoid">
              <p className="my-5 flex justify-between">
                Hạn {date(i.dueDate)}{" "}
                <strong className="text-lg">
                  Tổng hóa đơn gốc · {vnd(i.totalAmount)}
                </strong>
              </p>
              <p>
                {i.payments.credit && i.payments.credit !== "0" && (
                  <span className="block">
                    Điều chỉnh giảm {vnd(i.payments.credit)} · Đã hoàn{" "}
                    {vnd(i.payments.refunded ?? "0")}
                  </span>
                )}
                Đã thanh toán {vnd(i.payments.paid)} · Còn phải thu{" "}
                {vnd(i.payments.remaining)}
              </p>
              <Payment i={i} />
            </footer>
          </main>,
          document.body,
        )}
    </div>
  );
}
