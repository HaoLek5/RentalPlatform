import { useQuery } from "@tanstack/react-query";
import { serviceView, type DraftFee } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { field } from "../properties/labels";
import Link from "next/link";

export function useCatalog(owner: string, property: string, unit: string) {
  return useQuery({
    queryKey: ["services", owner, property, unit],
    enabled: !!property,
    retry: false,
    queryFn: async ({ signal }) =>
      serviceView
        .array()
        .parse(
          await authenticated("/properties/" + property + "/services", {
            params: unit ? { unitId: unit } : {},
            signal,
          }),
        ),
  });
}
export function CatalogPicker({
  owner,
  property,
  unit,
  fees,
  add,
}: {
  owner: string;
  property: string;
  unit: string;
  fees: DraftFee[];
  add: (f: DraftFee) => void;
}) {
  const q = useCatalog(owner, property, unit);
  const choices = q.data?.filter(
    (s) => s.effective && !fees.some((f) => f.serviceId === s.id),
  );
  return (
    <div className="grid min-w-0 gap-2">
      <label>
        Thêm từ danh mục của phòng
        <select
          className={field}
          name="catalog"
          disabled={!choices?.length}
          value=""
          onChange={(e) => {
            const s = choices?.find((s) => s.id === e.target.value);
            if (s?.effective) add({ ...s.effective, serviceId: s.id });
          }}
        >
          <option value="">
            {q.isPending
              ? "Đang tải…"
              : choices?.length
                ? "Chọn dịch vụ"
                : "Không có dịch vụ để thêm"}
          </option>
          {choices?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.effective?.unitPrice} ₫/{s.unitLabel}
            </option>
          ))}
        </select>
      </label>
      {q.error && <p role="alert">{errorText(q.error)}</p>}
      <p className="text-xs text-stone-600">
        Đổi phòng sẽ bỏ các khoản đã chọn từ danh mục.{" "}
        <Link href="/services" target="_blank" className="underline">
          Quản lý dịch vụ ↗
        </Link>
      </p>
    </div>
  );
}
