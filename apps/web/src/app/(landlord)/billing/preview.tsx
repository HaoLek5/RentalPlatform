import { Detail } from "./detail";
import { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  billPreview,
  previewInput,
  type BillPreview,
  type ExtraCharge,
  type PreviewInput,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { SaveDraft } from "./register";
import { field, secondary, vnd } from "../properties/labels";

const date = (day: string) => day.split("-").reverse().join("/");

async function calculate(id: string, input: PreviewInput) {
  return billPreview.parse(
    await authenticated("/contracts/" + id + "/billing-preview", {
      method: "POST",
      data: input,
    }),
  );
}
export function Preview({
  id,
  period,
  owner,
  property,
}: {
  property: string;
  id: string;
  period: string;
  owner: string;
}) {
  const query = useQuery({
    queryKey: ["billing", owner, id, period],
    queryFn: () => calculate(id, { period, manual: [], extras: [] }),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });
  if (query.error)
    return (
      <p role="alert">
        {errorText(query.error)}{" "}
        <button className={secondary} onClick={() => query.refetch()}>
          Thử lại
        </button>
      </p>
    );
  return query.data ? (
    <Estimate
      key={JSON.stringify(query.data.problems)}
      initial={query.data}
      owner={owner}
      property={property}
    />
  ) : (
    <p role="status">Đang tính các khoản thu…</p>
  );
}
function Estimate({
  initial,
  owner,
  property,
}: {
  initial: BillPreview;
  owner: string;
  property: string;
}) {
  const [savedInput, remember] = useState<PreviewInput>({
    period: initial.period,
    manual: [],
    extras: [],
  });
  const [manual, setManual] = useState<Record<string, string>>({}),
    [repairIds, pick] = useState<string[]>([]),
    [extras, setExtras] = useState<ExtraCharge[]>([]),
    [dirty, edit] = useState(false),
    [issue, warn] = useState(""),
    [result, show] = useState(initial);
  const update = useMutation({
    mutationFn: (input: PreviewInput) => calculate(initial.contract.id, input),
    onSuccess: (bill, input) => {
      remember(input);
      show(bill);
      edit(false);
    },
  });
  function change(rows: ExtraCharge[]) {
    setExtras(rows);
    edit(true);
    warn("");
  }
  const ready = !dirty && !update.isPending && !update.error;
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1fr_340px]">
      <section className="grid min-w-0 gap-5">
        {ready && result.problems.length > 0 && (
          <div
            role="alert"
            className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950"
          >
            <strong>Chưa đủ dữ liệu để chốt tổng</strong>
            <ul className="my-2 list-disc space-y-1 pl-5">
              {result.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <Link className="underline" href="/usage" target="_blank">
              Đối chiếu điện nước ↗
            </Link>
          </div>
        )}
        <div className="min-w-0 rounded-2xl border bg-white">
          <header className="flex flex-wrap items-start justify-between gap-3 p-5">
            <div>
              <h2 className="break-all text-lg font-bold">
                Phòng {result.contract.room}
              </h2>
              <p className="text-xs text-stone-600">{result.contract.code}</p>
            </div>
            <div className="text-sm">
              Hạn dự kiến <strong>{date(result.dueDate)}</strong>
            </div>
          </header>
          {ready ? (
            result.lines.map((l, i) => <Detail key={i} line={l} />)
          ) : (
            <p className="border-t p-5 text-sm" role="status">
              {update.isPending
                ? "Đang tính lại…"
                : "Chọn Tính lại để xem kết quả mới."}
            </p>
          )}
        </div>
      </section>
      <form
        className="grid min-w-0 gap-4 rounded-2xl border bg-white p-5 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          warn("");
          const parsed = previewInput.safeParse({
            period: result.period,
            manual: result.manualFees
              .filter((f) => manual[f.feeId]?.trim())
              .map((f) => ({
                feeId: f.feeId,
                amount: manual[f.feeId]!.trim(),
              })),
            repairIds,
            extras,
          });
          if (!parsed.success)
            return warn(
              parsed.error.issues[0]?.message ?? "Kiểm tra khoản nhập tay.",
            );
          update.mutate(parsed.data);
        }}
      >
        <h2 className="text-lg font-bold">Bảng tính tháng {result.period}</h2>
        <fieldset disabled={update.isPending} className="grid min-w-0 gap-4">
          {!!result.repairs?.length && (
            <div className="grid gap-2">
              <strong>Bảo trì đã xác nhận</strong>
              {result.repairs.map((r) => (
                <label key={r.id}>
                  <input
                    type="checkbox"
                    checked={repairIds.includes(r.id)}
                    onChange={(e) => {
                      pick(
                        e.target.checked
                          ? [...repairIds, r.id]
                          : repairIds.filter((id) => id !== r.id),
                      );
                      edit(true);
                      warn("");
                    }}
                  />{" "}
                  {r.name} · {vnd(r.amount)}
                </label>
              ))}
              <p>
                Chọn khoản đưa vào hóa đơn rồi tính lại. Không nhập lại dưới
                dạng phụ thu.
              </p>
            </div>
          )}
          {result.manualFees.map((f) => (
            <label key={f.feeId}>
              {f.name} · {f.period} (₫)
              <input
                name="manual"
                className={field}
                placeholder="Nhập 0 nếu miễn phí"
                inputMode="numeric"
                value={manual[f.feeId] ?? ""}
                onChange={(e) => {
                  edit(true);
                  warn("");
                  setManual({ ...manual, [f.feeId]: e.target.value });
                }}
              />
            </label>
          ))}
          {extras.map((item, i) => {
            const patch = (value: Partial<ExtraCharge>) =>
              change(
                extras.map((v, n) => (i === n ? { ...item, ...value } : v)),
              );
            return (
              <div
                key={i}
                className="grid min-w-0 gap-2 rounded-xl bg-stone-50 p-3"
              >
                <div className="flex items-center justify-between">
                  <strong>
                    {item.type === "DISCOUNT" ? "Giảm giá" : "Phụ thu"}
                  </strong>
                  <button
                    type="button"
                    className="p-1 text-rose-800"
                    onClick={() => change(extras.filter((_, n) => i !== n))}
                  >
                    Bỏ
                  </button>
                </div>
                <label>
                  Tên khoản
                  <input
                    name="extraName"
                    className={field}
                    required
                    maxLength={120}
                    value={item.name}
                    onChange={(e) => patch({ name: e.target.value })}
                  />
                </label>
                <label>
                  Số tiền (₫)
                  <input
                    name="extraAmount"
                    required
                    className={field}
                    inputMode="numeric"
                    value={item.amount}
                    onChange={(e) => patch({ amount: e.target.value })}
                  />
                </label>
              </div>
            );
          })}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={secondary}
              onClick={() =>
                change([...extras, { type: "SURCHARGE", name: "", amount: "" }])
              }
            >
              + Phụ thu
            </button>
            <button
              type="button"
              className={secondary}
              onClick={() =>
                change([...extras, { type: "DISCOUNT", name: "", amount: "" }])
              }
            >
              + Giảm giá
            </button>
          </div>
          {(issue || update.error) && (
            <p role="alert" className="text-rose-800">
              {issue || errorText(update.error)}
            </p>
          )}
          <Button>{update.isPending ? "Đang tính…" : "Tính lại"}</Button>
        </fieldset>
        {ready && (
          <div aria-live="polite" className="grid gap-2 border-t pt-4">
            <p className="flex flex-wrap justify-between gap-2">
              <span>
                {result.totalAmount === null
                  ? "Các dòng đã tính"
                  : "Trước giảm giá"}
              </span>
              <strong>{vnd(result.subtotal)}</strong>
            </p>
            <p className="flex flex-wrap justify-between gap-2">
              Giảm giá <strong>{vnd(result.discountTotal)}</strong>
            </p>
            <div className="mt-1 rounded-xl bg-emerald-50 p-4 text-emerald-950">
              Tổng phải thu
              <strong className="block break-words text-2xl">
                {result.totalAmount === null
                  ? "Chưa xác định"
                  : vnd(result.totalAmount)}
              </strong>
            </div>
          </div>
        )}
        {ready && result.totalAmount !== null && (
          <SaveDraft
            owner={owner}
            property={property}
            input={savedInput}
            id={result.contract.id}
          />
        )}
        <p className="text-xs text-stone-600">
          Các khoản nhập tay chỉ được lưu khi tạo nháp. Kiểm tra lại từng dòng
          trước khi phát hành.
        </p>
      </form>
    </div>
  );
}
