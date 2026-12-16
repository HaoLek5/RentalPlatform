import type { PropertyView } from "@rent/shared";
import { address, types, states, timing, visibility, vnd } from "./labels";
export function Details({ item: o }: { item: PropertyView }) {
  const rows = [
    ["Địa chỉ", address(o)],
    ["Hiển thị khi đăng tin", visibility[o.addressVisibility]],
    ["Số liên hệ", o.contactPhone],
    ["Tọa độ", o.latitude && o.latitude + ", " + o.longitude],
    ["Thu tiền thuê", timing[o.defaultRentTiming]],
    ["Ngày nhắc thu", o.billingReminderDay],
    ["Hạn đóng tiền", o.paymentDueDay],
    ...(o.house
      ? [
          ["Diện tích", o.house.area + " m²"],
          ["Sức chứa", o.house.maxOccupants + " người"],
          ["Giá thuê gợi ý", vnd(o.house.suggestedRent)],
          [
            "Tiền cọc gợi ý",
            o.house.suggestedDeposit == null
              ? "Chưa xác định"
              : vnd(o.house.suggestedDeposit),
          ],
        ]
      : [["Số phòng", o.unitCount]]),
    ["Mô tả", o.description],
  ];
  return (
    <div className="space-y-5 p-5 sm:p-7">
      <div>
        <p className="text-sm text-emerald-800">
          {types[o.type]} · {states[o.status]}
        </p>
        <h3 className="mt-1 text-2xl font-bold wrap-anywhere">{o.name}</h3>
      </div>
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        {rows.map(([key, value]) => (
          <div key={key} className={key === "Mô tả" ? "sm:col-span-2" : ""}>
            <dt className="text-stone-600">{key}</dt>
            <dd className="mt-1 font-semibold whitespace-pre-line wrap-anywhere">
              {value ?? "Chưa nhập"}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
