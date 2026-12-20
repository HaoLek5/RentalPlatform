"use client";
import Link from "next/link";
import { Rating } from "./property-reviews";
import { universities, radii, universityById } from "@rent/shared";
import { CampusMap, kmLabel } from "./area-map";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  House,
  Search,
  MapPin,
  Users,
  Maximize2,
  SlidersHorizontal,
  CalendarDays,
} from "lucide-react";
import {
  marketOptions,
  marketQuery,
  marketPage,
  locationList,
  localDay,
  type MarketPage,
} from "@rent/shared";
import { api } from "@/lib/session";
import { types, vnd } from "../(landlord)/properties/labels";

const control =
  "mt-1.5 w-full min-w-0 rounded-xl border border-stone-200 bg-white p-3 text-sm font-normal disabled:bg-stone-100";
const primary =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-[#146450] px-5 py-3 text-sm font-semibold text-white hover:bg-[#18473f]";
const groups = {
  SPACE: "Không gian",
  FURNITURE: "Nội thất",
  BUILDING_AMENITY: "Tiện ích chung",
  RULE: "Quy định",
};
const get = async (path: string) => (await api.get(path)).data.data;
function Filters({ params }: { params: URLSearchParams }) {
  const router = useRouter();
  const [campus, setCampus] = useState(params.get("campus") ?? "");
  const [province, choose] = useState(params.get("province") ?? "");
  const [error, warn] = useState(false);
  const provinces = useQuery({
    queryKey: ["market-provinces"],
    queryFn: async () =>
      locationList.parse(await get("/locations/provinces")).items,
  });
  const wards = useQuery({
    queryKey: ["market-wards", province],
    enabled: !!province,
    queryFn: async () =>
      locationList.parse(await get("/locations/wards?provinceCode=" + province))
        .items,
  });
  const choices = useQuery({
    queryKey: ["market-options"],
    queryFn: async () => marketOptions.parse(await get("/market/options")),
  });
  const selected = params.get("options")?.split(",") ?? [];
  return (
    <form
      className="grid min-w-0 gap-4 rounded-2xl border border-stone-200 bg-white p-5 text-sm font-semibold"
      onSubmit={(e) => {
        e.preventDefault();
        const values = new FormData(e.currentTarget),
          next = new URLSearchParams();
        values.forEach((v, k) => {
          if (v && k !== "option") next.set(k, String(v));
        });
        const ids = values.getAll("option");
        if (ids.length) next.set("options", ids.join(","));
        const sort = params.get("sort");
        if (next.has("campus") && !params.has("campus"))
          next.set("sort", "distance");
        else if (sort && (sort !== "distance" || next.has("campus")))
          next.set("sort", sort);
        if (!marketQuery.safeParse(Object.fromEntries(next)).success) {
          warn(true);
          return;
        }
        warn(false);
        router.push("/?" + next);
      }}
    >
      <div className="flex justify-between">
        <strong className="flex items-center gap-2 text-base">
          <SlidersHorizontal size={17} />
          Bộ lọc
        </strong>
        <button
          type="button"
          className="text-emerald-800 underline"
          onClick={(e) => {
            e.currentTarget.form?.reset();
            choose("");
            setCampus("");
            warn(false);
            router.push("/");
          }}
        >
          Xóa lọc
        </button>
      </div>
      <label>
        Gần trường
        <select
          className={control}
          name="campus"
          value={campus}
          onChange={(e) => setCampus(e.target.value)}
        >
          <option value="">Không chọn trường</option>
          {universities.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      </label>
      {campus && (
        <>
          <p className="text-xs leading-5 font-normal">
            {universityById(campus)?.name}
          </p>
          <label>
            Bán kính từ trường
            <select
              name="radius"
              className={control}
              defaultValue={params.get("radius") ?? ""}
            >
              <option value="">Mọi khoảng cách</option>
              {radii.map((r) => (
                <option key={r} value={r}>
                  {r} km
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs font-normal text-stone-600">
            Ước tính theo đường thẳng từ vị trí gần đúng. Lọc bán kính sẽ bỏ qua
            tin thiếu tọa độ.
          </p>
        </>
      )}
      <label>
        Tỉnh, thành phố
        <select
          name="province"
          className={control}
          value={province}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">Toàn quốc</option>
          {provinces.data?.map((o) => (
            <option key={o.code} value={o.code}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Phường, xã
        <select
          name="ward"
          key={province + !!wards.data}
          className={control}
          disabled={!province || !wards.data}
          defaultValue={
            province === params.get("province")
              ? (params.get("ward") ?? "")
              : ""
          }
        >
          <option value="">Tất cả</option>
          {wards.data?.map((o) => (
            <option key={o.code} value={o.code}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Loại hình
        <select
          className={control}
          name="type"
          defaultValue={params.get("type") ?? ""}
        >
          <option value="">Tất cả loại hình</option>
          {Object.entries(types).map(([id, label]) => (
            <option value={id} key={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {["Rent", "Area"].map((k) => (
        <fieldset key={k} className="min-w-0">
          <legend>
            {k === "Rent" ? "Giá thuê mỗi tháng (đồng)" : "Diện tích (m²)"}
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {["min", "max"].map((end, i) => (
              <input
                key={end}
                className={control}
                name={end + k}
                aria-label={
                  (k === "Rent" ? "Giá" : "Diện tích") +
                  (i ? " tối đa" : " tối thiểu")
                }
                type="number"
                min="0"
                step={k === "Rent" ? 1 : 0.01}
                placeholder={i ? "Đến" : "Từ"}
                defaultValue={params.get(end + k) ?? ""}
              />
            ))}
          </div>
        </fieldset>
      ))}
      <label>
        Số người ở
        <input
          type="number"
          min="1"
          className={control}
          name="people"
          placeholder="Không giới hạn"
          defaultValue={params.get("people") ?? ""}
        />
      </label>
      <label>
        Cần nhận phòng trước hoặc vào
        <input
          type="date"
          min={localDay()}
          className={control}
          name="by"
          defaultValue={params.get("by") ?? ""}
        />
      </label>
      {Object.entries(groups).map(([group, label]) => {
        const list = choices.data?.filter((o) => o.group === group);
        return list?.length ? (
          <details key={group} open={list.some((o) => selected.includes(o.id))}>
            <summary className="cursor-pointer">{label}</summary>
            {list.map((o) => (
              <label key={o.id} className="mt-3 flex gap-2 font-normal">
                <input
                  name="option"
                  type="checkbox"
                  value={o.id}
                  defaultChecked={selected.includes(o.id)}
                />
                {o.name}
              </label>
            ))}
          </details>
        ) : null;
      })}
      {(provinces.error || wards.error || choices.error) && (
        <p role="alert">Chưa tải đủ bộ lọc. Hãy tải lại trang.</p>
      )}
      {error && (
        <p role="alert" className="text-red-800">
          Kiểm tra khoảng giá, diện tích và các giá trị đã nhập.
        </p>
      )}
      <button className={primary}>
        <Search size={18} />
        Tìm phòng
      </button>
    </form>
  );
}
function Card({
  item: r,
  campus,
}: {
  item: MarketPage["items"][number];
  campus: string | null;
}) {
  const [failed, fail] = useState(false);
  return (
    <article className="relative min-w-0 overflow-hidden rounded-2xl border border-stone-200 bg-white hover:shadow-md">
      <div className="relative grid aspect-[16/10] place-items-center bg-[#e1e9df]">
        {failed ? (
          <House className="text-emerald-800" size={32} />
        ) : (
          <img
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover"
            alt={r.title}
            src={api.getUri({
              url: "/market/" + encodeURIComponent(r.slug) + "/cover",
            })}
            onError={() => fail(true)}
          />
        )}
        <span className="absolute top-3 left-3 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold">
          {types[r.type]}
        </span>
      </div>
      <div className="grid gap-3 p-4 text-sm">
        <div>
          <strong className="text-xl text-[#a54b23]">{vnd(r.rent)}</strong> /
          tháng
        </div>
        <h3 className="break-words text-lg font-bold">
          <Link
            href={
              "/tin/" +
              encodeURIComponent(r.slug) +
              (campus ? "?campus=" + encodeURIComponent(campus) : "")
            }
            className="after:absolute after:inset-0 hover:underline"
          >
            {r.title}
          </Link>
        </h3>
        <Rating rating={r.rating} />
        <p className="flex items-start gap-2 text-stone-600">
          <MapPin size={16} className="shrink-0" />
          {[r.wardName, r.provinceName].filter(Boolean).join(", ")}
        </p>
        <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
          <Maximize2 size={15} />
          {r.area} m² <Users className="ml-3" size={16} />
          {r.maxOccupants} người
        </div>
        <p className="flex items-center gap-2">
          <CalendarDays size={16} />
          {r.available === localDay()
            ? "Có thể nhận ngay"
            : "Từ " + r.available.split("-").reverse().join("/")}
        </p>
      </div>
      {campus && (
        <p className="mx-4 mb-4 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold">
          {r.distanceKm == null
            ? "Chưa có tọa độ"
            : "Cách trường khoảng " + kmLabel(r.distanceKm)}
        </p>
      )}
    </article>
  );
}
export default function Market() {
  const search = useSearchParams(),
    router = useRouter();
  const [expanded, toggle] = useState(false);
  const params = new URLSearchParams(search.toString());
  const valid = marketQuery.safeParse(Object.fromEntries(params)).success;
  const query = useQuery({
    queryKey: ["public-market", params.toString()],
    enabled: valid,
    retry: 1,
    refetchInterval: 60000,
    queryFn: async () => marketPage.parse(await get("/market?" + params)),
  });
  const result = query.data;
  const update = (page: number, sort = params.get("sort") ?? "new") => {
    params.set("page", String(page));
    params.set("sort", sort);
    router.push("/?" + params);
  };
  return (
    <main className="mx-auto max-w-[1440px] px-4 pb-14 sm:px-8">
      <header className="flex items-center justify-between gap-2 py-5">
        <div className="flex items-center gap-2 text-xl font-bold">
          <House size={24} />
          Nhà thuê
        </div>
        <nav className="flex items-center gap-2 sm:gap-4 text-sm font-semibold">
          <Link href="/favorites" className="hover:underline">
            Đã lưu
          </Link>
          <Link href="/listings" className="hidden sm:block">
            Đăng tin
          </Link>
          <Link className={primary} href="/login">
            Đăng nhập
          </Link>
        </nav>
      </header>
      <section className="relative mb-6 overflow-hidden rounded-3xl bg-[#153f37] px-6 py-9 text-white sm:px-10">
        <div
          aria-hidden
          className="absolute -right-6 -bottom-28 h-72 w-72 rounded-t-full border-[36px] border-[#367562]"
        />
        <div
          aria-hidden
          className="absolute top-5 right-36 h-14 w-14 rounded-full bg-[#efb578]"
        />
        <div className="relative max-w-fit rounded-lg bg-[#153f37]/95 pr-3">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Tìm nhà cho thuê
          </h1>
          <p className="mt-3 text-sm text-emerald-50 sm:text-base">
            Chọn khu vực, ngân sách và ngày bạn muốn dọn vào.
          </p>
        </div>
      </section>
      <div className="grid items-start gap-6 md:grid-cols-[276px_minmax(0,1fr)]">
        <aside className="min-w-0">
          <button
            className="mb-3 w-full rounded-xl border bg-white p-3 font-semibold md:hidden"
            aria-expanded={expanded}
            onClick={() => toggle(!expanded)}
          >
            Lọc phòng
          </button>
          <div className={expanded ? "block" : "hidden md:block"}>
            <Filters key={search.toString()} params={params} />
          </div>
        </aside>
        <section className="min-w-0" aria-live="polite">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">
              {result ? result.total + " tin cho thuê" : "Tin cho thuê"}
            </h2>
            <select
              className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm"
              aria-label="Sắp xếp"
              value={params.get("sort") ?? "new"}
              onChange={(e) => update(1, e.target.value)}
            >
              <option value="new">Mới nhất</option>
              <option value="asc">Giá thấp đến cao</option>
              <option value="desc">Giá cao đến thấp</option>
              {params.has("campus") && (
                <option value="distance">Gần trường nhất</option>
              )}
            </select>
          </div>
          {!valid || query.error ? (
            <p role="alert">
              Không thể tải kết quả.{" "}
              <Link href="/" className="underline">
                Xóa bộ lọc
              </Link>{" "}
              hoặc{" "}
              <button className="underline" onClick={() => query.refetch()}>
                thử lại
              </button>
              .
            </p>
          ) : !result ? (
            <p>Đang tìm phòng…</p>
          ) : !result.items.length ? (
            <div className="grid justify-items-center gap-3 rounded-2xl border border-stone-200 bg-white px-5 py-16 text-center">
              <House size={36} />
              <h3 className="text-xl font-bold">
                {search.size ? "Không có tin phù hợp" : "Chưa có tin cho thuê"}
              </h3>
              {search.size ? (
                <Link className="underline" href="/">
                  Xem tất cả tin
                </Link>
              ) : (
                <p>Hãy quay lại khi có phòng mới được đăng.</p>
              )}
            </div>
          ) : (
            <>
              <CampusMap
                key={search.toString()}
                campus={params.get("campus")}
                items={result.items}
              />
              <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-3">
                {result.items.map((item) => (
                  <Card
                    key={item.slug}
                    item={item}
                    campus={params.get("campus")}
                  />
                ))}
              </div>
              {result.total > result.limit && (
                <div className="mt-6 flex items-center justify-center gap-4 text-sm">
                  <button
                    disabled={result.page === 1}
                    className="disabled:opacity-40"
                    onClick={() => update(result.page - 1)}
                  >
                    Trang trước
                  </button>
                  {result.page} / {Math.ceil(result.total / result.limit)}
                  <button
                    disabled={result.page * result.limit >= result.total}
                    className="disabled:opacity-40"
                    onClick={() => update(result.page + 1)}
                  >
                    Trang sau
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
