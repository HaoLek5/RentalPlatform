import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ReadingRow } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";

export const meterLabel = (r: ReadingRow) =>
  r.type === "WATER" ? "Nước (m³)" : "Điện (kWh)";
export const stamp = (v: string) =>
  new Date(v).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const states = {
  PENDING: "Chờ duyệt",
  REJECTED: "Đã từ chối",
  APPROVED: "Đã chốt",
};
function Photo({ id }: { id: string }) {
  const [url, set] = useState("");
  const query = useQuery({
    queryKey: ["reading-photo", id],
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) =>
      (await authenticated("/readings/" + id + "/photo", {
        responseType: "blob",
        signal,
      })) as Blob,
  });
  useEffect(() => {
    if (!query.data) return;
    const object = URL.createObjectURL(query.data);
    set(object);
    return () => URL.revokeObjectURL(object);
  }, [query.data]);
  if (query.error) return <p role="alert">{errorText(query.error)}</p>;
  return url ? (
    <a href={url} target="_blank" rel="noreferrer">
      <img
        className="mt-2 max-h-72 max-w-full rounded-xl object-contain"
        src={url}
        alt="Ảnh chỉ số đồng hồ"
      />
    </a>
  ) : (
    <p>Đang mở ảnh…</p>
  );
}
export function ReadingInfo({ row: r }: { row: ReadingRow }) {
  const [open, toggle] = useState(false);
  const item = r.entry;
  return (
    <div className="grid min-w-0 gap-1 break-words text-sm">
      <strong>
        {meterLabel(r)} {r.serial && "· " + r.serial}
      </strong>
      {r.previous !== null && (
        <p className="text-stone-600">
          Mốc trước {r.previous} {r.previousAt && " · " + stamp(r.previousAt)}
        </p>
      )}
      {item && (
        <>
          <p
            className={
              item.status === "REJECTED"
                ? "text-rose-800"
                : "font-medium text-emerald-900"
            }
          >
            {states[item.status]} · {item.approved ?? item.submitted}
          </p>
          <p className="text-xs text-stone-600">
            {item.source === "TENANT" ? "Cư dân gửi" : "Chủ trọ nhập"}{" "}
            {item.submitted} · {stamp(item.at)}
          </p>
          {item.reason && <p>Lý do · {item.reason}</p>}
          {item.photo && (
            <>
              <button
                type="button"
                className="justify-self-start py-1 font-semibold underline"
                onClick={() => toggle(!open)}
              >
                {open ? "Ẩn ảnh" : "Xem ảnh"}
              </button>
              {open && <Photo key={item.id} id={item.id} />}
            </>
          )}
        </>
      )}
      {r.blocked && <p className="text-amber-900">{r.blocked}</p>}
    </div>
  );
}
