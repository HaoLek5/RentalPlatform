"use client";
import Link from "next/link";
import { Settlement } from "./settlement";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { handoverRecord, localDay, type LeaseTerms } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { field, secondary, vnd } from "@/app/(landlord)/properties/labels";

const format = (s: string) => s.split("-").reverse().join("/");
export function Checkout({ lease: c }: { lease: LeaseTerms }) {
  const cache = useQueryClient();
  const change = useMutation({
    mutationFn: async (input: object) =>
      authenticated("/leases/" + c.id + "/checkout", {
        method: "POST",
        data: { ...input, updatedAt: c.updatedAt },
      }),
    onSuccess: async () => {
      await Promise.all(
        [
          "leases",

          "handovers",

          "units",
          "billing",
          "debts",
          "usage",
          "readings",
          "deposits",
        ].map((name) => cache.invalidateQueries({ queryKey: [name] })),
      );
    },
  });
  const d = c.checkout;
  const today = localDay();
  const update = () => cache.invalidateQueries({ queryKey: ["leases"] });
  return (
    <details className="min-w-0 rounded-xl border p-4 text-sm">
      <summary className="cursor-pointer font-semibold">
        Trả phòng
        {d
          ? " · " +
            (d.confirmed ? "Đã xác nhận" : "Chờ xác nhận") +
            " · " +
            format(d.date)
          : ""}
      </summary>
      <fieldset disabled={change.isPending} className="mt-4 grid min-w-0 gap-3">
        <p>
          Ngày trả phòng không tính vào số ngày ở. Việc chốt lịch chưa kết thúc
          hợp đồng.
        </p>
        {!d && (
          <form
            className="grid min-w-0 gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const date = String(
                new FormData(e.currentTarget).get("checkoutDate"),
              );
              if (
                window.confirm(
                  "Xác nhận lịch" + " trả phòng ngày " + format(date) + "?",
                )
              )
                change.mutate({ action: "CONFIRM", date });
            }}
          >
            <label>
              Ngày trả phòng
              <input
                className={field}
                type="date"
                name="checkoutDate"
                required
                min={c.actualMoveInDate ?? c.startDate}
                max={c.endDate ?? undefined}
                defaultValue={c.endDate ?? today}
              />
            </label>
            <Button>{"Xác nhận lịch trả phòng"}</Button>
          </form>
        )}
        {d && !d.confirmed && (
          <Button
            onClick={() => {
              if (confirm("Xác nhận trả phòng ngày " + format(d.date) + "?"))
                change.mutate({ action: "CONFIRM", date: d.date });
            }}
          >
            Đồng ý ngày đề nghị
          </Button>
        )}
        {d && (
          <button
            className="text-red-800 underline"
            onClick={() => {
              const reason = prompt("Lý do hủy hoặc rút đề nghị")?.trim();
              if (reason) change.mutate({ action: "CANCEL", reason });
            }}
          >
            {d.confirmed ? "Hủy lịch trả phòng" : "Từ chối đề nghị"}
          </button>
        )}
        {d?.confirmed && (
          <form
            className="grid min-w-0 gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (
                f.get("outcome") === "DISPUTED" ||
                confirm(
                  "Ghi nhận kết quả bàn giao ngày " +
                    format(d.date) +
                    "? Hợp đồng kết thúc và phòng được giải phóng. Cọc và công nợ vẫn chờ quyết toán.",
                )
              )
                change.mutate({
                  action: "HANDOVER",
                  agreedOn: f.get("agreedOn"),
                  evidence: f.get("evidence"),
                  outcome: f.get("outcome"),
                  reason: f.get("reason"),
                  inspection: f.get("inspection"),
                });
            }}
          >
            <p>
              Chốt chỉ số trả phòng cho từng đồng hồ đúng ngày trước khi bàn
              giao. Kiểm tra chìa khóa, tài sản và tình trạng phòng.{" "}
              <Link className="font-medium underline" href="/maintenance">
                Kiểm tra bảo trì
              </Link>{" "}
              và xử lý hoặc nhận trách nhiệm cho các yêu cầu còn mở hay chưa
              thống nhất chi phí.
            </p>
            <label>
              Ngày thỏa thuận
              <input
                className="block w-full rounded border p-2"
                type="date"
                name="agreedOn"
                required
              />
            </label>
            <label>
              Căn cứ thỏa thuận
              <textarea
                className="block w-full rounded border p-2"
                name="evidence"
                required
                maxLength={500}
              />
            </label>
            <select className={field} required name="outcome" defaultValue="">
              <option disabled value="">
                Kết quả bàn giao
              </option>
              <option value="AGREED">Đã thống nhất</option>
              <option value="DISPUTED">Còn tranh chấp, giữ phòng</option>
            </select>
            <label>
              Lý do kết thúc
              <input className={field} required name="reason" maxLength={500} />
            </label>
            <label>
              Biên bản kiểm tra
              <textarea
                className={field}
                required
                name="inspection"
                maxLength={1500}
              />
            </label>
            {d.date > today ? (
              <p>Chưa đến ngày bàn giao.</p>
            ) : (
              <Button>Xác nhận đã nhận lại phòng</Button>
            )}
          </form>
        )}
        <button
          className={secondary}
          onClick={() => {
            change.reset();
            void update();
          }}
        >
          Cập nhật lịch trả phòng
        </button>
        {change.error && (
          <p role="alert" className="text-red-800">
            {errorText(change.error)}
          </p>
        )}
      </fieldset>
    </details>
  );
}
export function Handovers({ owner }: { owner: string }) {
  const q = useQuery({
    queryKey: ["handovers", owner],
    gcTime: 0,
    retry: false,
    queryFn: async () =>
      handoverRecord.array().parse(await authenticated("/handovers")),
  });
  if (q.error) return <p role="alert">{errorText(q.error)}</p>;
  if (!q.data?.length) return null;
  return (
    <section className="grid gap-3">
      <h2 className="text-xl font-bold">Đã nhận lại phòng</h2>
      {q.data.map((r) => (
        <details
          key={r.id}
          className="min-w-0 rounded-xl border bg-white p-4 text-sm"
        >
          <summary className="cursor-pointer break-words font-semibold">
            {r.property} · {r.room} · {r.code} · {format(r.date)}
            {r.finalizedAt && " · Đã thanh lý"}
          </summary>
          <p className="mt-3">
            Cọc lúc bàn giao {vnd(r.deposit)} ·{" "}
            {r.finalizedAt
              ? "Đã thanh lý"
              : r.status === "COMPLETED"
                ? "Đã quyết toán"
                : r.status === "OUTSTANDING"
                  ? "Đã ghi sổ, còn nợ khi quyết toán"
                  : "Chưa quyết toán"}
          </p>
          <p className="break-words">Lý do · {r.reason}</p>
          <p className="whitespace-pre-wrap break-words">
            Biên bản · {r.inspection}
          </p>
          <Settlement id={r.id} />
        </details>
      ))}
    </section>
  );
}
