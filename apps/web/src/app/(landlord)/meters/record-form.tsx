import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { meterValue, type MeterRow, type MeterSheet } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { field, secondary } from "../properties/labels";

const actions = {
  INSTALL: "Lắp đồng hồ",
  REPLACEMENT: "Thay đồng hồ",
  RESET: "Đặt lại đồng hồ",
  MOVE_IN: "Chốt nhận phòng",
  MOVE_OUT: "Chốt trả phòng",
  RATE_CHANGE: "Chốt đổi giá",
};
export type Action = keyof typeof actions;
export type Task = {
  type: MeterRow["type"];
  meter?: MeterRow;
  action: Action;
  contract: MeterSheet["contract"];
};
const vietnam = (ms: number) =>
  new Date(ms + 7 * 3600000).toISOString().slice(0, 19);
export function RecordForm({
  task,
  path,
  close,
}: {
  task: Task;
  path: string;
  close: (notice: string) => Promise<void>;
}) {
  const { type, meter: m, contract, action } = task;
  const swap = action === "REPLACEMENT" || action === "RESET";
  const title = actions[action] + " · " + (type === "WATER" ? "Nước" : "Điện");
  const [issue, warn] = useState("");
  const [now] = useState(() => vietnam(Date.now()));
  const last = m?.readings[0]?.at ?? m?.installedAt;
  const min = last ? vietnam(Date.parse(last)) : undefined;
  const date =
    action === "MOVE_IN" && contract && contract.moveIn !== now.slice(0, 10)
      ? contract.moveIn +
        "T" +
        (min?.startsWith(contract.moveIn) ? min.slice(11) : "12:00:00")
      : now;
  const submit = useMutation({
    mutationFn: async (data: object) => {
      await authenticated(
        path + (m ? "/" + m.id + (swap ? "/events" : "/marks") : ""),
        { method: "POST", data },
      );
    },
    onSuccess: () => close("Đã lưu · " + title),
  });
  return (
    <form
      className="mx-auto grid max-w-2xl gap-5 rounded-2xl border bg-white p-5 text-sm font-medium"
      onSubmit={(e) => {
        e.preventDefault();
        warn("");
        const form = new FormData(e.currentTarget);
        const get = (name: string) => String(form.get(name) ?? "").trim();
        const at = new Date(get("at") + "+07:00").toISOString();
        const value = get("value").replace(",", ".");
        const initialValue = get("initial").replace(",", ".");
        const serialNumber = get("serial") || null;
        if (
          (m && !meterValue.safeParse(value).success) ||
          ((!m || swap) && !meterValue.safeParse(initialValue).success)
        )
          return warn(
            "Nhập chỉ số không âm, tối đa 11 chữ số nguyên và 3 số lẻ.",
          );
        const reason = get("reason");
        if (swap && !reason) return warn("Hãy ghi lý do đóng chu kỳ.");
        if (
          !confirm(
            title +
              " · " +
              get("at").replace("T", " ") +
              " · " +
              (swap ? value + " → " + initialValue : m ? value : initialValue) +
              ". Xác nhận lưu?",
          )
        )
          return;
        const common = { at, updatedAt: m?.updatedAt };
        submit.mutate(
          !m
            ? { at, type, initialValue, serialNumber }
            : swap
              ? {
                  ...common,
                  event: action,
                  finalValue: value,
                  initialValue,
                  reason,
                  serialNumber,
                }
              : { ...common, contractId: contract?.id, kind: action, value },
        );
      }}
    >
      <h2 className="text-xl font-bold">{title}</h2>
      {m && (
        <p>
          Chỉ số gần nhất {m.readings[0]?.value ?? m.initialValue} · Sê-ri{" "}
          {m.serialNumber ?? "Chưa ghi"}
        </p>
      )}
      {swap && (
        <p className="rounded-xl bg-amber-50 p-4">
          Hệ thống đóng chu kỳ hiện tại và bắt đầu chu kỳ mới cùng thời điểm.{" "}
          {action === "RESET"
            ? "Giữ nguyên số sê-ri."
            : "Ghi số sê-ri của thiết bị mới nếu có."}
        </p>
      )}
      {m && !swap && (
        <p>
          Hợp đồng {contract?.code} · Ngày nhận phòng {contract?.moveIn}.{" "}
          {action === "MOVE_OUT"
            ? "Thao tác này chỉ chốt chỉ số, hợp đồng vẫn còn hiệu lực."
            : action === "RATE_CHANGE"
              ? "Sau khi chốt, mở hợp đồng để đổi giá cùng ngày."
              : ""}
        </p>
      )}
      <fieldset disabled={submit.isPending} className="grid min-w-0 gap-4">
        <label>
          Ngày giờ ghi (Việt Nam)
          <input
            className={field}
            type="datetime-local"
            name="at"
            step="1"
            min={min}
            defaultValue={date}
            required
          />
        </label>
        {m && (
          <label>
            {swap ? "Chỉ số cuối chu kỳ cũ" : "Chỉ số đồng hồ"}
            <input
              name="value"
              inputMode="decimal"
              className={field}
              required
            />
          </label>
        )}
        {(!m || swap) && (
          <>
            {action !== "RESET" && (
              <label>
                Số sê-ri (nếu có)
                <input name="serial" maxLength={80} className={field} />
              </label>
            )}
            <label>
              Chỉ số đầu chu kỳ mới
              <input
                name="initial"
                inputMode="decimal"
                className={field}
                required
              />
            </label>
          </>
        )}
        {swap && (
          <label>
            Lý do
            <textarea
              className={field}
              name="reason"
              maxLength={500}
              required
            />
          </label>
        )}
      </fieldset>
      {(issue || submit.error) && (
        <p role="alert" className="text-rose-800">
          {issue || errorText(submit.error)}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <button
          disabled={submit.isPending}
          className={secondary}
          type="button"
          onClick={() => close("")}
        >
          Hủy
        </button>
        <Button disabled={submit.isPending}>Xác nhận lưu</Button>
      </div>
    </form>
  );
}
