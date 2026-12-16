import { useState, type FormEvent, type ReactNode } from "react";
import axios from "axios";
import { useQuery } from "@tanstack/react-query";
import { Building2, MapPin, House, CalendarDays } from "lucide-react";
import {
  propertyCreate,
  propertyPatch,
  propertyView,
  locationList,
  type PropertyView,
} from "@rent/shared";
import { api, authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { types, timing, visibility, field, path, secondary } from "./labels";
import { Details } from "./details";

function Section({
  title,
  icon,
  children,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="grid min-w-0 gap-x-4 gap-y-4 px-5 py-6 sm:grid-cols-2 sm:px-7">
      <h3 className="flex items-center gap-2 text-base font-bold sm:col-span-2">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}
function Address({ initial: o }: { initial: PropertyView | null }) {
  const [province, choose] = useState(o?.provinceCode ?? ""),
    [ward, select] = useState(o?.wardCode ?? "");
  const provinces = useQuery({
    queryKey: ["locations", "provinces"],
    queryFn: async () =>
      locationList.parse((await api.get("/locations/provinces")).data.data),
    staleTime: Infinity,
  });
  const wards = useQuery({
    queryKey: ["locations", "wards", province],
    queryFn: async () =>
      locationList.parse(
        (
          await api.get("/locations/wards", {
            params: { provinceCode: province },
          })
        ).data.data,
      ),
    enabled:
      !!province && !!provinces.data?.items.some((p) => p.code === province),
    staleTime: Infinity,
  });
  return (
    <Section title="Địa chỉ" icon={<MapPin size={18} />}>
      <label>
        Tỉnh / thành phố *
        <select
          name="provinceCode"
          required
          className={field}
          value={province}
          onChange={(e) => {
            choose(e.target.value);
            select("");
          }}
        >
          <option value="">Chọn tỉnh thành</option>
          {province &&
            !provinces.data?.items.some((p) => p.code === province) && (
              <option value={province}>
                {o?.provinceName ?? "Mã cũ " + province}
              </option>
            )}
          {provinces.data?.items.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Phường / xã / đặc khu *
        <select
          name="wardCode"
          required
          className={field}
          value={ward}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">
            {wards.isFetching ? "Đang tải…" : "Chọn phường, xã"}
          </option>
          {ward && !wards.data?.items.some((w) => w.code === ward) && (
            <option value={ward}>{o?.wardName ?? "Mã cũ " + ward}</option>
          )}
          {wards.data?.items.map((w) => (
            <option key={w.code} value={w.code}>
              {w.name}
            </option>
          ))}
        </select>
      </label>
      {(provinces.error || wards.error) && (
        <p role="alert" className="text-rose-800 sm:col-span-2">
          Chưa tải được danh mục địa chỉ.{" "}
          <button
            type="button"
            className="underline"
            onClick={() =>
              provinces.error ? provinces.refetch() : wards.refetch()
            }
          >
            Thử lại
          </button>
        </p>
      )}
      {o && !o.wardName && (
        <p className="text-amber-900 sm:col-span-2">
          Địa bàn cũ chưa có trong danh mục. Hãy chọn lại nếu đổi địa chỉ.
        </p>
      )}
      <label className="sm:col-span-2">
        Địa chỉ chi tiết *
        <input
          className={field}
          required
          name="addressLine"
          maxLength={300}
          placeholder="Số nhà, đường, ngõ…"
          defaultValue={o?.addressLine}
        />
      </label>
      <label className="sm:col-span-2">
        Hiển thị khi đăng tin
        <select
          className={field}
          name="addressVisibility"
          defaultValue={o?.addressVisibility ?? "APPROXIMATE"}
        >
          {Object.entries(visibility).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        Vĩ độ
        <input
          className={field}
          name="latitude"
          inputMode="decimal"
          placeholder="Ví dụ 21.0285"
          defaultValue={o?.latitude ?? ""}
        />
      </label>
      <label>
        Kinh độ
        <input
          className={field}
          name="longitude"
          inputMode="decimal"
          placeholder="Ví dụ 105.8542"
          defaultValue={o?.longitude ?? ""}
        />
      </label>
      {provinces.data && (
        <p className="text-xs font-normal text-stone-600 sm:col-span-2">
          Danh mục đến {provinces.data.through} ·{" "}
          <a
            target="_blank"
            rel="noreferrer"
            href="https://diachiviet.com/du-lieu-mo/"
            className="underline"
          >
            Địa Chỉ Việt
          </a>{" "}
          ·{" "}
          <a
            target="_blank"
            rel="noreferrer"
            href="https://creativecommons.org/licenses/by/4.0/"
            className="underline"
          >
            CC BY 4.0
          </a>
        </p>
      )}
    </Section>
  );
}

type Props = {
  initial: PropertyView | null;
  busy: boolean;
  setBusy: (v: boolean) => void;
  saved: (o: PropertyView) => void;
  cancel: () => void;
  latest?: PropertyView;
  refresh: () => void;
  reload: (o: PropertyView) => void;
};
export function PropertyForm({
  initial: o,
  busy,
  setBusy,
  saved,
  cancel,
  latest,
  refresh,
  reload,
}: Props) {
  const [type, choose] = useState<string>(o?.type ?? "BOARDING_HOUSE");
  const [error, report] = useState("");
  const [stale, conflict] = useState(false);
  const whole = type === "WHOLE_HOUSE";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || stale) return;
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim() || null;
    const decimal = (k: string) => text(k)?.replace(",", ".") ?? null;
    const day = (k: string) => (text(k) ? Number(text(k)) : null);
    const input = {
      name: text("name"),
      type,
      description: text("description"),
      contactPhone: text("contactPhone")?.replace(/\s+/g, "") ?? null,
      provinceCode: text("provinceCode"),
      wardCode: text("wardCode"),
      addressLine: text("addressLine"),
      addressVisibility: text("addressVisibility"),
      latitude: decimal("latitude"),
      longitude: decimal("longitude"),
      defaultRentTiming: text("defaultRentTiming"),
      billingReminderDay: day("billingReminderDay"),
      paymentDueDay: day("paymentDueDay"),
      ...(whole
        ? {
            house: {
              area: decimal("area"),
              maxOccupants: Number(text("maxOccupants")),
              suggestedRent: text("suggestedRent"),
              suggestedDeposit: text("suggestedDeposit"),
            },
          }
        : {}),
    };
    const parsed = o
      ? propertyPatch.safeParse({ ...input, updatedAt: o.updatedAt })
      : propertyCreate.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      report(
        issue.message.startsWith("Invalid")
          ? "Kiểm tra các trường bắt buộc và định dạng dữ liệu."
          : issue.message,
      );
      return;
    }
    setBusy(true);
    report("");
    try {
      saved(
        propertyView.parse(
          await authenticated(o ? path + "/" + o.id : path, {
            method: o ? "PATCH" : "POST",
            data: parsed.data,
          }),
        ),
      );
    } catch (err) {
      if (
        axios.isAxiosError(err) &&
        err.response?.data.error?.reason === "STALE_PROPERTY"
      ) {
        conflict(true);
        refresh();
      }
      report(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="text-sm font-semibold">
      <fieldset className="min-w-0 divide-y divide-stone-200" disabled={busy}>
        <Section title="Thông tin chung" icon={<Building2 size={18} />}>
          <label>
            Tên khu trọ *
            <input
              className={field}
              name="name"
              required
              maxLength={120}
              placeholder="Ví dụ Nhà Trúc"
              defaultValue={o?.name}
            />
          </label>
          <label>
            Loại hình *
            <select
              className={field}
              value={type}
              name="type"
              onChange={(e) => choose(e.target.value)}
            >
              {Object.entries(types).map(([k, v]) => (
                <option
                  key={k}
                  value={k}
                  disabled={
                    !!o && (o.type === "WHOLE_HOUSE") !== (k === "WHOLE_HOUSE")
                  }
                >
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Số điện thoại liên hệ
            <input
              className={field}
              name="contactPhone"
              type="tel"
              defaultValue={o?.contactPhone ?? ""}
              placeholder="8 đến 15 chữ số"
            />
          </label>
          <label>
            Mô tả
            <textarea
              rows={1}
              name="description"
              className={field}
              defaultValue={o?.description ?? ""}
              maxLength={3000}
            />
          </label>
        </Section>
        {whole && (
          <Section title="Nhà nguyên căn" icon={<House size={18} />}>
            <p className="font-normal text-stone-600 sm:col-span-2">
              Cả nhà được quản lý như một phòng cho thuê duy nhất, mã WHOLE.
            </p>
            <label>
              Diện tích (m²) *
              <input
                name="area"
                className={field}
                inputMode="decimal"
                defaultValue={o?.house?.area}
                required
              />
            </label>
            <label>
              Sức chứa (người) *
              <input
                name="maxOccupants"
                className={field}
                type="number"
                min="1"
                max="2147483647"
                defaultValue={o?.house?.maxOccupants}
                required
              />
            </label>
            <label>
              Giá thuê tháng (₫) *
              <input
                name="suggestedRent"
                className={field}
                inputMode="numeric"
                maxLength={18}
                defaultValue={o?.house?.suggestedRent}
                required
              />
            </label>
            <label>
              Tiền cọc (₫)
              <input
                name="suggestedDeposit"
                className={field}
                inputMode="numeric"
                maxLength={18}
                defaultValue={o?.house?.suggestedDeposit ?? ""}
                placeholder="Để trống nếu chưa xác định"
              />
            </label>
          </Section>
        )}
        <Address initial={o} />
        <Section title="Thiết lập thu tiền" icon={<CalendarDays size={18} />}>
          <label className="sm:col-span-2">
            Kỳ thu tiền thuê *
            <select
              name="defaultRentTiming"
              className={field}
              defaultValue={o?.defaultRentTiming ?? "PREPAID"}
            >
              {Object.entries(timing).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Ngày nhắc thu
            <input
              name="billingReminderDay"
              type="number"
              min="1"
              max="31"
              className={field}
              placeholder="Từ 1 đến 31"
              defaultValue={o?.billingReminderDay ?? ""}
            />
          </label>
          <label>
            Hạn đóng tiền
            <input
              name="paymentDueDay"
              type="number"
              min="1"
              max="31"
              className={field}
              placeholder="Từ 1 đến 31"
              defaultValue={o?.paymentDueDay ?? ""}
            />
          </label>
          <p className="font-normal text-stone-600 sm:col-span-2">
            Các giá trị gợi ý chỉ áp dụng cho hợp đồng mới.
          </p>
        </Section>
      </fieldset>
      {stale &&
        (latest && latest.updatedAt !== o?.updatedAt ? (
          <section className="bg-amber-50 pb-5">
            <h3 className="px-6 pt-5 font-bold">Bản đang lưu trên hệ thống</h3>
            <Details item={latest} />
            <button
              type="button"
              className={secondary + " ml-6"}
              onClick={() => reload(latest)}
            >
              Bỏ bản nhập và dùng bản mới
            </button>
          </section>
        ) : (
          <button type="button" className={secondary} onClick={refresh}>
            Tải bản mới để so sánh
          </button>
        ))}
      <div className="sticky bottom-0 border-t border-stone-200 bg-white px-5 py-4 sm:px-7">
        {error && (
          <p className="mb-3 text-rose-800" role="alert">
            {error}
          </p>
        )}
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            className={secondary}
            disabled={busy}
            onClick={cancel}
          >
            Hủy
          </button>
          <Button disabled={busy || stale}>
            {busy ? "Đang lưu…" : o ? "Lưu thay đổi" : "Tạo khu trọ"}
          </Button>
        </div>
      </div>
    </form>
  );
}
