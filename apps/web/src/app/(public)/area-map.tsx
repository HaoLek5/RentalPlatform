"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  universities,
  universityById,
  distanceKm,
  type MapPoint,
  type MarketPage,
} from "@rent/shared";
export const kmLabel = (km: number) =>
  km < 0.1
    ? "dưới 0,1 km"
    : km.toLocaleString("vi-VN", {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }) + " km";
export function AreaMap({ point }: { point: MapPoint | null }) {
  const campus = useSearchParams().get("campus");
  const [open, setOpen] = useState(false);
  if (!point)
    return (
      <p className="text-sm text-stone-600">
        Chủ trọ chưa ghim vị trí. Chưa thể ước tính khoảng cách đến trường.
      </p>
    );
  const { lat, lon } = point;
  const box = [lon - 0.012, lat - 0.009, lon + 0.012, lat + 0.009]
    .map((n) => n.toFixed(4))
    .join(",");
  const src =
    "https://www.openstreetmap.org/export/embed.html?bbox=" +
    box +
    "&layer=mapnik&marker=" +
    lat +
    "," +
    lon;
  const rows = universities
    .map((u) => ({
      ...u,
      km: distanceKm(point, { lat: u.latitude, lon: u.longitude }),
    }))
    .sort((a, b) => a.km - b.km);
  return (
    <section className="grid min-w-0 gap-3 border-b border-stone-200 pb-5">
      <h2 className="text-xl font-bold">Vị trí và trường đại học</h2>
      <p className="text-sm text-stone-600">
        Khoảng cách đường thẳng ước tính từ vị trí gần đúng. Quãng đường đi thực
        tế có thể dài hơn.
      </p>
      {rows.map((u) => (
        <div
          key={u.id}
          className={
            "flex flex-wrap items-center justify-between gap-2 rounded-xl p-3 text-sm " +
            (u.id === campus ? "bg-emerald-100" : "bg-stone-50")
          }
        >
          <span className="min-w-[150px] flex-1">{u.name}</span>
          <strong>{kmLabel(u.km)}</strong>
        </div>
      ))}
      <button
        className="rounded-xl border border-emerald-800 px-4 py-3 font-semibold"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? "Đóng bản đồ" : "Xem khu vực trên OpenStreetMap"}
      </button>
      {open && (
        <>
          <iframe
            title="Bản đồ khu vực gần đúng"
            className="h-80 w-full rounded-xl border"
            src={src}
            referrerPolicy="no-referrer"
          />
          <div className="flex flex-wrap justify-between gap-2 text-xs">
            <a
              href={
                "https://www.openstreetmap.org/?mlat=" +
                lat +
                "&mlon=" +
                lon +
                "#map=15/" +
                lat +
                "/" +
                lon
              }
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              Mở bản đồ lớn
            </a>
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noreferrer"
            >
              © OpenStreetMap contributors
            </a>
          </div>
        </>
      )}
    </section>
  );
}
export function CampusMap({
  campus,
  items,
}: {
  campus: string | null;
  items: MarketPage["items"];
}) {
  const school = universityById(campus);
  const [selected, select] = useState(0);
  if (!school) return null;
  const groups = new Map<string, typeof items>();
  for (const item of items) {
    if (!item.point || item.distanceKm == null) continue;
    const key = item.point.lat + "," + item.point.lon;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const clusters = [...groups.values()];
  if (!clusters.length)
    return <p className="mb-4">Các tin trên trang này chưa có tọa độ.</p>;
  const active = clusters[selected] ?? clusters[0];
  const span = Math.max(1, ...clusters.map((c) => c[0].distanceKm ?? 0));
  return (
    <section className="mb-5 grid min-w-0 gap-4 rounded-2xl border border-stone-200 bg-white p-4 xl:grid-cols-2">
      <div className="relative mx-auto aspect-square w-full max-w-80 overflow-hidden rounded-2xl bg-[#edf5ee]">
        <svg
          viewBox="0 0 300 300"
          className="absolute inset-0 w-full"
          aria-hidden="true"
        >
          {[40, 80, 120].map((r) => (
            <circle
              key={r}
              cx="150"
              cy="150"
              r={r}
              fill="none"
              stroke="#a3c9be"
              strokeDasharray="5 3"
            />
          ))}
          <path d="M150 18V282 M18 150H282" stroke="#afcfc4" />
          <text x="150" y="14" textAnchor="middle" fontSize="11" fill="#20564c">
            Bắc
          </text>
          <circle cx="150" cy="150" r="6" fill="#b55c26" />
        </svg>
        {clusters.map(([r], i) => {
          const p = r.point!;
          const angle = Math.atan2(
            (p.lon - school.longitude) *
              Math.cos((school.latitude * Math.PI) / 180),
            p.lat - school.latitude,
          );
          const length = (40 * (r.distanceKm ?? 0)) / span;
          return (
            <button
              key={r.slug}
              aria-label={"Khu vực " + (i + 1)}
              aria-pressed={active === clusters[i]}
              onClick={() => select(i)}
              className={
                "absolute grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white text-sm font-bold text-white shadow " +
                (active === clusters[i] ? "z-10 bg-[#99431e]" : "bg-[#146450]")
              }
              style={{
                left: 50 + Math.sin(angle) * length + "%",
                top: 50 - Math.cos(angle) * length + "%",
              }}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <div className="grid min-w-0 content-start gap-3 text-sm">
        <h3 className="text-lg font-bold">{school.name}</h3>
        <p className="text-stone-600">
          Trường ở tâm sơ đồ. Vòng ngoài cách trường {kmLabel(span)}. Chỉ hiển
          thị các khu vực gần đúng trên trang này.
        </p>
        <label>
          Chọn khu vực
          <select
            className="mt-1 w-full rounded-xl border border-stone-200 p-2"
            value={clusters.indexOf(active)}
            onChange={(e) => select(Number(e.target.value))}
          >
            {clusters.map((c, i) => (
              <option key={c[0].slug} value={i}>
                {i + 1} · {kmLabel(c[0].distanceKm!)} · {c.length} tin
              </option>
            ))}
          </select>
        </label>
        <ul className="grid max-h-40 gap-2 overflow-auto">
          {active.map((r) => (
            <li key={r.slug}>
              <Link
                className="block break-words font-semibold underline"
                href={
                  "/tin/" + encodeURIComponent(r.slug) + "?campus=" + school.id
                }
              >
                {r.title}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
