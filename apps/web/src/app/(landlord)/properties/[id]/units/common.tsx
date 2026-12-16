import { vnd } from "../../labels";
import type { PropertyView, UnitView } from "@rent/shared";
export type Panel =
  | { mode: "new" }
  | { mode: "batch"; room?: UnitView }
  | { mode: "detail" | "edit" | "status"; room: UnitView }
  | { mode: "property"; property: PropertyView };
export type Saved = (message: string, created: boolean) => Promise<void>;
export const statuses = {
  READY: "Sẵn sàng",
  MAINTENANCE: "Bảo trì",
  INACTIVE: "Tạm ngưng",
  ARCHIVED: "Đã lưu trữ",
};
export function Badge({ status }: { status: UnitView["status"] }) {
  return (
    <span
      className={
        "rounded-full px-3 py-1 text-xs font-semibold " +
        (status === "READY"
          ? "bg-emerald-50 text-emerald-800"
          : status === "MAINTENANCE"
            ? "bg-amber-50 text-amber-900"
            : "bg-stone-100 text-stone-600")
      }
    >
      {statuses[status]}
    </span>
  );
}

export function RoomInfo({ room: o }: { room: UnitView }) {
  const fields = [
    ["Diện tích", o.area + " m²"],
    ["Sức chứa", o.maxOccupants + " người"],
    ["Giá thuê gợi ý", vnd(o.suggestedRent) + " / tháng"],
    [
      "Tiền cọc",
      o.suggestedDeposit == null ? "Chưa xác định" : vnd(o.suggestedDeposit),
    ],
    ["Tầng", o.floor],
    ["Phòng ngủ", o.bedroomCount],
    ["Phòng tắm", o.bathroomCount],
    ["Tin đăng", o.published ? "Đang đăng" : "Không có tin đang đăng"],
  ];
  return (
    <div className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xl font-bold wrap-anywhere">Phòng {o.code}</h3>
        <Badge status={o.status} />
      </div>
      {o.name && <p className="mt-1 wrap-anywhere">{o.name}</p>}
      <p className="mt-3 font-semibold">
        {o.occupied ? "Đang có người thuê" : "Đang trống"}
        {o.scheduled && " · Sắp nhận phòng"}
      </p>
      {o.scheduled && o.status === "MAINTENANCE" && (
        <p className="mt-2 rounded-lg bg-amber-50 p-3 text-amber-900">
          Phòng đang bảo trì và có lịch nhận phòng sắp tới.
        </p>
      )}
      <dl className="mt-5 grid grid-cols-2 gap-4">
        {fields.map(([key, value]) => (
          <div key={key} className="min-w-0 wrap-anywhere">
            <dt className="text-stone-600">{key}</dt>
            <dd className="mt-1 font-semibold">{value ?? "Chưa nhập"}</dd>
          </div>
        ))}
      </dl>
      {o.description && (
        <p className="mt-4 whitespace-pre-line wrap-anywhere">
          {o.description}
        </p>
      )}
    </div>
  );
}
