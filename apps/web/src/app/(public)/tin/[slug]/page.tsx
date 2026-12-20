"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { FavoriteButton } from "../../favorite-button";
import { PropertyReviews, Rating } from "../../property-reviews";
import { Booking } from "./booking";
import { AreaMap } from "../../area-map";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Phone,
  House,
} from "lucide-react";
import {
  listingDetail,
  listingContact,
  localDay,
  type ListingDetail,
} from "@rent/shared";
import {
  api,
  authenticated,
  SessionExpired,
  syncEvent,
  tabChannel,
} from "@/lib/session";
import { types, vnd } from "../../../(landlord)/properties/labels";
import axios from "axios";

const groups = {
  SPACE: "Không gian",
  FURNITURE: "Nội thất",
  BUILDING_AMENITY: "Tiện ích chung",
  RULE: "Quy định",
};
const panel = "min-w-0 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6";
const action =
  "flex w-full items-center justify-center gap-2 rounded-xl bg-[#146450] px-4 py-3 font-bold text-white hover:bg-[#18473f]";
function Contact({ slug }: { slug: string }) {
  const [phone, setPhone] = useState<{
    data?: { phone: string | null };
    error?: boolean;
    isFetching?: boolean;
    login?: boolean;
  }>({});
  useEffect(() => {
    const clear = () => setPhone({});
    const channel = tabChannel();
    channel?.addEventListener("message", clear);
    window.addEventListener(syncEvent, clear);
    window.addEventListener("pagehide", clear);
    return () => {
      channel?.removeEventListener("message", clear);
      window.removeEventListener(syncEvent, clear);
      window.removeEventListener("pagehide", clear);
    };
  }, []);
  async function reveal() {
    setPhone({ isFetching: true });
    try {
      const data = listingContact.parse(
        await authenticated("/market/" + encodeURIComponent(slug) + "/contact"),
      );
      setPhone({ data });
    } catch (e) {
      setPhone(e instanceof SessionExpired ? { login: true } : { error: true });
    }
  }
  if (phone.login)
    return (
      <Link
        href={"/login?listing=" + encodeURIComponent(slug)}
        className={action}
      >
        Đăng nhập để xem số
      </Link>
    );
  if (phone.data && !phone.error)
    return phone.data.phone ? (
      <a
        className={action}
        href={"tel:" + phone.data.phone.replace(/[^+0-9]/g, "")}
      >
        <Phone size={18} />
        {phone.data.phone}
      </a>
    ) : (
      <p>Chủ trọ chưa cung cấp số điện thoại.</p>
    );
  return (
    <>
      {phone.error && (
        <p role="alert">Chưa xem được liên hệ. Hãy tải lại tin.</p>
      )}
      <button className={action} disabled={phone.isFetching} onClick={reveal}>
        <Phone size={18} />
        {phone.isFetching ? "Đang kiểm tra…" : "Xem số điện thoại"}
      </button>
    </>
  );
}
function Gallery({ item }: { item: ListingDetail }) {
  const [index, select] = useState(0);
  const [broken, setBroken] = useState<number[]>([]);
  const url = (pos: number) =>
    api.getUri({
      url: "/market/" + encodeURIComponent(item.slug) + "/photos/" + pos,
    });
  const count = item.photos.length;
  const pos = item.photos[index];
  return (
    <section aria-label="Thư viện ảnh" className="min-w-0">
      <div className="relative grid aspect-[4/3] max-h-[520px] w-full place-items-center overflow-hidden rounded-2xl bg-[#153f37]">
        {broken.includes(pos) ? (
          <p className="text-sm text-white">Không tải được ảnh</p>
        ) : (
          <img
            key={pos}
            className="absolute h-full w-full object-contain"
            src={url(pos)}
            alt={item.title + " · Ảnh " + (index + 1)}
            onError={() => setBroken((prev) => [...prev, pos])}
          />
        )}
        {[-1, 1].map((d) => (
          <button
            key={d}
            aria-label={d < 0 ? "Ảnh trước" : "Ảnh sau"}
            className={
              "absolute top-1/2 -translate-y-1/2 rounded-full bg-white/95 p-2 " +
              (d < 0 ? "left-3" : "right-3")
            }
            onClick={() => select((index + d + count) % count)}
          >
            {d < 0 ? <ChevronLeft /> : <ChevronRight />}
          </button>
        ))}
        <span
          aria-live="polite"
          className="absolute right-3 bottom-3 rounded-full bg-black/65 px-3 py-1 text-sm text-white"
        >
          {index + 1} / {count}
        </span>
      </div>
      <div className="mt-3 flex gap-2 overflow-x-auto p-1">
        {item.photos.map((p, i) => (
          <button
            className={
              "h-16 w-24 shrink-0 overflow-hidden rounded-lg " +
              (index === i
                ? "ring-2 ring-emerald-800 ring-offset-2"
                : "opacity-75")
            }
            aria-label={"Chọn ảnh " + (i + 1)}
            aria-pressed={index === i}
            key={p}
            onClick={() => select(i)}
          >
            <img
              loading="lazy"
              className="h-full w-full object-cover"
              src={url(p)}
              alt=""
            />
          </button>
        ))}
      </div>
    </section>
  );
}
function Content({ item: r }: { item: ListingDetail }) {
  return (
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Gallery item={r} />
      <aside
        className={
          panel +
          " grid gap-4 lg:sticky lg:top-5 lg:col-start-2 lg:row-span-2 lg:row-start-1"
        }
      >
        <span className="text-sm font-semibold text-emerald-800">
          {types[r.type]}
        </span>
        <h1 className="text-2xl font-bold break-words">{r.title}</h1>
        <a href="#danh-gia" className="justify-self-start hover:underline">
          <Rating rating={r.rating} />
        </a>
        <p className="flex gap-2 text-sm text-stone-600">
          <MapPin size={17} className="shrink-0" />
          {[r.wardName, r.provinceName].filter(Boolean).join(", ") ||
            "Chưa có khu vực"}
        </p>
        <p>
          <strong className="text-2xl text-[#a54b23]">{vnd(r.rent)}</strong> /
          tháng
        </p>
        <dl className="grid gap-3 border-y border-stone-200 py-4 text-sm">
          {Object.entries({
            "Tiền cọc": r.deposit === null ? "Chưa nêu" : vnd(r.deposit),
            "Diện tích": r.area + " m²",
            "Sức chứa": r.maxOccupants + " người",
            "Nhận phòng":
              r.available === localDay()
                ? "Ngay hôm nay"
                : r.available.split("-").reverse().join("/"),
          }).map(([k, v]) => (
            <div className="flex flex-wrap justify-between gap-2" key={k}>
              <dt>{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        <Booking slug={r.slug} title={r.title} />
        <Contact slug={r.slug} />
        <FavoriteButton slug={r.slug} />
      </aside>
      <section className={panel + " grid gap-5 break-words"}>
        <AreaMap point={r.point} />
        <h2 className="text-xl font-bold">Mô tả</h2>
        <p className="whitespace-pre-wrap">{r.description}</p>
        {Object.entries(groups).map(([key, label]) => {
          const items = r.options.filter((o) => o.group === key);
          return items.length ? (
            <div key={key}>
              <h2 className="mb-3 text-lg font-bold">{label}</h2>
              <ul className="flex flex-wrap gap-2">
                {items.map((o) => (
                  <li
                    className="max-w-full rounded-xl bg-emerald-50 px-3 py-2 text-sm"
                    key={o.id}
                  >
                    {o.name}
                  </li>
                ))}
              </ul>
            </div>
          ) : null;
        })}
        <h2 className="border-t border-stone-200 pt-5 text-xl font-bold">
          Phí dịch vụ
        </h2>
        {r.fees?.length ? (
          <>
            <p className="text-sm text-stone-600">
              Đơn giá tại lần đăng hoặc cập nhật tin gần nhất.
            </p>
            <dl className="grid gap-3">
              {r.fees.map((f, i) => (
                <div key={i} className="flex flex-wrap justify-between gap-2">
                  <dt>{f.name}</dt>
                  <dd className="font-semibold">
                    {f.billingMethod === "INCLUDED"
                      ? "Đã gồm trong tiền thuê"
                      : f.billingMethod === "MANUAL"
                        ? "Theo thực tế"
                        : Number(f.unitPrice).toLocaleString("vi-VN", {
                            maximumFractionDigits: 4,
                          }) +
                          " ₫ / " +
                          f.unitLabel +
                          (f.billingMethod === "PER_QUANTITY" && f.quantity
                            ? " × " + f.quantity
                            : "")}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <p>Chưa có thông tin phí. Hãy hỏi chủ trọ trước khi thuê.</p>
        )}
      </section>
      <PropertyReviews key={r.slug} slug={r.slug} />
    </div>
  );
}
export default function Detail() {
  const { slug } = useParams<{ slug: string }>();
  const q = useQuery({
    queryKey: ["market-detail", slug],
    retry: false,
    gcTime: 0,
    refetchInterval: 60000,
    queryFn: async () =>
      listingDetail.parse(
        (await api.get("/market/" + encodeURIComponent(slug))).data.data,
      ),
  });
  return (
    <main className="mx-auto max-w-6xl px-4 pb-12 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3 py-6">
        <Link href="/" className="flex items-center gap-2 text-xl font-bold">
          <House />
          Nhà thuê
        </Link>
        <Link
          className="flex items-center gap-2 text-sm font-semibold"
          href="/"
        >
          <ArrowLeft size={17} />
          Tìm phòng
        </Link>
      </header>
      {q.error ? (
        <section className={panel} role="alert">
          {axios.isAxiosError(q.error) && q.error.response?.status === 404 ? (
            "Tin không còn hiển thị."
          ) : (
            <>
              Không tải được tin.{" "}
              <button className="underline" onClick={() => q.refetch()}>
                Thử lại
              </button>
            </>
          )}
        </section>
      ) : q.data ? (
        <Content key={slug + q.data.version} item={q.data} />
      ) : (
        <p>Đang tải tin…</p>
      )}
    </main>
  );
}
