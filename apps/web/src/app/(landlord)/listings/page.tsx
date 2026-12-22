"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ImageIcon, Search, ChevronRight, House } from "lucide-react";
import {
  listingUnit,
  listingAction,
  listingStatuses,
  type ListingAction,
  type ListingRow,
  type ListingUnit,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { OwnerPage } from "../properties/owner-page";
import { field, secondary, vnd } from "../properties/labels";

const path = "/owner/listings";
const current = (r: ListingUnit) =>
  r.listings.find((l) =>
    ["DRAFT", "PAUSED", "PUBLISHED", "BLOCKED"].includes(l.status),
  ) ?? r.listings.find((l) => l.status === "EXPIRED");
const date = (s: string) => s.slice(0, 10).split("-").reverse().join("/");

function Photo({
  room,
  photo,
}: {
  room: ListingUnit;
  photo: ListingUnit["photos"][number];
}) {
  const url =
    "/" +
    photo.source +
    "/" +
    (photo.source === "units" ? room.id : room.propertyId) +
    "/media/" +
    photo.id;
  const q = useQuery({
    queryKey: ["listing-image", url],
    gcTime: 0,
    staleTime: 60000,
    retry: false,
    queryFn: async () =>
      (await authenticated(url, { responseType: "blob" })) as Blob,
  });
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!q.data) return;
    const u = URL.createObjectURL(q.data);
    setSrc(u);
    return () => URL.revokeObjectURL(u);
  }, [q.data]);
  return src ? (
    <img
      src={src}
      alt=""
      className="absolute inset-0 h-full w-full object-cover"
    />
  ) : (
    <span className="absolute inset-0 grid place-items-center text-xs text-stone-600">
      {q.error ? "Lỗi tải ảnh" : <ImageIcon />}
    </span>
  );
}
function Status({ item }: { item?: ListingRow }) {
  return (
    <span
      className={
        "rounded-md px-2 py-1 text-xs font-semibold " +
        (item?.status === "PUBLISHED"
          ? "bg-emerald-100 text-emerald-900"
          : "bg-stone-100 text-stone-700")
      }
    >
      {!item
        ? "Chưa chia sẻ"
        : item.status === "PUBLISHED"
          ? item.slug.startsWith("share-") && !item.expiresAt
            ? "Đang chia sẻ"
            : "Liên kết cũ đã tắt"
          : listingStatuses[item.status]}
    </span>
  );
}
function Edit({ room: r, owner }: { room: ListingUnit; owner: string }) {
  const listing = current(r);
  const live = listing?.status === "PUBLISHED";
  const shared =
    live && !listing.expiresAt && listing.slug.startsWith("share-");
  const [images, select] = useState(
    (listing?.photos ?? []).filter((id) => r.photos.some((m) => m.id === id)),
  );
  const [warning, warn] = useState("");
  const [closing, close] = useState(false);
  const cache = useQueryClient();
  const change = useMutation({
    mutationFn: (data: ListingAction) =>
      authenticated(path + "/" + r.id, { method: "POST", data }),
    onSuccess: async (_, data) => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["owner-listings", owner] }),
        cache.invalidateQueries({ queryKey: ["units"] }),
      ]);
      cache.setQueryData(
        ["listing-feedback", owner, r.id],
        {
          SAVE: "Đã lưu nội dung.",
          PUBLISH: "Đã cập nhật trang phòng.",
          PAUSE: "Đã thu hồi liên kết.",
          CLOSE: "Đã đóng tin và lưu lịch sử.",
        }[data.action],
      );
    },
  });
  const notice = useQuery<string>({
    queryKey: ["listing-feedback", owner, r.id],
    enabled: false,
    gcTime: 0,
  });
  const reset = () => {
    warn("");
    change.reset();
    cache.setQueryData(["listing-feedback", owner, r.id], "");
  };
  const canEdit = !r.blocker && listing?.status !== "BLOCKED";
  const first = r.photos.find((p) => p.id === images[0]);
  const [price, setPrice] = useState(listing?.askingRent ?? r.rent);
  const [title, setTitle] = useState(listing?.title ?? "");
  return (
    <div className="grid min-w-0 content-start gap-4 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold">
            {r.property} · {r.code}
          </h2>
          <p className="mt-1 text-stone-600">
            {r.area} m² · Giá gợi ý {vnd(r.rent)}/tháng
          </p>
        </div>
        <Status item={listing} />
      </header>
      {r.blocker && (
        <p className="rounded-lg bg-amber-50 p-3 text-amber-950">{r.blocker}</p>
      )}
      {listing?.moderationReason && (
        <p className="break-words rounded-lg bg-red-50 p-3 text-red-900">
          Lý do khóa · {listing.moderationReason}
        </p>
      )}
      {shared ? (
        <div className="flex flex-wrap gap-4">
          <Link className="underline" href={"/tin/" + listing.slug}>
            Xem trang phòng
          </Link>
          <button
            type="button"
            className={secondary}
            onClick={async () => {
              const url = location.origin + "/tin/" + listing.slug;
              try {
                await navigator.clipboard.writeText(url);
                cache.setQueryData(
                  ["listing-feedback", owner, r.id],
                  "Đã sao chép liên kết.",
                );
              } catch {
                window.prompt("Sao chép liên kết", url);
              }
            }}
          >
            Sao chép liên kết
          </button>
        </div>
      ) : (
        live && (
          <p>Liên kết cũ đã tắt. Hãy tạo liên kết riêng để gửi cho khách.</p>
        )
      )}
      <form
        className="grid min-w-0 gap-4"
        onChange={reset}
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const action =
            (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
            "PUBLISH"
              ? "PUBLISH"
              : "SAVE";
          const parsed = listingAction.safeParse({
            action,
            current: listing
              ? { id: listing.id, updatedAt: listing.updatedAt }
              : null,
            title,
            description: form.get("description"),
            askingRent: price,
            askingDeposit: form.get("deposit") || null,
            availableFrom: form.get("available"),
            photos: images,
          });
          if (!parsed.success) {
            warn(
              "Kiểm tra nội dung, ngày nhận phòng và số tiền nguyên đồng. Giá thuê phải lớn hơn 0.",
            );
            return;
          }
          if (action === "PUBLISH" && images.length < 3) {
            warn("Chọn ít nhất 3 ảnh để chia sẻ.");
            return;
          }
          change.mutate(parsed.data);
        }}
      >
        {canEdit ? (
          <fieldset
            className="grid min-w-0 gap-4 rounded-2xl border border-stone-200 bg-white p-4 sm:p-6"
            disabled={change.isPending}
          >
            <label>
              Tiêu đề trang phòng
              <input
                className={field}
                name="title"
                placeholder="Ví dụ, phòng có ban công gần trường"
                required
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <label>
                Giá thuê mỗi tháng (đồng)
                <input
                  className={field}
                  inputMode="numeric"
                  name="rent"
                  pattern="[1-9][0-9]{0,17}"
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </label>
              <label>
                Tiền cọc (đồng)
                <input
                  className={field}
                  inputMode="numeric"
                  name="deposit"
                  pattern="0|[1-9][0-9]{0,17}"
                  placeholder="Chưa xác định"
                  defaultValue={
                    listing ? (listing.askingDeposit ?? "") : (r.deposit ?? "")
                  }
                />
              </label>
            </div>
            <label>
              Ngày có thể nhận phòng
              <input
                type="date"
                className={field}
                name="available"
                required
                min={r.earliest ?? undefined}
                defaultValue={
                  listing && listing.availableFrom >= (r.earliest ?? "")
                    ? listing.availableFrom
                    : (r.earliest ?? "")
                }
              />
            </label>
            <label>
              Mô tả
              <textarea
                className={field}
                name="description"
                required
                rows={4}
                maxLength={4000}
                defaultValue={listing?.description ?? r.description}
                placeholder="Không gian, tiện ích, dịch vụ và quy định…"
              />
            </label>
            <p className="text-xs text-stone-600">
              Ai có liên kết cũng xem được nội dung và ảnh. Tránh ghi số điện
              thoại, địa chỉ chính xác hoặc thông tin cư dân.
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>Ảnh chia sẻ · Đã chọn {images.length}</strong>
              <Link
                className="underline"
                href={"/properties/" + r.propertyId + "/units"}
              >
                Quản lý ảnh phòng
              </Link>
            </div>
            <p className="text-stone-600">
              Chọn ít nhất 3 ảnh. Ảnh chọn đầu tiên là ảnh bìa.
            </p>
            <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">
              {r.photos.map((p, i) => {
                const position = images.indexOf(p.id);
                const label =
                  (p.source === "units" ? "Phòng" : "Khu trọ") +
                  " · " +
                  (i + 1);
                return (
                  <button
                    type="button"
                    aria-label={label}
                    aria-pressed={position >= 0}
                    key={p.id}
                    onClick={() => {
                      reset();
                      select(
                        position < 0
                          ? [...images, p.id]
                          : images.filter((id) => id !== p.id),
                      );
                    }}
                    className={
                      "relative aspect-[4/3] overflow-hidden rounded-xl bg-stone-100 " +
                      (position >= 0 ? "ring-2 ring-emerald-700" : "")
                    }
                  >
                    <Photo room={r} photo={p} />
                    <span className="absolute inset-x-0 bottom-0 bg-black/65 py-1 text-xs text-white">
                      {position === 0 ? "Ảnh bìa" : label}
                    </span>
                    {position >= 0 && (
                      <span className="absolute right-2 top-2 rounded-full bg-emerald-800 p-1 text-white">
                        <Check size={16} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {r.photos.length < 3 && (
              <p className="text-amber-900">
                Cần bổ sung ảnh phòng hoặc khu trọ trước khi đăng. Bạn vẫn có
                thể lưu nháp.
              </p>
            )}
            {first && (
              <div className="flex min-w-0 items-center gap-3 rounded-xl bg-stone-50 p-3">
                <div className="relative h-20 w-24 shrink-0 overflow-hidden rounded-lg">
                  <Photo room={r} photo={first} />
                </div>
                <div className="min-w-0">
                  <small>Xem trước</small>
                  <p className="break-words font-semibold">
                    {title || "Tiêu đề trang phòng"}
                  </p>
                  <p className="break-all font-bold text-emerald-800">
                    {/^\d{1,18}$/.test(price) ? vnd(price) : "—"} / tháng
                  </p>
                </div>
              </div>
            )}
            <p className="text-stone-600">
              Liên kết có hiệu lực đến khi bạn thu hồi hoặc phòng được thuê. Bật
              lại sẽ tạo liên kết mới.
            </p>
            <div className="flex flex-wrap gap-2">
              {!live && (
                <button className={secondary} value="SAVE">
                  {listing?.status === "PAUSED" ? "Lưu thay đổi" : "Lưu nháp"}
                </button>
              )}
              <Button value="PUBLISH">
                {shared ? "Cập nhật trang phòng" : "Tạo liên kết riêng"}
              </Button>
            </div>
          </fieldset>
        ) : (
          listing && (
            <p className="break-words">
              {listing.title} · {vnd(listing.askingRent)}
            </p>
          )
        )}
        {listing && listing.status !== "BLOCKED" && (
          <fieldset
            disabled={change.isPending}
            className="flex flex-wrap items-center gap-3"
          >
            {live && (
              <button
                type="button"
                className={secondary}
                onClick={() =>
                  change.mutate({
                    id: listing.id,
                    updatedAt: listing.updatedAt,
                    action: "PAUSE",
                  })
                }
              >
                Thu hồi liên kết
              </button>
            )}
            {closing ? (
              <>
                <span>Tin đã đóng chỉ có thể xem lại.</span>
                <button type="button" onClick={() => close(false)}>
                  Hủy
                </button>
                <button
                  type="button"
                  className="font-semibold text-red-800"
                  onClick={() =>
                    change.mutate({
                      id: listing.id,
                      updatedAt: listing.updatedAt,
                      action: "CLOSE",
                    })
                  }
                >
                  Xác nhận đóng tin
                </button>
              </>
            ) : (
              <button
                type="button"
                className="text-red-800"
                onClick={() => close(true)}
              >
                Đóng tin
              </button>
            )}
          </fieldset>
        )}
        {warning || change.error ? (
          <p role="alert" className="text-red-800">
            {warning || errorText(change.error)}
          </p>
        ) : (
          notice.data && <p role="status">{notice.data}</p>
        )}
      </form>
      {r.listings.some((l) => l.id !== listing?.id) && (
        <section className="grid gap-2">
          <h3 className="font-semibold">Lịch sử tin</h3>
          {r.listings
            .filter((l) => l.id !== listing?.id)
            .map((l) => (
              <details
                key={l.id}
                className="break-words rounded-xl border bg-white p-4"
              >
                <summary className="cursor-pointer">
                  <Status item={l} /> {l.title}
                </summary>
                <p className="mt-3">
                  {vnd(l.askingRent)} · Nhận từ {date(l.availableFrom)}
                </p>
                <p className="whitespace-pre-wrap">{l.description}</p>
              </details>
            ))}
        </section>
      )}
    </div>
  );
}
function Dashboard({ owner }: { owner: string }) {
  const params = useSearchParams();
  const [selected, choose] = useState(params.get("unit"));
  const [search, filter] = useState("");
  const q = useQuery({
    queryKey: ["owner-listings", owner],
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () => listingUnit.array().parse(await authenticated(path)),
  });
  if (q.isPending) return <p>Đang tải phòng…</p>;
  if (q.error) return <p role="alert">{errorText(q.error)}</p>;
  const rooms = q.data.filter((r) =>
    (r.property + " " + r.code)
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const room = selected ? q.data.find((r) => r.id === selected) : rooms[0];
  return (
    <section className="grid min-w-0 gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Chia sẻ phòng</h1>
        <button
          className={secondary}
          disabled={q.isFetching}
          onClick={() => void q.refetch()}
        >
          Tải lại danh sách
        </button>
      </header>
      {!q.data.length ? (
        <p>
          Chưa có phòng.{" "}
          <Link href="/properties" className="underline">
            Quản lý khu trọ
          </Link>
        </p>
      ) : (
        <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[310px_minmax(0,1fr)]">
          <aside className="min-w-0 rounded-2xl border border-stone-200 bg-white p-3">
            <label className="flex items-center gap-2 rounded-xl bg-stone-100 px-3">
              <Search size={17} />
              <input
                aria-label="Tìm khu hoặc phòng"
                className="min-w-0 flex-1 bg-transparent py-3 text-sm"
                placeholder="Tìm khu hoặc phòng"
                value={search}
                onChange={(e) => {
                  filter(e.target.value);
                  choose(null);
                }}
              />
            </label>
            <div className="mt-2 grid max-h-56 gap-2 overflow-auto lg:max-h-[65vh]">
              {rooms.map((r) => (
                <button
                  key={r.id}
                  className={
                    "grid min-w-0 gap-2 rounded-xl p-3 text-left text-sm " +
                    (r.id === room?.id
                      ? "bg-emerald-50 ring-1 ring-inset ring-emerald-700"
                      : "hover:bg-stone-50")
                  }
                  onClick={() => choose(r.id)}
                >
                  <span className="flex items-center gap-2">
                    <House size={17} />
                    <strong className="min-w-0 flex-1 break-words">
                      {r.property} · {r.code}
                    </strong>
                    <ChevronRight size={15} />
                  </span>
                  <span>
                    <Status item={current(r)} />
                  </span>
                  <small>{r.blocker ?? "Nhận từ " + date(r.earliest!)}</small>
                </button>
              ))}
            </div>
          </aside>
          {room ? (
            <Edit
              key={room.id + current(room)?.updatedAt}
              room={room}
              owner={owner}
            />
          ) : (
            <p>Không tìm thấy phòng phù hợp.</p>
          )}
        </div>
      )}
    </section>
  );
}
export default function Listings() {
  return (
    <Suspense fallback={<p>Đang tải…</p>}>
      <OwnerPage>{(id) => <Dashboard owner={id} />}</OwnerPage>
    </Suspense>
  );
}
