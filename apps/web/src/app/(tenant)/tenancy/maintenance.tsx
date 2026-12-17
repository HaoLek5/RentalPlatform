"use client";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  imageLimit,
  repairView,
  repairInput,
  repairPhotoLimit,
  repairCategories,
  repairLocations,
  repairPriorities,
  repairStatuses,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { field, secondary } from "@/app/(landlord)/properties/labels";

const options = (choices: Record<string, string>) =>
  Object.entries(choices).map(([key, text]) => (
    <option key={key} value={key}>
      {text}
    </option>
  ));
function Photo({ path, index }: { path: string; index: number }) {
  const [url, setUrl] = useState("");
  const q = useQuery({
    queryKey: ["maintenance-photo", path],
    enabled: false,
    retry: false,
    gcTime: 0,
    queryFn: async () =>
      (await authenticated(path, { responseType: "blob" })) as Blob,
  });
  useEffect(() => {
    if (!q.data) return;
    const src = URL.createObjectURL(q.data);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [q.data]);
  if (url)
    return (
      <img
        className="max-h-96 max-w-full rounded-lg object-contain"
        src={url}
        alt={"Ảnh báo hỏng " + index}
      />
    );
  return (
    <button
      className="underline"
      disabled={q.isFetching}
      onClick={() => void q.refetch()}
    >
      {q.error ? "Thử tải lại ảnh" : "Xem ảnh"} {index}
    </button>
  );
}
export function Maintenance({ contractId }: { contractId: string }) {
  const path = "/leases/" + contractId + "/maintenance";
  const [notice, setNotice] = useState("");
  const [open, setOpen] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const key = useRef("");
  const query = useQuery({
    queryKey: ["maintenance", contractId],
    enabled: open,
    retry: false,
    gcTime: 0,
    queryFn: async () => repairView.array().parse(await authenticated(path)),
  });
  const submit = useMutation({
    mutationFn: (data: FormData) =>
      authenticated(path, { method: "POST", data }),
    onSuccess: async () => {
      key.current = "";
      form.current?.reset();
      setNotice("Đã gửi yêu cầu bảo trì.");
      await query.refetch();
    },
  });
  return (
    <details
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="min-w-0 rounded-xl border p-4 text-sm"
    >
      <summary className="cursor-pointer font-bold">
        Báo hỏng và theo dõi bảo trì
      </summary>
      <form
        className="my-4"
        ref={form}
        onChange={() => {
          key.current = "";
          setNotice("");
          submit.reset();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (submit.isPending) return;
          setNotice("");
          const data = new FormData(e.currentTarget);
          const files = (
            e.currentTarget.elements.namedItem("photos") as HTMLInputElement
          ).files;
          data.delete("photos");
          if (files && files.length > repairPhotoLimit)
            return setNotice("Chọn tối đa 5 ảnh.");
          for (const file of Array.from(files ?? [])) {
            if (
              !file.size ||
              file.size > imageLimit ||
              !["image/jpeg", "image/png", "image/webp"].includes(file.type)
            )
              return setNotice(
                "Cần ảnh JPEG, PNG hoặc WebP hợp lệ, tối đa 10 MB mỗi ảnh.",
              );
          }
          key.current ||= crypto.randomUUID();
          data.set("id", key.current);
          if (!repairInput.safeParse(Object.fromEntries(data)).success)
            return setNotice("Vui lòng điền tiêu đề và mô tả sự cố.");
          for (const file of Array.from(files ?? []))
            data.append("photos", file);
          submit.mutate(data);
        }}
      >
        <fieldset className="grid min-w-0 gap-3" disabled={submit.isPending}>
          <label>
            Tiêu đề
            <input
              className={field}
              name="title"
              placeholder="Ví dụ, vòi nước bị rò"
              maxLength={150}
              required
            />
          </label>
          <div className="grid min-w-0 gap-3 sm:grid-cols-3">
            <label>
              Hạng mục
              <select
                className={field}
                name="category"
                required
                defaultValue=""
              >
                <option value="" disabled>
                  Chọn hạng mục
                </option>
                {options(repairCategories)}
              </select>
            </label>
            <label>
              Vị trí
              <select className={field} name="location">
                {options(repairLocations)}
              </select>
            </label>
            <label>
              Mức ưu tiên
              <select className={field} name="priority">
                {options(repairPriorities)}
              </select>
            </label>
          </div>
          <label>
            Mô tả sự cố
            <textarea
              className={field}
              name="description"
              rows={3}
              maxLength={2000}
              required
              placeholder="Vị trí cụ thể, hiện trạng và thời điểm phát hiện"
            />
          </label>
          <label>
            Thời gian thuận tiện (tùy chọn)
            <input
              className={field}
              name="preferredTime"
              maxLength={200}
              placeholder="Ví dụ, sau 18 giờ ngày mai"
            />
          </label>
          <label className="min-w-0">
            Ảnh đính kèm (tùy chọn)
            <input
              className={field + " min-w-0 max-w-full"}
              name="photos"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
            />
          </label>
          <p className="text-stone-600">
            Tối đa 5 ảnh JPEG, PNG hoặc WebP, mỗi ảnh tối đa 10 MB. Chủ trọ có
            thể xem các ảnh này.
          </p>
          <Button>{submit.isPending ? "Đang gửi…" : "Gửi báo hỏng"}</Button>
        </fieldset>
        {notice && (
          <p role="status" className="mt-2 font-medium">
            {notice}
          </p>
        )}
        {submit.error && (
          <p role="alert" className="mt-2 text-red-800">
            {errorText(submit.error)}
          </p>
        )}
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <h3 className="font-semibold">Yêu cầu của tôi</h3>
        <button
          className={secondary}
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          Cập nhật yêu cầu
        </button>
      </div>
      {query.isLoading && <p>Đang tải…</p>}
      {query.error && <p role="alert">{errorText(query.error)}</p>}
      {query.data?.length === 0 && (
        <p className="mt-2">Bạn chưa gửi yêu cầu nào.</p>
      )}
      {query.data?.map((r) => (
        <article
          key={r.id}
          className="mt-3 grid min-w-0 gap-2 break-words rounded-xl bg-stone-50 p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="min-w-0">{r.title}</strong>
            <span className="rounded-lg bg-emerald-100 px-2 py-1 text-emerald-950">
              {repairStatuses[r.status]}
            </span>
          </div>
          <p>
            {repairCategories[r.category]} · {repairLocations[r.location]} ·{" "}
            {repairPriorities[r.priority]}
          </p>
          <p className="whitespace-pre-wrap">{r.description}</p>
          {r.preferredTime && <p>Thời gian thuận tiện · {r.preferredTime}</p>}
          {r.resolutionNote && <p>Phản hồi · {r.resolutionNote}</p>}
          <div className="flex flex-wrap gap-2">
            {r.photos.map((media, i) => (
              <Photo
                key={media}
                path={path + "/" + r.id + "/photos/" + media}
                index={i + 1}
              />
            ))}
          </div>
          <small>
            Cập nhật{" "}
            {new Date(r.updatedAt).toLocaleString("vi-VN", {
              timeZone: "Asia/Ho_Chi_Minh",
            })}
          </small>
        </article>
      ))}
    </details>
  );
}
