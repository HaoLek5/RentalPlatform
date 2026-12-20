"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import Link from "next/link";
import {
  financeReport,
  localDay,
  billMonth,
  type FinanceReport,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { OwnerPage } from "../properties/owner-page";
import { secondary, vnd } from "../properties/labels";

export default function Page() {
  return (
    <OwnerPage>{(owner) => <Finance key={owner} owner={owner} />}</OwnerPage>
  );
}
const field = "block rounded-lg border bg-white p-2 w-full";
function Finance({ owner }: { owner: string }) {
  const [propertyId, select] = useState("");
  const [period, change] = useState(() => localDay().slice(0, 7));
  const params = { period, propertyId: propertyId || undefined };
  const valid = billMonth.safeParse(period).success;
  const report = useQuery({
    queryKey: ["finance", owner, params],
    enabled: valid,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) =>
      financeReport.parse(
        await authenticated("/owner/finance", { params, signal }),
      ),
  });
  const download = useMutation({
    mutationFn: async () => {
      const blob = await authenticated("/owner/finance.xlsx", {
        params,
        responseType: "blob",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "tai-chinh-" + period + ".xlsx";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    },
  });
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Báo cáo tài chính</h1>
        <p className="mt-1 text-sm text-stone-600">
          Đơn vị VND · Ngày giao dịch theo giờ Việt Nam
        </p>
      </header>
      <div className="flex flex-wrap items-end gap-3 text-sm font-medium">
        <label>
          Tháng
          <input
            type="month"
            className={field}
            value={period}
            onChange={(e) => change(e.target.value)}
          />
        </label>
        {report.data && (
          <label className="min-w-0 max-w-full">
            Khu trọ
            <select
              className={field}
              value={propertyId}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">Tất cả khu trọ</option>
              {report.data.properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          className={secondary}
          onClick={() => report.refetch()}
          disabled={!valid || report.isFetching}
        >
          Làm mới
        </button>
        <button
          className="flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2.5 text-white disabled:opacity-50"
          disabled={!valid || !report.data || download.isPending}
          onClick={() => download.mutate()}
        >
          <Download size={16} /> Xuất Excel
        </button>
      </div>
      {download.error && (
        <p role="alert">Không thể tải báo cáo. Hãy thử lại.</p>
      )}
      {!valid ? (
        <p>Chọn tháng hợp lệ.</p>
      ) : report.error ? (
        <p role="alert">
          {errorText(report.error)}{" "}
          <button className="underline" onClick={() => select("")}>
            Xem tất cả khu
          </button>
        </p>
      ) : report.isPending ? (
        <p role="status">Đang đối chiếu…</p>
      ) : (
        <Report key={period + propertyId} r={report.data} />
      )}
    </div>
  );
}
function Report({ r }: { r: FinanceReport }) {
  const query = useQueryClient();
  const [target, setTarget] = useState("");
  const reverse = useMutation({
    mutationFn: (reason: string) =>
      authenticated("/payments/" + target + "/reverse", {
        method: "POST",
        data: { reason },
      }),
    onSuccess: async () => {
      setTarget("");
      await query.invalidateQueries();
    },
  });
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[
          ["Doanh thu kỳ", r.revenue],
          ["Còn nợ kỳ này", r.remaining],
          ["Thực thu ròng", r.cash],
          ["Thu cọc", r.deposits],
          ["Hoàn cọc", r.returned],
          ["Khấu trừ cọc", r.offset],
        ].map(([title, value]) => (
          <div key={title} className="min-w-0 rounded-xl border bg-white p-4">
            <h2 className="text-sm font-medium text-stone-600">{title}</h2>
            <p className="mt-2 break-all text-xl font-bold tabular-nums">
              {vnd(value!)}
            </p>
          </div>
        ))}
      </div>
      <p className="text-sm leading-6 text-stone-600">
        Doanh thu và nợ tính theo kỳ hóa đơn, đối chiếu đến{" "}
        {r.asOf.split("-").reverse().join("/")}. Thực thu gồm tiền nhận trong
        tháng trừ tiền hoàn, loại trừ bù cọc và phiếu đã đảo.{" "}
        <Link href="/debts" className="font-medium text-emerald-800 underline">
          Công nợ tất cả kỳ
        </Link>
      </p>
      <section>
        <h2 className="mb-3 font-semibold">
          Phiếu thanh toán ({r.entries.length})
        </h2>
        {reverse.isSuccess && (
          <p role="status">
            Đã đảo phiếu.{" "}
            <Link className="underline" href="/billing">
              Mở hóa đơn để ghi lại khoản thu đúng
            </Link>
          </p>
        )}
        {!r.entries.length && <p>Tháng này chưa có giao dịch thanh toán.</p>}
        <ul className="divide-y rounded-xl bg-white text-sm">
          {r.entries.map((e) => (
            <li key={e.id} className="space-y-2 break-words p-4">
              <div className="flex flex-wrap justify-between gap-2 font-semibold">
                <span>
                  {e.kind} · {e.unit} · {e.property}
                </span>
                <span>{vnd(e.amount)}</span>
              </div>
              <p>
                {e.date.split("-").reverse().join("/")} · {e.contract} ·{" "}
                {e.code}
              </p>
              <p>
                Thực thu {vnd(e.value)} {e.reason && " · " + e.reason}
              </p>
              {e.canReverse &&
                (target !== e.id ? (
                  <button
                    disabled={reverse.isPending}
                    className="font-medium text-red-800 underline"
                    onClick={() => {
                      reverse.reset();
                      setTarget(e.id);
                    }}
                  >
                    Đảo phiếu
                  </button>
                ) : (
                  <form
                    className="space-y-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const reason = String(
                        new FormData(event.currentTarget).get("reason"),
                      ).trim();
                      if (
                        reason &&
                        window.confirm(
                          "Đảo toàn bộ " +
                            vnd(e.amount) +
                            " trên phiếu " +
                            e.code +
                            "? Công nợ sẽ tăng tương ứng.",
                        )
                      )
                        reverse.mutate(reason);
                    }}
                  >
                    <label>
                      Lý do đảo toàn bộ phiếu
                      <input
                        className={field}
                        name="reason"
                        required
                        pattern={".*\\S.*"}
                        maxLength={500}
                      />
                    </label>
                    {reverse.error && (
                      <p role="alert">{errorText(reverse.error)}</p>
                    )}
                    <button
                      disabled={reverse.isPending}
                      className="mr-4 rounded-lg bg-red-800 px-3 py-2 text-white"
                    >
                      Xác nhận đảo
                    </button>
                    <button
                      disabled={reverse.isPending}
                      type="button"
                      onClick={() => setTarget("")}
                    >
                      Hủy
                    </button>
                  </form>
                ))}
            </li>
          ))}
        </ul>
      </section>
      {[
        {
          title: "Hóa đơn trong kỳ",
          rows: r.bills.map((b) => [
            b.code + " · " + b.property + " · " + b.unit,
            vnd(b.total) + " · Nợ " + vnd(b.remaining),
          ]),
        },
        {
          title: "Giao dịch cọc",
          rows: r.depositEntries.map((d) => [
            d.date + " · " + d.kind + " · " + d.property + " · " + d.unit,
            vnd(d.value),
          ]),
        },
      ].map((group) => (
        <details key={group.title} className="rounded-xl border bg-white p-4">
          <summary className="cursor-pointer font-semibold">
            {group.title} ({group.rows.length})
          </summary>
          {group.rows.map(([label, value], index) => (
            <div
              className="mt-3 flex flex-wrap justify-between gap-2 break-all border-t pt-3 text-sm"
              key={index}
            >
              <span>{label}</span>
              <span>{value}</span>
            </div>
          ))}
        </details>
      ))}
    </>
  );
}
