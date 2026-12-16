import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ImagePlus,
  Star,
  Trash2,
  ZoomIn,
} from "lucide-react";
import { gallery, imageLimit, type Gallery } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { secondary } from "./labels";
import type { TabProps } from "./asset-panel";

function PrivatePhoto({
  url,
  alt,
  zoom,
}: {
  url: string;
  alt: string;
  zoom: () => void;
}) {
  const [source, set] = useState("");
  const [error, report] = useState(false);
  useEffect(() => {
    let objectUrl = "";
    const controller = new AbortController();
    authenticated(url, { responseType: "blob", signal: controller.signal })
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        set(objectUrl);
      })
      .catch(() => {
        if (!controller.signal.aborted) report(true);
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);
  return (
    <button
      className="group relative block w-full cursor-zoom-in overflow-hidden rounded-t-xl bg-stone-100"
      aria-label={alt}
      onClick={zoom}
      disabled={!source}
    >
      {source ? (
        <>
          <img
            alt={alt}
            src={source}
            className="aspect-[4/3] w-full object-cover"
          />
          <ZoomIn
            className="absolute right-2 bottom-2 rounded-md bg-black/50 p-1 text-white"
            size={26}
          />
        </>
      ) : (
        <span className="grid aspect-[4/3] place-items-center">
          {error ? "Không thể tải ảnh" : "Đang tải…"}
        </span>
      )}
    </button>
  );
}
const tool =
  "inline-flex size-9 cursor-pointer items-center justify-center rounded-lg hover:bg-emerald-50 disabled:opacity-30";
export function PhotoGallery({
  path,
  archived,
  busy,
  setBusy,
  committed,
}: TabProps) {
  const file = useRef<HTMLInputElement>(null);
  const cache = useQueryClient();
  const queryKey = ["gallery", path];
  const list = useQuery({
    queryKey,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async () => gallery.parse(await authenticated(path)),
  });
  const [error, report] = useState(""),
    [notice, tell] = useState(""),
    [remove, confirm] = useState(""),
    [zoom, view] = useState("");
  const photos = list.data;
  async function write(method: string, data: object, success: string, id = "") {
    if (busy) return;
    setBusy(true);
    report("");
    tell("");
    try {
      const result = gallery.parse(
        await authenticated(path + (id ? "/" + id : ""), {
          method,
          data,
          timeout: 45000,
        }),
      );
      cache.setQueryData(queryKey, result);
      committed();
      tell(success);
    } catch (err) {
      report(errorText(err));
      await list.refetch();
    } finally {
      setBusy(false);
      confirm("");
    }
  }
  async function upload(image?: File) {
    if (!photos || !image) return;
    if (image.size > imageLimit) {
      report("Ảnh vượt giới hạn 10 MiB.");
      return;
    }
    const data = new FormData();
    data.append("updatedAt", photos.updatedAt);
    data.append("file", image);
    await write("POST", data, "Đã thêm ảnh.");
  }
  function order(g: Gallery, index: number, dir: number) {
    const ids = g.items.map((o) => o.id);
    const to = index + dir;
    [ids[index], ids[to]] = [ids[to], ids[index]];
    const coverId = dir
      ? (g.items.find((o) => o.isCover)?.id ?? ids[0])
      : ids[index];
    void write(
      "PATCH",
      { updatedAt: g.updatedAt, ids, coverId },
      dir ? "Đã sắp xếp ảnh." : "Đã đổi ảnh bìa.",
    );
  }
  if (!photos)
    return list.error ? (
      <p className="p-5" role="alert">
        {errorText(list.error)}{" "}
        <button className={secondary} onClick={() => list.refetch()}>
          Thử lại
        </button>
      </p>
    ) : (
      <p className="p-5">Đang tải ảnh…</p>
    );
  if (zoom)
    return (
      <div className="p-4">
        <button className={secondary} onClick={() => view("")}>
          <ArrowLeft size={16} />
          Về bộ ảnh
        </button>
        <div className="mt-3 [&_button]:cursor-zoom-out [&_img]:max-h-[60vh] [&_img]:object-contain">
          <PrivatePhoto
            url={path + "/" + zoom}
            alt="Ảnh phóng to"
            zoom={() => view("")}
          />
        </div>
      </div>
    );
  return (
    <div className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <strong>{photos.items.length} ảnh · Chỉ bạn xem được</strong>
          <p className="mt-1 text-stone-600">
            JPEG, PNG hoặc WebP tĩnh, tối đa 10 MiB mỗi ảnh. Ảnh đầu tiên được
            chọn làm bìa.
          </p>
        </div>
        {!archived && (
          <>
            <input
              ref={file}
              type="file"
              hidden
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const image = e.target.files?.[0];
                e.target.value = "";
                void upload(image);
              }}
            />
            <Button disabled={busy} onClick={() => file.current?.click()}>
              <ImagePlus size={17} />
              Thêm ảnh
            </Button>
          </>
        )}
      </div>
      {error && (
        <p
          className="mt-4 rounded-lg bg-rose-50 p-3 text-rose-900"
          role="alert"
        >
          {error}
        </p>
      )}
      <p role="status" className="mt-3 text-emerald-800">
        {busy ? "Đang lưu…" : notice}
      </p>
      <ul className="mt-3 grid gap-4 sm:grid-cols-2">
        {photos.items.map(({ id, isCover }, i) => (
          <li
            key={id}
            className="overflow-hidden rounded-xl border border-stone-200"
          >
            <div className="relative">
              <PrivatePhoto
                url={path + "/" + id}
                alt={"Xem ảnh " + (i + 1)}
                zoom={() => view(id)}
              />
              {isCover && (
                <span className="pointer-events-none absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-emerald-950 px-3 py-1 text-xs font-semibold text-white">
                  <Star size={13} />
                  Ảnh bìa
                </span>
              )}
            </div>
            {!archived && (
              <fieldset
                disabled={busy}
                className="flex flex-wrap items-center justify-between gap-1 px-2 py-2"
              >
                {remove === id ? (
                  <>
                    <span>Gỡ ảnh này?</span>
                    <button className={secondary} onClick={() => confirm("")}>
                      Hủy
                    </button>
                    <Button
                      className="bg-rose-800 hover:bg-rose-900"
                      onClick={() =>
                        write(
                          "DELETE",
                          { updatedAt: photos.updatedAt },
                          "Đã gỡ ảnh.",
                          id,
                        )
                      }
                    >
                      Gỡ ảnh
                    </Button>
                  </>
                ) : (
                  <>
                    <div>
                      <button
                        className={tool}
                        aria-label={"Đưa ảnh " + (i + 1) + " lên"}
                        disabled={i === 0}
                        onClick={() => order(photos, i, -1)}
                      >
                        <ArrowLeft size={17} />
                      </button>
                      <button
                        className={tool}
                        aria-label={"Đưa ảnh " + (i + 1) + " xuống"}
                        disabled={i === photos.items.length - 1}
                        onClick={() => order(photos, i, 1)}
                      >
                        <ArrowRight size={17} />
                      </button>
                    </div>
                    {isCover ? (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-800">
                        <Check size={14} />
                        Đang làm bìa
                      </span>
                    ) : (
                      <button
                        className="cursor-pointer rounded-lg px-2 py-2 text-xs font-bold hover:bg-emerald-50"
                        onClick={() => order(photos, i, 0)}
                      >
                        Đặt làm bìa
                      </button>
                    )}
                    <button
                      aria-label={"Gỡ ảnh " + (i + 1)}
                      className={tool + " text-rose-800"}
                      onClick={() => confirm(id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </>
                )}
              </fieldset>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
