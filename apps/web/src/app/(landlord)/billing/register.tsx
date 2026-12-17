import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  invoiceView,
  draftOutcome,
  type PreviewInput,
  type DraftBatch,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { secondary, vnd } from "../properties/labels";
import { Detail } from "./detail";
import { BankPanel, useBank } from "./bank-panel";
import { PrintInvoice } from "./print";
import { PaymentPanel } from "@/components/payments";

type Scope = { owner: string; property: string; period: string };
const labels = { DRAFT: "Bản nháp", ISSUED: "Đã phát hành", VOID: "Đã hủy" };
const date = (s: string) => s.split("-").reverse().join("/");
const pastDue = (s: string) =>
  s < new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
function useChanges({ owner, property, period }: Scope) {
  const client = useQueryClient();
  const key = ["invoices", owner, property, period];
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: key }),
      client.invalidateQueries({ queryKey: ["billing", owner] }),
    ]);
  };
  const url = "/properties/" + property + "/invoices";
  const drafts = useMutation({
    mutationFn: async (rows: DraftBatch["rows"]) =>
      draftOutcome.array().parse(
        await authenticated(url + "/drafts", {
          method: "POST",
          data: { period, rows },
        }),
      ),
    onSuccess: refresh,
  });
  return { drafts, key, refresh, url };
}
export function SaveDraft({
  owner,
  property,
  input,
  id,
}: Omit<Scope, "period"> & { input: PreviewInput; id: string }) {
  const { drafts } = useChanges({ owner, property, period: input.period });
  return (
    <>
      <Button
        type="button"
        disabled={drafts.isPending}
        onClick={() =>
          drafts.mutate([
            {
              contractId: id,
              manual: input.manual,
              extras: input.extras,
              repairIds: input.repairIds,
            },
          ])
        }
      >
        Lưu bản nháp
      </Button>
      {drafts.error && <p role="alert">{errorText(drafts.error)}</p>}
      {drafts.data?.[0]?.error && <p role="alert">{drafts.data[0].error}</p>}
    </>
  );
}
export function Register(
  props: Scope & { targets: { id: string; room: string; code: string }[] },
) {
  const { targets, period } = props;
  const bank = useBank(props.owner, props.property);
  const receiving = bank.current;
  const [selected, set] = useState<string[]>([]);
  const { drafts, key, url, refresh } = useChanges(props);
  const list = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) =>
      invoiceView
        .array()
        .parse(await authenticated(url, { params: { period }, signal })),
    retry: false,
  });
  const change = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      authenticated("/invoices/" + id + (reason ? "/void" : "/issue"), {
        method: "POST",
        data: reason ? { reason } : { bankAccountId: receiving?.id ?? null },
      }),
    onSuccess: refresh,
  });
  return (
    <section className="mt-7 grid min-w-0 gap-4 text-sm">
      <BankPanel bank={bank} />
      {targets.length > 0 && (
        <details className="rounded-2xl border bg-white p-5">
          <summary className="cursor-pointer font-semibold">
            Tạo nháp hàng loạt
          </summary>
          <p className="my-3 text-stone-600">
            Mỗi lần tối đa 50 hợp đồng. Chỉ tính phí tự động. Phí nhập tay, phụ
            thu và giảm giá cần lưu riêng từng hợp đồng ở trên.
          </p>
          <fieldset disabled={drafts.isPending} className="grid gap-3">
            <div className="flex gap-4">
              <button
                className={secondary}
                onClick={() => set(targets.slice(0, 50).map((t) => t.id))}
              >
                Chọn {Math.min(50, targets.length)} hợp đồng
              </button>
              <button onClick={() => set([])}>Bỏ chọn</button>
            </div>
            <div className="grid max-h-64 gap-2 overflow-auto sm:grid-cols-2">
              {targets.map((t) => (
                <label key={t.id} className="flex gap-2 break-all">
                  <input
                    type="checkbox"
                    checked={selected.includes(t.id)}
                    disabled={selected.length >= 50 && !selected.includes(t.id)}
                    onChange={(e) =>
                      set(
                        e.target.checked
                          ? [...selected, t.id]
                          : selected.filter((x) => x !== t.id),
                      )
                    }
                  />
                  {t.room} · {t.code}
                </label>
              ))}
            </div>
            <Button
              disabled={!selected.length}
              onClick={() =>
                drafts.mutate(
                  selected.map((contractId) => ({
                    contractId,
                    manual: [],
                    extras: [],
                  })),
                  {
                    onSuccess: (rows) =>
                      set(rows.filter((r) => r.error).map((r) => r.contractId)),
                  },
                )
              }
            >
              Tạo nháp ({selected.length})
            </Button>
          </fieldset>
          {drafts.error && <p role="alert">{errorText(drafts.error)}</p>}
          {drafts.data?.map((row) => (
            <p
              key={row.contractId}
              className={
                row.error ? "mt-2 text-red-800" : "mt-2 text-emerald-800"
              }
            >
              {targets.find((t) => t.id === row.contractId)?.code} ·{" "}
              {row.error ?? "Đã lưu " + row.code}
            </p>
          ))}
        </details>
      )}
      <h2 className="text-xl font-bold">Hóa đơn tháng {period}</h2>
      {list.error && <p role="alert">{errorText(list.error)}</p>}
      {list.isPending && <p>Đang tải hóa đơn…</p>}
      {list.data?.length === 0 && <p>Chưa có hóa đơn trong tháng.</p>}
      {change.error && <p role="alert">{errorText(change.error)}</p>}
      {list.data?.map((i) => (
        <details key={i.id} className="min-w-0 rounded-2xl border bg-white">
          <summary className="cursor-pointer break-words p-5 font-semibold">
            Phòng {i.room} · {i.code} · {labels[i.status]} ·{" "}
            {vnd(i.totalAmount)}
          </summary>
          <p className="px-5 pb-4 text-stone-600">
            {i.contractCode} · Hạn {date(i.dueDate)}{" "}
            {i.payer && " · " + i.payer}
            {i.status === "DRAFT" && pastDue(i.dueDate) && (
              <strong className="block text-amber-800">
                Hạn theo hợp đồng đã qua. Kiểm tra lại trước khi phát hành.
              </strong>
            )}
          </p>
          {i.lines.map((line, n) => (
            <Detail key={n} line={line} />
          ))}
          {i.status === "ISSUED" && (
            <>
              <PaymentPanel i={i} reload={refresh} />
              <PrintInvoice i={i} period={period} />
            </>
          )}
          <div className="flex flex-wrap items-center gap-4 border-t p-5">
            {i.status === "DRAFT" && (
              <Button
                disabled={
                  change.isPending ||
                  !bank.settings.data ||
                  bank.update.isPending
                }
                onClick={() => {
                  if (
                    window.confirm(
                      "Phát hành " +
                        i.code +
                        " với số tiền " +
                        vnd(i.totalAmount) +
                        ", hạn " +
                        date(i.dueDate) +
                        (receiving
                          ? " · " +
                            receiving.bankName +
                            " " +
                            receiving.accountNumber +
                            " · " +
                            receiving.accountHolder
                          : " · Không kèm tài khoản nhận tiền") +
                        "?",
                    )
                  )
                    change.mutate({ id: i.id });
                }}
              >
                Phát hành
              </Button>
            )}
            {i.status !== "VOID" &&
            (i.payments.receipts.length > 0 || i.payments.claims.length > 0) ? (
              <p>Đã có lịch sử thanh toán hoặc báo chuyển khoản.</p>
            ) : i.status !== "VOID" ? (
              <button
                disabled={change.isPending}
                className="font-semibold text-red-800"
                onClick={() => {
                  const reason = window
                    .prompt("Nhập lý do hủy " + i.code + " (tối đa 500 ký tự)")
                    ?.trim();
                  if (reason) change.mutate({ id: i.id, reason });
                }}
              >
                Hủy hóa đơn
              </button>
            ) : (
              <p className="break-all">Lý do hủy · {i.voidReason}</p>
            )}
          </div>
        </details>
      ))}
    </section>
  );
}
