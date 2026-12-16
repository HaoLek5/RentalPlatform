import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { localDay, rateChange, type OwnerLease } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { field } from "../properties/labels";

export function RateForm({ lease }: { lease: OwnerLease }) {
  const choices = lease.fees.filter(
    (f) =>
      f.effectiveTo === lease.endDate &&
      !["INCLUDED", "MANUAL"].includes(f.billingMethod),
  );
  const [id, select] = useState(choices[0]?.id);
  const [price, setPrice] = useState(""),
    [date, setDate] = useState(""),
    [reason, explain] = useState(""),
    [issue, warn] = useState("");
  const cache = useQueryClient();
  const fee = choices.find((f) => f.id === id);
  const change = useMutation({
    mutationFn: async () =>
      authenticated("/leases/" + lease.id + "/fees/" + id + "/rates", {
        method: "POST",
        data: {
          updatedAt: lease.updatedAt,
          unitPrice: price,
          effectiveFrom: date,
          reason,
        },
      }),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ["leases"] });
    },
  });
  if (!fee) return null;
  return (
    <details className="rounded-xl border p-4 text-sm">
      <summary className="cursor-pointer font-semibold text-emerald-900">
        Điều chỉnh giá dịch vụ
      </summary>
      <form
        className="mt-4 grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          warn("");
          const result = rateChange.safeParse({
            updatedAt: lease.updatedAt,
            unitPrice: price,
            effectiveFrom: date,
            reason,
          });
          if (!result.success) return warn("Kiểm tra ngày, đơn giá và lý do.");
          if (
            confirm(
              "Chốt " +
                fee.name +
                " từ " +
                fee.unitPrice +
                " thành " +
                price +
                " ₫/" +
                fee.unitLabel +
                " kể từ " +
                date +
                " cho " +
                lease.code +
                "?",
            )
          )
            change.mutate();
        }}
      >
        <label>
          Khoản phí
          <select
            className={field}
            name="rateFee"
            value={id}
            onChange={(e) => {
              select(e.target.value);
              setPrice("");
              setDate("");
              warn("");
              change.reset();
            }}
          >
            {choices.map((f) => (
              <option value={f.id} key={f.id}>
                {f.name} · {f.unitPrice} ₫/{f.unitLabel}
              </option>
            ))}
          </select>
        </label>
        <p>
          Phiên bản cuối bắt đầu ngày {fee.effectiveFrom}. Giá mới áp dụng từ
          ngày được chọn, giữ nguyên các kỳ trước.
        </p>
        {fee.billingMethod === "METERED" && (
          <p className="text-amber-900">
            Đổi giá giữa tháng cần chỉ số đổi giá đã duyệt đúng ngày.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            Đơn giá mới (₫)
            <input
              required
              name="newPrice"
              inputMode="decimal"
              className={field}
              value={price}
              onChange={(e) => setPrice(e.target.value.replace(",", "."))}
            />
          </label>
          <label>
            Ngày hiệu lực
            <input
              required
              name="effective"
              type="date"
              min={localDay()}
              className={field}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
        </div>
        <label>
          Lý do thay đổi
          <input
            required
            name="reason"
            maxLength={500}
            className={field}
            value={reason}
            onChange={(e) => explain(e.target.value)}
          />
        </label>
        {(issue || change.error) && (
          <p role="alert" className="text-rose-800">
            {issue || errorText(change.error)}
          </p>
        )}
        <Button disabled={change.isPending}>Chốt giá mới</Button>
      </form>
    </details>
  );
}
