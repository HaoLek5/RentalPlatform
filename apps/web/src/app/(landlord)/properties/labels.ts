import type { PropertyView } from "@rent/shared";

export const types = {
  BOARDING_HOUSE: "Khu phòng trọ",
  MINI_APARTMENT: "Chung cư mini",
  APARTMENT: "Căn hộ",
  WHOLE_HOUSE: "Nhà nguyên căn",
  RENTAL_BUILDING: "Tòa nhà cho thuê",
};
export const states = {
  ACTIVE: "Đang hoạt động",
  INACTIVE: "Tạm ngưng",
  ARCHIVED: "Đã lưu trữ",
};
export const visibility = {
  APPROXIMATE: "Chỉ hiện vị trí gần đúng",
  APPOINTMENT_ONLY: "Chỉ hiện khi có lịch hẹn",
  PUBLIC: "Công khai địa chỉ",
};
export const timing = { PREPAID: "Trả trước", POSTPAID: "Trả sau" };
export const field =
  "mt-1.5 block min-h-11 w-full min-w-0 rounded-lg border border-stone-300 bg-white px-3 py-2 font-normal text-[#163b36] disabled:bg-stone-100 disabled:text-stone-600";
export const secondary =
  "inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-4 py-2 text-sm font-semibold hover:bg-emerald-50 disabled:opacity-50";
export const address = (o: PropertyView) =>
  [
    o.addressLine,
    o.wardName ?? "Mã " + o.wardCode,
    o.provinceName ?? "Mã " + o.provinceCode,
  ].join(", ");
export const vnd = (s: string) => BigInt(s).toLocaleString("vi-VN") + " ₫";
export const path = "/properties";
