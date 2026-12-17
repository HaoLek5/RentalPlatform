"use client";
import Link from "next/link";
import { Liquidation } from "./liquidation";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  settlementView,
  settlementInput,
  type SettlementView,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { field, secondary, vnd } from "@/app/(landlord)/properties/labels";

export function FormerSettlements() {
  const q = useQuery({
    queryKey: ["former-settlements"],
    gcTime: 0,
    queryFn: async () =>
      (await authenticated("/tenancy/settlements")) as string[],
  });
  if (q.error) return <p role="alert">{errorText(q.error)}</p>;
  return q.data?.map((id) => <Settlement key={id} id={id} tenant />);
}
export function Settlement({
  id,
  tenant = false,
}: {
  id: string;
  tenant?: boolean;
}) {
  const [open, setOpen] = useState(tenant);
  const url = "/leases/" + id + "/settlement";
  const cache = useQueryClient();
  const query = useQuery({
    queryKey: ["settlement", id, tenant],
    enabled: open,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async () => settlementView.parse(await authenticated(url)),
  });
  const update = useMutation({
    mutationFn: (input: object) =>
      authenticated(url, {
        method: "POST",
        data: settlementInput.parse(input),
      }),
    onSuccess: async () => {
      await Promise.all(
        [
          "settlement",
          "handovers",
          "tenant-invoices",
          "billing",
          "debts",
          "invoices",
        ].map((k) => cache.invalidateQueries({ queryKey: [k] })),
      );
    },
  });
  if (!open)
    return (
      <button className={secondary} onClick={() => setOpen(true)}>
        Xem quyết toán
      </button>
    );
  const s = query.data;
  return (
    <fieldset
      disabled={update.isPending || query.isFetching}
      className="mt-3 grid min-w-0 gap-3 rounded-xl border bg-white p-4 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold">
          {s?.liquidation?.finalizedAt ? "Đã thanh lý" : "Quyết toán"} ·{" "}
          {s?.code}
        </h3>
        <button
          className="underline"
          onClick={() => {
            update.reset();
            void query.refetch();
          }}
        >
          Cập nhật số liệu
        </button>
      </div>
      {query.isLoading && <p>Đang đối chiếu…</p>}
      {(query.error || update.error) && (
        <p role="alert" className="text-red-800">
          {errorText(query.error ?? update.error)}
        </p>
      )}
      {s && (
        <Statement
          key={s.revision}
          s={s}
          tenant={tenant}
          send={(action, extra = {}) =>
            update.mutate({ revision: s.revision, action, ...extra })
          }
        />
      )}
    </fieldset>
  );
}
function Statement({
  s,
  tenant,
  send,
}: {
  s: SettlementView;
  tenant: boolean;
  send: (action: string, extra?: object) => void;
}) {
  const p = s.plan;
  const [cost, setCost] = useState(p.cost?.amount ?? "");
  const left = BigInt(p.returnDeposit) + BigInt(p.cost?.amount ?? 0);
  const amount = BigInt(cost || 0);
  const applied = s.stage === "APPLIED";
  const closeout = (
    <Liquidation s={s} tenant={tenant} confirm={() => send("FINALIZE")} />
  );
  if (s.liquidation?.finalizedAt) return closeout;
  const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
  const details = (
    <>
      <input
        className={field}
        name="reason"
        required
        maxLength={500}
        placeholder="Lý do"
        aria-label="Lý do"
      />
      <input
        className={field}
        name="evidence"
        required
        maxLength={500}
        placeholder="Căn cứ hoặc mã biên bản"
        aria-label="Căn cứ"
      />
    </>
  );
  return (
    <>
      <p className="font-semibold text-emerald-900">
        {
          {
            DRAFT: tenant ? "Chờ chủ trọ cập nhật đề xuất" : "Dự tính",
            PENDING: "Chờ người thuê xác nhận",
            ACCEPTED: "Đã xác nhận · Chưa ghi sổ",
            DISPUTED: "Đang có phản đối",
            APPLIED: "Đã ghi sổ",
          }[s.stage]
        }
      </p>
      {s.dispute && (
        <p className="break-words text-red-800">Phản đối · {s.dispute}</p>
      )}
      {s.exception && <p>Chủ trọ đã ghi nhận ngoại lệ có căn cứ.</p>}
      {p.bills.map((b) => (
        <div className="rounded-lg bg-stone-50 p-3" key={b.id}>
          <strong>
            {b.period} · {b.code}
          </strong>
          <p>
            Nợ trước bù trừ {vnd(b.debt)} · Trừ cọc {vnd(b.offset)}
          </p>
          {b.credit !== "0" && (
            <p>
              Điều chỉnh giảm {vnd(b.credit)} · Hoàn thu thừa {vnd(b.refund)}
            </p>
          )}
        </div>
      ))}
      {p.repairs?.map((r) => (
        <p key={r.id}>
          {r.name} · Trừ cọc {vnd(r.amount)}
        </p>
      ))}
      {p.cost && (
        <p className="break-words">
          Chi phí {vnd(p.cost.amount)} · {p.cost.reason} · {p.cost.evidence}
        </p>
      )}
      <div className="grid gap-1 rounded-lg bg-emerald-50 p-3 tabular-nums">
        <p>
          Cọc ban đầu {vnd(p.deposit)} · Hoàn cọc {vnd(p.returnDeposit)}
        </p>
        <strong>
          {applied ? "Đã hoàn" : "Tổng cần hoàn"} {vnd(p.refund)}{" "}
          {s.method === "CASH"
            ? "· Tiền mặt"
            : s.method
              ? "· Chuyển khoản"
              : ""}
        </strong>
        <p>Nợ còn lại tại quyết toán {vnd(p.outstanding)}</p>
      </div>
      {closeout}
      {s.blockers.length > 0 ? (
        <div role="alert" className="text-amber-900">
          {s.blockers.map((b) => (
            <p key={b}>{b}</p>
          ))}
          {!tenant && (
            <Link href="/billing" className="underline">
              Quản lý hóa đơn
            </Link>
          )}
        </div>
      ) : (
        !applied && (
          <>
            {tenant && s.stage === "PENDING" && (
              <>
                <Button onClick={() => send("ACCEPT")}>
                  Đồng ý quyết toán
                </Button>
                <form
                  className="grid gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    send("DISPUTE", {
                      reason: text(new FormData(e.currentTarget), "reason"),
                    });
                  }}
                >
                  <input
                    className={field}
                    required
                    name="reason"
                    maxLength={500}
                    placeholder="Nội dung phản đối"
                  />
                  <button className={secondary}>Gửi phản đối</button>
                </form>
              </>
            )}
            {!tenant && (
              <>
                <details open={s.stage === "DRAFT" || s.stage === "DISPUTED"}>
                  <summary className="cursor-pointer font-semibold">
                    Lập đề xuất quyết toán
                  </summary>
                  <form
                    className="mt-3 grid gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      send(
                        "PROPOSE",
                        amount
                          ? {
                              cost: {
                                amount: cost,
                                reason: text(f, "reason"),
                                evidence: text(f, "evidence"),
                              },
                            }
                          : {},
                      );
                    }}
                  >
                    <label>
                      Chi phí chưa tính trên hóa đơn (đồng)
                      <input
                        className={field}
                        value={cost}
                        inputMode="numeric"
                        placeholder="0"
                        onChange={(e) => {
                          if (/^([1-9]\d{0,17})?$/.test(e.target.value))
                            setCost(e.target.value);
                        }}
                      />
                    </label>
                    {amount > 0n && details}
                    <p>
                      {amount > left
                        ? "Vượt số cọc còn lại. Kiểm tra hóa đơn phát sinh."
                        : "Tổng hoàn theo đề xuất mới " +
                          vnd(
                            String(
                              BigInt(p.refund) +
                                BigInt(p.cost?.amount ?? 0) -
                                amount,
                            ),
                          )}
                    </p>
                    <Button disabled={amount > left}>
                      Gửi đề xuất để xác nhận
                    </Button>
                  </form>
                </details>
                {s.stage === "PENDING" && !s.dispute && (
                  <details>
                    <summary className="cursor-pointer">
                      {s.linked
                        ? "Ngoại lệ khi không liên hệ được"
                        : "Chưa liên kết tài khoản đại diện"}
                    </summary>
                    <form
                      className="mt-3 grid gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        send("EXCEPTION", {
                          reason: text(f, "reason"),
                          evidence: text(f, "evidence"),
                        });
                      }}
                    >
                      {details}
                      <button className={secondary}>Ghi nhận ngoại lệ</button>
                    </form>
                  </details>
                )}
                {s.stage === "ACCEPTED" && (
                  <form
                    className="grid gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      send(
                        "APPLY",
                        p.refund === "0"
                          ? {}
                          : {
                              refund: {
                                method: text(f, "method"),
                                reference: text(f, "reference"),
                              },
                            },
                      );
                    }}
                  >
                    {p.refund !== "0" && (
                      <>
                        <select
                          className={field}
                          name="method"
                          aria-label="Cách hoàn"
                        >
                          <option value="CASH">Tiền mặt</option>
                          <option value="BANK_TRANSFER">Chuyển khoản</option>
                        </select>
                        <input
                          required
                          className={field}
                          maxLength={500}
                          name="reference"
                          placeholder="Mã giao dịch hoặc biên nhận"
                        />
                        <label>
                          <input type="checkbox" required /> Tôi đã hoàn thực tế{" "}
                          {vnd(p.refund)}
                        </label>
                      </>
                    )}
                    <Button>Ghi sổ quyết toán</Button>
                  </form>
                )}
              </>
            )}
          </>
        )
      )}
    </>
  );
}
