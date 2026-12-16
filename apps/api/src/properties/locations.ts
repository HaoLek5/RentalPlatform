import { BadRequestException } from "@nestjs/common";
import data from "./locations.json";

const { version, through, source, license } = data;
const regions: Record<string, { name: string; wards: Record<string, string> }> =
  data.regions;
const list = (names: Record<string, string>) => ({
  version,
  through,
  source,
  license,
  items: Object.entries(names)
    .map(([code, name]) => ({ code, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "vi")),
});
export const provinces = list(
  Object.fromEntries(
    Object.entries(regions).map(([code, p]) => [code, p.name]),
  ),
);
export function wards(code: string) {
  const region = regions[code];
  if (!region)
    throw new BadRequestException("Tỉnh hoặc thành phố không hợp lệ.");
  return list(region.wards);
}
export function names(province: string, ward: string) {
  const region = regions[province];
  return {
    provinceName: region?.name ?? null,
    wardName: region?.wards[ward] ?? null,
  };
}
export function validateAddress(province: string, ward: string) {
  if (!names(province, ward).wardName)
    throw new BadRequestException(
      "Phường, xã hoặc đặc khu không thuộc tỉnh thành đã chọn.",
    );
}
