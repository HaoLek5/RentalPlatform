export const universities = [
  {
    id: "hcmut-ltk",
    name: "Đại học Bách khoa TP.HCM · Cơ sở Lý Thường Kiệt",
    latitude: 10.7734,
    longitude: 106.6608,
  },
  {
    id: "hcmus-nvc",
    name: "Đại học Khoa học Tự nhiên TP.HCM · Cơ sở Nguyễn Văn Cừ",
    latitude: 10.7629,
    longitude: 106.6822,
  },
] as const;
export const radii = [1, 2, 3, 5, 10] as const;
export const universityById = (id?: string | null) =>
  universities.find((item) => item.id === id);
export type MapPoint = { lat: number; lon: number };
export function distanceKm(a: MapPoint, b: MapPoint) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((a.lon - b.lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}
