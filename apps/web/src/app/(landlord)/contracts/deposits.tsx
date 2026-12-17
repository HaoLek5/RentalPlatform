import { useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { depositBook, depositAction, type DepositAction } from "@rent/shared";
import { Button } from "@/components/ui/button";
import { authenticated, errorText } from "@/lib/session";
import { field, secondary, vnd } from "../properties/labels";

const names = {
  RECEIVED: "Thu cọc",
  ADDITIONAL: "Thu bổ sung",
  REFUNDED: "Hoàn cọc",
  DEDUCTED: "Khấu trừ",
  TRANSFER_OUT: "Chuyển đi",
  TRANSFER_IN: "Nhận chuyển",
  REVERSAL: "Đảo giao dịch",
};
export function Deposits({ id }: { id: string }) {
  const [open, toggle] = useState(false);
  const [bank, choose] = useState(false);
  const [warning, warn] = useState("");
  const key = useRef("");
  const cache = useQueryClient(),
    queryKey = ["deposits", id],
    path = "/leases/" + id + "/deposits";
  const list = useQuery({
    queryKey,
    enabled: open,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) =>
      depositBook.parse(await authenticated(path, { signal })),
  });
  const save = useMutation({
    mutationFn: async (data: DepositAction) =>
      depositBook.parse(await authenticated(path, { method: "POST", data })),
    onSuccess: async (data) => {
      key.current = "";
      choose(false);
      await cache.cancelQueries({ queryKey });
      cache.setQueryData(queryKey, data);
    },
    onError: () => list.refetch(),
  });
  const book = list.data;
  function send(raw: unknown, message: string) {
    warn("");
    const result = depositAction.safeParse(raw);
    if (!result.success) {
      warn(result.error.issues[0]?.message ?? "Kiểm tra lại dữ liệu.");
      return;
    }
    if (window.confirm(message)) save.mutate(result.data);
  }
  return (
    <section className="min-w-0 rounded-xl border p-4 text-sm">
      <button
        type="button"
        aria-expanded={open}
        className="font-bold text-emerald-900 underline"
        onClick={() => toggle(!open)}
      >
        {open ? "Đóng sổ cọc" : "Mở sổ cọc"}
      </button>
      {open && (
        <div className="mt-3 grid min-w-0 gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>Tiền cọc được theo dõi riêng với tiền thuê.</p>
            <button
              className={secondary}
              disabled={save.isPending || list.isFetching}
              onClick={() => list.refetch()}
            >
              Tải lại sổ
            </button>
          </div>
          {list.isPending && <p>Đang tải…</p>}
          {(list.error || save.error || warning) && (
            <p role="alert" className="text-red-800">
              {warning || errorText(list.error || save.error)}
            </p>
          )}
          {book && (
            <>
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                {(
                  [
                    ["Yêu cầu", book.required],
                    ["Đã nhận", book.received],
                    ["Còn thiếu", book.missing],
                    ["Đang giữ", book.balance],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="rounded-lg bg-stone-50 p-3">
                    {label}
                    <strong className="block break-words">{vnd(value)}</strong>
                  </div>
                ))}
              </div>
              {book.missing === "0" ? (
                <p>
                  {book.required === "0"
                    ? "Hợp đồng không yêu cầu cọc."
                    : "Đã thu đủ cọc."}
                </p>
              ) : (
                <form
                  key={book.entries.length}
                  onChange={() => {
                    key.current = "";
                    warn("");
                    save.reset();
                  }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = new FormData(e.currentTarget),
                      amount = String(form.get("depositAmount")),
                      reference = String(form.get("reference") ?? "").trim();
                    if (
                      !/^[1-9]\d{0,17}$/.test(amount) ||
                      BigInt(amount) > BigInt(book.missing)
                    )
                      return warn(
                        "Nhập số tiền dương trong phần cọc còn thiếu.",
                      );
                    key.current ||= crypto.randomUUID();
                    send(
                      {
                        action: "RECEIVE",
                        revision: book.entries.length,
                        key: key.current,
                        amount,
                        method: bank ? "BANK_TRANSFER" : "CASH",
                        reference: reference || undefined,
                      },
                      "Xác nhận đã nhận " +
                        vnd(amount) +
                        " tiền cọc bằng " +
                        (bank ? "chuyển khoản" : "tiền mặt") +
                        "?",
                    );
                  }}
                >
                  <fieldset
                    disabled={save.isPending || list.isFetching}
                    className="grid min-w-0 gap-3 sm:grid-cols-2"
                  >
                    <label className="min-w-0">
                      Số tiền cọc (đồng)
                      <input
                        name="depositAmount"
                        required
                        className={field}
                        inputMode="numeric"
                        maxLength={18}
                        placeholder={book.missing}
                      />
                    </label>
                    <label className="min-w-0">
                      Hình thức
                      <select
                        name="depositMethod"
                        className={field}
                        value={bank ? "BANK_TRANSFER" : "CASH"}
                        onChange={(e) =>
                          choose(e.target.value === "BANK_TRANSFER")
                        }
                      >
                        <option value="CASH">Tiền mặt</option>
                        <option value="BANK_TRANSFER">Chuyển khoản</option>
                      </select>
                    </label>
                    <label className="min-w-0">
                      Mã tham chiếu (tùy chọn)
                      <input
                        className={field}
                        name="reference"
                        maxLength={90}
                      />
                    </label>
                    <Button className="self-end">Ghi nhận thu cọc</Button>
                  </fieldset>
                </form>
              )}
              <h3 className="font-bold">
                Lịch sử cọc · {book.entries.length} giao dịch
              </h3>
              {book.entries.map((r) => (
                <article
                  className="grid min-w-0 gap-1 border-t pt-3"
                  key={r.id}
                >
                  <div className="flex flex-wrap justify-between gap-2">
                    <strong>
                      {names[r.type]} · {vnd(r.amount)}{" "}
                      {r.reversed && "· Đã đảo"}
                    </strong>
                    {r.canReverse && (
                      <button
                        className="text-red-800 underline"
                        disabled={save.isPending || list.isFetching}
                        onClick={() => {
                          const reason = window.prompt(
                            "Lý do đảo khoản thu " +
                              vnd(r.amount) +
                              " (tối đa 500 ký tự)",
                          );
                          if (reason !== null)
                            send(
                              {
                                action: "REVERSE",
                                key: crypto.randomUUID(),
                                revision: book.entries.length,
                                target: r.id,
                                reason,
                              },
                              "Đảo toàn bộ khoản thu này? Bút toán gốc vẫn được lưu.",
                            );
                        }}
                      >
                        Đảo khoản thu
                      </button>
                    )}
                  </div>
                  <p className="break-all">
                    {new Date(r.date).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}{" "}
                    · #{r.id.slice(0, 8)}{" "}
                    {r.method === "CASH"
                      ? "· Tiền mặt"
                      : r.method === "BANK_TRANSFER"
                        ? "· Chuyển khoản"
                        : ""}{" "}
                    {r.reference}
                  </p>
                  {r.reversalOf && (
                    <p className="break-words">
                      Đảo #{r.reversalOf.slice(0, 8)} · {r.reason}
                    </p>
                  )}
                </article>
              ))}
            </>
          )}
        </div>
      )}
    </section>
  );
}
