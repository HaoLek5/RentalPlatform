import type { DraftFee } from "@rent/shared";
import { field, secondary, timing } from "../properties/labels";

const groups = {
  WATER: "Nước",
  ELECTRICITY: "Điện",
  INTERNET: "Internet",
  PARKING: "Gửi xe",
  CLEANING: "Vệ sinh",
  MANAGEMENT: "Quản lý",
  OTHER: "Khác",
};
export const methods = {
  METERED: "Theo đồng hồ",
  PER_PERSON: "Theo người",
  PER_QUANTITY: "Theo số lượng",
  FIXED: "Cố định",
  INCLUDED: "Đã bao gồm",
  MANUAL: "Nhập từng kỳ",
};
export const proration = {
  ACTUAL_DAYS: "Theo ngày thực tế",
  FULL_PERIOD: "Trọn kỳ",
};
export function options(labels: Record<string, string>) {
  return Object.entries(labels).map(([key, value]) => (
    <option key={key} value={key}>
      {value}
    </option>
  ));
}
export function defaults(category: DraftFee["category"]): DraftFee {
  const meter = category === "WATER" || category === "ELECTRICITY";
  return {
    category,
    name: category === "OTHER" ? "" : groups[category],
    billingMethod: meter ? "METERED" : "FIXED",
    unitPrice: "",
    unitLabel: meter ? (category === "WATER" ? "m³" : "kWh") : "phòng",
    quantity: null,
    prorationPolicy: meter ? "NOT_APPLICABLE" : "ACTUAL_DAYS",
    billingTiming: "POSTPAID",
  };
}
export function Fees({
  fees,
  onChange,
  single,
}: {
  single?: "create" | "edit" | "room";
  fees: DraftFee[];
  onChange: (fees: DraftFee[]) => void;
}) {
  return (
    <>
      {fees.map((f, i) => {
        const patch = (changes: Partial<DraftFee>) =>
          onChange(
            fees.map((row, n) => (n === i ? { ...row, ...changes } : row)),
          );
        function method(billingMethod: DraftFee["billingMethod"]) {
          const special = ["METERED", "INCLUDED", "MANUAL"].includes(
            billingMethod,
          );
          patch({
            billingMethod,
            quantity: billingMethod === "PER_QUANTITY" ? "1" : null,
            prorationPolicy: special ? "NOT_APPLICABLE" : "ACTUAL_DAYS",
            unitPrice:
              special && billingMethod !== "METERED" ? "0" : f.unitPrice,
            unitLabel:
              billingMethod === "PER_PERSON"
                ? "người"
                : billingMethod === "METERED"
                  ? defaults(f.category).unitLabel
                  : billingMethod === "PER_QUANTITY"
                    ? "suất"
                    : "phòng",
          });
        }
        return (
          <div
            key={i}
            className="grid gap-4 rounded-xl bg-stone-50 p-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <label>
              Nhóm phí
              <select
                disabled={!!f.serviceId || (!!single && single !== "create")}
                className={field}
                value={f.category}
                onChange={(e) =>
                  patch(defaults(e.target.value as DraftFee["category"]))
                }
              >
                {options(groups)}
              </select>
            </label>
            <label>
              Tên phí
              <input
                name="feeName"
                disabled={single === "room"}
                required
                maxLength={100}
                className={field}
                value={f.name}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            <label>
              Cách tính
              <select
                className={field}
                name="method"
                disabled={!!f.serviceId || (!!single && single !== "create")}
                value={f.billingMethod}
                onChange={(e) =>
                  method(e.target.value as DraftFee["billingMethod"])
                }
              >
                {options(methods)}
              </select>
            </label>
            <label>
              Đơn giá (₫)
              <input
                name="price"
                className={field}
                required
                inputMode="decimal"
                disabled={["INCLUDED", "MANUAL"].includes(f.billingMethod)}
                value={f.unitPrice}
                onChange={(e) =>
                  patch({ unitPrice: e.target.value.replace(",", ".") })
                }
              />
            </label>
            <label>
              Đơn vị
              <input
                disabled={!!f.serviceId || (!!single && single !== "create")}
                required
                maxLength={30}
                className={field}
                value={f.unitLabel}
                onChange={(e) => patch({ unitLabel: e.target.value })}
              />
            </label>
            {f.quantity !== null && (
              <label>
                Số lượng
                <input
                  required
                  className={field}
                  inputMode="decimal"
                  value={f.quantity}
                  onChange={(e) =>
                    patch({ quantity: e.target.value.replace(",", ".") })
                  }
                />
              </label>
            )}
            <label>
              Thu phí
              <select
                className={field}
                value={f.billingTiming}
                onChange={(e) =>
                  patch({
                    billingTiming: e.target.value as DraftFee["billingTiming"],
                  })
                }
              >
                {options(timing)}
              </select>
            </label>
            {f.prorationPolicy !== "NOT_APPLICABLE" && (
              <label>
                Tháng lẻ
                <select
                  className={field}
                  value={f.prorationPolicy}
                  onChange={(e) =>
                    patch({
                      prorationPolicy: e.target
                        .value as DraftFee["prorationPolicy"],
                    })
                  }
                >
                  {options(proration)}
                </select>
              </label>
            )}
            {!single && (
              <button
                type="button"
                className="self-end py-3 text-rose-800"
                onClick={() => onChange(fees.filter((_, n) => n !== i))}
              >
                Bỏ phí
              </button>
            )}
          </div>
        );
      })}
      {!single && (
        <button
          className={secondary + " justify-self-start"}
          type="button"
          onClick={() => onChange([...fees, defaults("WATER")])}
        >
          Thêm phí
        </button>
      )}
    </>
  );
}
