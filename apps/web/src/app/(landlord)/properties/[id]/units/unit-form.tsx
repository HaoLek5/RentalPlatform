import { useState, type FormEvent } from "react";
import axios from "axios";
import {
  unitBatch,
  batchResult,
  unitCreate,
  unitPatch,
  unitView,
  type UnitBatch,
  type PropertyView,
  type UnitView,
} from "@rent/shared";
import { Button } from "@/components/ui/button";
import { authenticated, errorText } from "@/lib/session";
import { field, secondary, path, vnd } from "../../labels";
import { RoomInfo, type Saved } from "./common";

type Props = {
  mode: "edit" | "new" | "batch";
  parent: PropertyView;
  room?: UnitView;
  busy: boolean;
  setBusy: (b: boolean) => void;
  back: () => void;
  saved: Saved;
  refresh: () => Promise<unknown>;
};
type Preview = {
  values: UnitBatch;
  copied: ReturnType<typeof batchResult.parse>["copied"];
  rows: ReturnType<typeof batchResult.parse>["rows"];
};
export function UnitForm({
  mode,
  parent,
  room,
  busy,
  setBusy,
  back,
  saved,
  refresh,
}: Props) {
  const [current, setCurrent] = useState(room);
  const [preview, check] = useState<Preview | null>(null);
  const [error, report] = useState("");
  const [latest, compare] = useState<UnitView | null>(null);
  const batch = mode === "batch",
    edit = mode === "edit";
  const endpoint = path + "/" + parent.id + "/units";
  const blocked = preview?.rows.some((row) => row.error);
  const o = current;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || latest) return;
    const form = new FormData(e.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "").trim();
    const num = (key: string) =>
      value(key) === "" ? null : Number(value(key));
    const template = {
      area: value("area").replace(",", "."),
      maxOccupants: num("maxOccupants"),
      suggestedRent: value("suggestedRent"),
      suggestedDeposit: value("suggestedDeposit") || null,
      name: value("name") || null,
      description: value("description") || null,
      floor: num("floor"),
      bedroomCount: num("bedroomCount"),
      bathroomCount: num("bathroomCount"),
    };
    report("");
    setBusy(true);
    try {
      if (batch) {
        if (preview) {
          if (blocked) return;
          const result = batchResult.parse(
            await authenticated(endpoint + "/batch", {
              method: "POST",
              data: { ...preview.values, preview: false },
            }),
          );
          await saved("Đã tạo " + result.created + " phòng.", true);
          return;
        }
        const codes = String(form.get("codes") ?? "")
          .replace(/\r/g, "")
          .replace(/\n+$/, "")
          .split("\n");
        if (codes.length > 50) {
          report("Mỗi lần chỉ tạo tối đa 50 phòng.");
          return;
        }
        const parsed = unitBatch.safeParse({
          template,
          codes,
          preview: true,
          ...(room && form.has("copyChoices")
            ? { copyFrom: { id: room.id, updatedAt: room.updatedAt } }
            : {}),
        });
        if (!parsed.success) {
          report(parsed.error.issues[0].message);
          return;
        }
        const data = batchResult.parse(
          await authenticated(endpoint + "/batch", {
            method: "POST",
            data: parsed.data,
          }),
        );
        if (parsed.data.copyFrom)
          parsed.data.copyFrom.optionIds = data.copied.map((o) => o.id);
        check({ values: parsed.data, rows: data.rows, copied: data.copied });
      } else {
        const input = { ...template, code: value("code") };
        const parsed = edit
          ? unitPatch.safeParse({ ...input, updatedAt: o?.updatedAt })
          : unitCreate.safeParse(input);
        if (!parsed.success) {
          report(parsed.error.issues[0].message);
          return;
        }
        const item = unitView.parse(
          await authenticated(edit ? "/units/" + o!.id : endpoint, {
            method: edit ? "PATCH" : "POST",
            data: parsed.data,
          }),
        );
        await saved(
          (edit ? "Đã cập nhật phòng " : "Đã thêm phòng ") + item.code + ".",
          !edit,
        );
      }
    } catch (err) {
      const issue = axios.isAxiosError(err)
        ? err.response?.data?.error
        : undefined;
      report(
        Array.isArray(issue?.message)
          ? issue.message.join("\n")
          : errorText(err),
      );
      if (issue?.reason === "INVALID_BATCH") check(null);
      if (issue?.reason === "STALE_VERSION" && o) {
        void refresh();
        try {
          compare(unitView.parse(await authenticated("/units/" + o.id)));
        } catch {
          report("Chưa tải được bản mới. Hãy thử lại.");
        }
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <fieldset
        key={o?.updatedAt ?? "add"}
        disabled={busy || !!preview}
        className={
          preview
            ? "hidden"
            : "grid min-w-0 grid-cols-1 gap-4 p-5 font-semibold sm:grid-cols-2 sm:p-6"
        }
      >
        {batch ? (
          <div className="sm:col-span-2">
            {room && (
              <p className="mb-3 rounded-lg bg-emerald-50 p-3 font-normal wrap-anywhere">
                Dùng thông số phòng {room.code}. Các phòng mới sẽ ở trạng thái
                sẵn sàng, không kèm ảnh, đồng hồ, hợp đồng, tin đăng hoặc lịch
                sử.
              </p>
            )}
            {room && (
              <label className="mb-4 flex items-center gap-2">
                <input
                  type="checkbox"
                  name="copyChoices"
                  className="size-4 accent-emerald-800"
                  defaultChecked
                />
                Sao chép danh mục riêng đang bật và ngoại lệ hợp lệ
              </label>
            )}
            <label>
              Danh sách mã phòng *
              <textarea
                rows={4}
                name="codes"
                required
                className={field}
                placeholder={"A01\nA02\nA03"}
              />
            </label>
            <p className="mt-1 text-xs font-normal text-stone-600">
              Mỗi dòng một mã, tối đa 50 phòng. Kiểm tra danh sách trước khi
              lưu.
            </p>
          </div>
        ) : (
          <label>
            Mã phòng *
            <input
              className={field}
              name="code"
              maxLength={60}
              required
              placeholder="Ví dụ A01"
              defaultValue={o?.code}
              readOnly={o?.codeLocked}
            />
            {o?.codeLocked && (
              <span className="text-xs font-normal text-stone-600">
                Mã đã cố định. Bạn có thể đổi tên hiển thị.
              </span>
            )}
          </label>
        )}
        <label>
          Tên hiển thị
          <input
            className={field}
            name="name"
            maxLength={120}
            defaultValue={o?.name ?? ""}
          />
        </label>
        <label>
          Diện tích (m²) *
          <input
            className={field}
            name="area"
            required
            inputMode="decimal"
            defaultValue={o?.area}
          />
        </label>
        <label>
          Sức chứa (người) *
          <input
            className={field}
            name="maxOccupants"
            type="number"
            required
            min={1}
            max={2147483647}
            defaultValue={o?.maxOccupants}
          />
        </label>
        <label>
          Giá thuê tháng (₫) *
          <input
            className={field}
            name="suggestedRent"
            required
            inputMode="numeric"
            maxLength={18}
            defaultValue={o?.suggestedRent}
          />
        </label>
        <label>
          Tiền cọc (₫)
          <input
            className={field}
            name="suggestedDeposit"
            inputMode="numeric"
            maxLength={18}
            placeholder="Trống nếu chưa xác định"
            defaultValue={o?.suggestedDeposit ?? ""}
          />
        </label>
        <label>
          Tầng
          <input
            className={field}
            name="floor"
            type="number"
            min={-2147483648}
            max={2147483647}
            defaultValue={o?.floor ?? ""}
          />
        </label>
        <label>
          Phòng ngủ
          <input
            className={field}
            name="bedroomCount"
            type="number"
            min={0}
            max={2147483647}
            defaultValue={o?.bedroomCount ?? ""}
          />
        </label>
        <label>
          Phòng tắm
          <input
            className={field}
            name="bathroomCount"
            type="number"
            min={0}
            max={2147483647}
            defaultValue={o?.bathroomCount ?? ""}
          />
        </label>
        <label className="sm:col-span-2">
          Mô tả
          <textarea
            className={field}
            name="description"
            rows={2}
            maxLength={3000}
            defaultValue={o?.description ?? ""}
          />
        </label>
        <p className="font-normal text-stone-600 sm:col-span-2">
          Giá và cọc gợi ý không làm thay đổi hợp đồng đã xác lập.
        </p>
      </fieldset>
      {preview && (
        <div className="p-5">
          <h3 className="text-base font-semibold">
            Xem trước {preview.rows.length} phòng
          </h3>
          <p className="mt-1 text-stone-600">
            {preview.values.template.area} m² ·{" "}
            {preview.values.template.maxOccupants} người ·{" "}
            {vnd(preview.values.template.suggestedRent)} / tháng
          </p>
          {preview.values.copyFrom && (
            <p className="mt-2 wrap-anywhere">
              Danh mục riêng ·{" "}
              {preview.copied
                .map(
                  (o) =>
                    (o.effect === "EXCLUDE" ? "Miễn áp dụng " : "") + o.name,
                )
                .join(", ") || "Không có mục đủ điều kiện"}
            </p>
          )}
          <ol className="mt-4 divide-y divide-stone-200">
            {preview.rows.map((r) => (
              <li
                key={r.line}
                className="flex flex-wrap items-center gap-2 py-3"
              >
                <span className="text-stone-500">Dòng {r.line}</span>
                <strong className="wrap-anywhere">{r.code}</strong>
                <span
                  className={r.error ? "text-rose-800" : "text-emerald-800"}
                >
                  {r.error ?? "Hợp lệ"}
                </span>
              </li>
            ))}
          </ol>
          {blocked && (
            <p className="mt-2 text-rose-800" role="alert">
              Hãy sửa tất cả các dòng lỗi. Chưa có phòng nào được tạo.
            </p>
          )}
        </div>
      )}
      {latest && (
        <div className="bg-amber-50 p-5">
          <h3 className="font-semibold">Bản đang lưu trên hệ thống</h3>
          <RoomInfo room={latest} />
          {latest.status !== "ARCHIVED" && (
            <button
              type="button"
              className={secondary}
              onClick={() => {
                setCurrent(latest);
                compare(null);
                report("");
              }}
            >
              Bỏ bản nhập và dùng bản mới
            </button>
          )}
        </div>
      )}
      <div className="sticky bottom-0 border-t border-stone-200 bg-white p-4">
        {error && (
          <p
            className="mb-3 max-h-32 overflow-auto whitespace-pre-line text-rose-800"
            role="alert"
          >
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            className={secondary}
            onClick={() => {
              if (preview) {
                check(null);
                report("");
              } else back();
            }}
          >
            {preview ? "Sửa danh sách" : "Hủy"}
          </button>
          <Button disabled={busy || !!latest || blocked}>
            {busy
              ? "Đang xử lý…"
              : preview
                ? "Tạo " + preview.rows.length + " phòng"
                : batch
                  ? "Xem trước"
                  : edit
                    ? "Lưu thay đổi"
                    : "Tạo phòng"}
          </Button>
        </div>
      </div>
    </form>
  );
}
