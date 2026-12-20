"use client";
import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { invoiceView, imageLimit, type InvoiceView } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { field, secondary, vnd } from "@/app/(landlord)/properties/labels";
import { Detail } from "@/app/(landlord)/billing/detail";
import { PrintInvoice } from "@/app/(landlord)/billing/print";

const statuses = {
  PENDING: "Chờ đối chiếu",
  APPROVED: "Đã xác nhận",
  REJECTED: "Đã từ chối",
  CANCELLED: "Đã hủy",
};
function Proof({ id }: { id: string }) {
  const [url, set] = useState("");
  const proof = useQuery({
    queryKey: ["proof", id],
    gcTime: 0,
    enabled: false,
    retry: false,
    queryFn: async () =>
      (await authenticated("/claims/" + id + "/proof", {
        responseType: "blob",
      })) as Blob,
  });
  useEffect(() => {
    if (!proof.data) return;
    const href = URL.createObjectURL(proof.data);
    set(href);
    return () => URL.revokeObjectURL(href);
  }, [proof.data]);
  if (proof.error) return <p role="alert">Không thể tải ảnh.</p>;
  return url ? (
    <img
      src={url}
      alt="Ảnh báo chuyển khoản"
      className="max-h-96 max-w-full object-contain"
    />
  ) : (
    <button
      className="underline"
      disabled={proof.isFetching}
      onClick={() => proof.refetch()}
    >
      Xem ảnh chuyển khoản
    </button>
  );
}
export function PaymentPanel({
  i,
  tenant = false,
  readOnly = false,
  reload,
}: {
  i: InvoiceView;
  readOnly?: boolean;
  tenant?: boolean;
  reload: () => Promise<unknown>;
}) {
  const { paid, remaining, receipts, claims } = i.payments;
  const [transfer, choose] = useState(tenant);
  const key = useRef("");
  const mutation = useMutation({
    mutationFn: ({ path, data }: { path: string; data: unknown }) =>
      authenticated("/invoices/" + i.id + "/" + path, { method: "POST", data }),
    onSuccess: async () => {
      key.current = "";
      await reload();
    },
  });
  const pending = claims.some((c) => c.status === "PENDING");
  return (
    <section className="grid min-w-0 gap-3 border-t p-5 text-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <strong>
          Đã thanh toán {vnd(paid)} · Còn lại {vnd(remaining)}
          {i.payments.credit && i.payments.credit !== "0" && (
            <span className="block">
              Điều chỉnh giảm {vnd(i.payments.credit)} · Đã hoàn{" "}
              {vnd(i.payments.refunded ?? "0")}
            </span>
          )}
        </strong>
        <button className="underline" onClick={() => reload()}>
          Cập nhật thanh toán
        </button>
      </div>
      {receipts.map((p) => (
        <p className="break-all" key={p.code}>
          {p.code} · {new Date(p.paidAt).toLocaleString("vi-VN")} ·{" "}
          {p.method === "CASH"
            ? "Tiền mặt"
            : p.method === "BANK_TRANSFER"
              ? "Chuyển khoản"
              : "Cọc"}{" "}
          · {vnd(p.amount)} {p.reference}
        </p>
      ))}
      {claims.map((c) => (
        <div
          key={c.id}
          className="grid min-w-0 gap-2 rounded-xl bg-stone-50 p-3"
        >
          <p className="break-words">
            Báo chuyển {vnd(c.amount)} ·{" "}
            {new Date(c.submittedAt).toLocaleString("vi-VN")} ·{" "}
            {statuses[c.status]} {c.reason}
          </p>
          {!tenant && c.proof && <Proof id={c.id} />}
          {!tenant && c.status === "PENDING" && (
            <fieldset
              disabled={mutation.isPending}
              className="flex flex-wrap gap-3"
            >
              <button
                className={secondary}
                onClick={() => {
                  const reference = window
                    .prompt(
                      "Sau khi đối chiếu tiền vào, nhập mã giao dịch trên sao kê để xác nhận " +
                        vnd(c.amount),
                    )
                    ?.trim();
                  if (!reference) return;
                  const reason = i.payments.applied
                    ? window.prompt("Lý do thu bổ sung sau quyết toán")?.trim()
                    : undefined;
                  if (!i.payments.applied || reason)
                    mutation.mutate({
                      path: "claims/" + c.id + "/review",
                      data: { action: "APPROVE", reference, reason },
                    });
                }}
              >
                Xác nhận đã nhận
              </button>
              <button
                className="text-red-800"
                onClick={() => {
                  const reason = window.prompt("Lý do từ chối")?.trim();
                  if (reason)
                    mutation.mutate({
                      path: "claims/" + c.id + "/review",
                      data: { action: "REJECT", reason },
                    });
                }}
              >
                Từ chối
              </button>
            </fieldset>
          )}
        </div>
      ))}
      {pending && (
        <p>
          Đang chờ đối chiếu. Số còn lại chưa trừ khoản đã báo. Tránh chuyển lại
          khoản này.
        </p>
      )}
      {!readOnly && !pending && remaining !== "0" && (!tenant || i.bank) && (
        <form
          key={remaining}
          onChange={() => {
            key.current = "";
          }}
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const amount = String(form.get("amount"));
            if (BigInt(amount) > BigInt(remaining)) {
              window.alert("Số tiền vượt số còn phải thu.");
              return;
            }
            if (tenant) {
              const file = form.get("file") as File;
              if (file.size > imageLimit) {
                window.alert("Ảnh vượt dung lượng cho phép.");
                return;
              }
              if (!file.size) form.delete("file");
              mutation.mutate({ path: "claims", data: form });
              return;
            }
            if (
              !window.confirm(
                "Xác nhận đã nhận " + vnd(amount) + " cho " + i.code + "?",
              )
            )
              return;
            key.current ||= crypto.randomUUID();
            mutation.mutate({
              path: "receipts",
              data: {
                key: key.current,
                reason: form.get("reason") || undefined,
                amount,
                ...(transfer
                  ? {
                      method: "BANK_TRANSFER",
                      reference: form.get("reference"),
                    }
                  : { method: "CASH" }),
              },
            });
          }}
        >
          <fieldset
            disabled={mutation.isPending}
            className="grid min-w-0 gap-3 sm:grid-cols-2"
          >
            <label className="min-w-0">
              Số tiền (đồng)
              <input
                className={field}
                required
                name="amount"
                inputMode="numeric"
                pattern="[1-9][0-9]{0,17}"
                defaultValue={remaining}
              />
            </label>
            {!tenant && i.payments.applied && (
              <label>
                Lý do thu bổ sung sau quyết toán
                <input
                  name="reason"
                  required
                  maxLength={500}
                  className="block rounded-md border p-2"
                />
              </label>
            )}
            {tenant ? (
              <label className="min-w-0">
                Ảnh chuyển khoản (tùy chọn)
                <input
                  className={field}
                  type="file"
                  name="file"
                  accept="image/jpeg,image/png,image/webp"
                />
              </label>
            ) : (
              <>
                <label>
                  Hình thức
                  <select
                    className={field}
                    value={transfer ? "BANK_TRANSFER" : "CASH"}
                    onChange={(e) => choose(e.target.value === "BANK_TRANSFER")}
                  >
                    <option value="CASH">Tiền mặt</option>
                    {i.bank && (
                      <option value="BANK_TRANSFER">Chuyển khoản</option>
                    )}
                  </select>
                </label>
                {transfer && (
                  <label>
                    Mã giao dịch trên sao kê
                    <input
                      className={field}
                      name="reference"
                      required
                      maxLength={90}
                    />
                  </label>
                )}
              </>
            )}
            <Button className="self-end">
              {tenant ? "Báo đã chuyển khoản" : "Ghi nhận đã thu"}
            </Button>
          </fieldset>
        </form>
      )}
      {mutation.error && (
        <p role="alert" className="text-red-800">
          {errorText(mutation.error)}
        </p>
      )}
    </section>
  );
}
export function TenantInvoices({ contractId }: { contractId?: string }) {
  const list = useQuery({
    queryKey: ["tenant-invoices", contractId],
    gcTime: 0,
    retry: false,
    queryFn: async () =>
      invoiceView
        .array()
        .parse(
          await authenticated(
            contractId
              ? "/tenancy/" + contractId + "/invoices"
              : "/tenancy/invoice-history",
          ),
        ),
  });
  if (list.error) return <p role="alert">{errorText(list.error)}</p>;
  if (!list.data?.length) return null;
  return (
    <section className="grid min-w-0 gap-3">
      <h2 className="font-bold">
        {contractId ? "Hóa đơn của tôi" : "Lịch sử hóa đơn sau trả phòng"}
      </h2>
      {list.data.map((i) => (
        <details key={i.id} className="min-w-0 rounded-xl border">
          <summary className="cursor-pointer break-words p-4">
            {!contractId && i.propertyName + " · " + i.room + " · "}
            {i.period} · {i.code} · {vnd(i.totalAmount)}
          </summary>
          <p className="px-4 text-sm">
            Hạn thanh toán {i.dueDate.split("-").reverse().join("/")}
          </p>
          {i.lines.map((l, n) => (
            <Detail key={n} line={l} />
          ))}
          <PaymentPanel
            i={i}
            tenant
            readOnly={!contractId}
            reload={() => list.refetch()}
          />
          {contractId && <PrintInvoice i={i} period={i.period} />}
        </details>
      ))}
    </section>
  );
}
