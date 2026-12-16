import { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation } from "@tanstack/react-query";
import { z } from "zod";
import {
  draftInput,
  draftView,
  propertyView,
  unitView,
  residentCard,
  validateDraft,
  paged,
  type DraftInput,
  type DraftView,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { field, secondary, timing } from "../properties/labels";
import { Fees, options, proration } from "./fees";
import { CatalogPicker } from "../services/catalog";

export function useChoices<T extends z.ZodType>(
  owner: string,
  path: string,
  status: string,
  schema: T,
) {
  return useQuery({
    queryKey: ["draft-options", owner, path, status],
    enabled: !!path,
    retry: false,
    queryFn: async ({ signal }) => {
      const rows: z.output<T>[] = [];
      for (let page = 1; ; page++) {
        const data = paged(schema).parse(
          await authenticated(path, {
            params: { status, page, limit: 100 },
            signal,
          }),
        );
        rows.push(...data.items);
        if (page * data.limit >= data.total || !data.items.length) return rows;
      }
    },
  });
}
const section = "grid min-w-0 gap-4 rounded-2xl border bg-white p-5 sm:p-6";
const grid = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3";
const title = "text-lg font-bold";
const empty: DraftInput = {
  unitId: "",
  startDate: "",
  endDate: null,
  monthlyRent: "",
  depositRequired: "0",
  rentTiming: "PREPAID",
  paymentDueDay: 5,
  rentProration: "ACTUAL_DAYS",
  terms: null,
  fees: [],
  members: [
    { residentId: "", role: "PRIMARY", moveInDate: "", moveOutDate: null },
  ],
};

export function Editor({
  owner,
  initial: loaded,
  close,
}: {
  owner: string;
  initial?: DraftView;
  close: (code?: string) => void;
}) {
  // Keep the edit token paired with the form values across background refetches.
  const [initial] = useState(loaded);
  const [property, choose] = useState(initial?.propertyId ?? "");
  const [draft, set] = useState<DraftInput>(() => {
    if (!initial) return empty;
    const {
      id,
      code,
      unitCode,
      propertyName,
      propertyId,
      residentNames,
      updatedAt,
      ...data
    } = initial;
    return {
      ...data,
      members: data.members.map((m) => ({
        ...m,
        moveOutDate: m.moveOutDate === data.endDate ? null : m.moveOutDate,
      })),
    };
  });
  const [issue, warn] = useState("");
  const properties = useChoices(owner, "/properties", "ACTIVE", propertyView);
  const units = useChoices(
    owner,
    property ? "/properties/" + property + "/units" : "",
    "READY",
    unitView,
  );
  const residents = useChoices(owner, "/residents", "ACTIVE", residentCard);
  const unit = units.data?.find((u) => u.id === draft.unitId);
  const failure = properties.error || units.error || residents.error;
  const save = useMutation({
    mutationFn: async (data: DraftInput) =>
      draftView.parse(
        await authenticated(
          initial ? "/contracts/" + initial.id : "/contracts",
          {
            method: initial ? "PUT" : "POST",
            data: initial ? { ...data, updatedAt: initial.updatedAt } : data,
          },
        ),
      ),
    onSuccess: (data) => close(data.code),
    onError: (e) => warn(errorText(e)),
  });
  function patch(change: Partial<DraftInput>) {
    warn("");
    set({ ...draft, ...change });
  }
  function member(i: number, change: Partial<DraftInput["members"][number]>) {
    patch({
      members: draft.members.map((m, n) => (n === i ? { ...m, ...change } : m)),
    });
  }
  function submit() {
    if (!unit)
      return warn("Hãy chọn phòng sẵn sàng tại khu trọ đang hoạt động.");
    const result = draftInput.safeParse(draft);
    if (!result.success)
      return warn(
        "Kiểm tra thông tin đã nhập. " + result.error.issues[0]?.message,
      );
    const problem = validateDraft(result.data, unit.maxOccupants);
    if (problem) return warn(problem);
    save.mutate(result.data);
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="text-sm font-medium"
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">
            {initial ? "Sửa hợp đồng nháp" : "Tạo hợp đồng nháp"}
          </h1>
          <p className="mt-1 text-stone-600">
            {initial?.code ?? "Bản nháp chỉ hiển thị với bạn."}
          </p>
        </div>
        <button
          type="button"
          disabled={save.isPending}
          className={secondary}
          onClick={() => close()}
        >
          Trở về danh sách
        </button>
      </div>
      {failure && <p role="alert">{errorText(failure)}</p>}
      <fieldset disabled={save.isPending} className="grid min-w-0 gap-5">
        <section className={section}>
          <h2 className={title}>Phòng và thời hạn</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label>
              Khu trọ
              <select
                name="property"
                className={field}
                required
                disabled={!!initial}
                value={property}
                onChange={(e) => {
                  const id = e.target.value;
                  choose(id);
                  patch({
                    unitId: "",
                    fees: draft.fees.filter((f) => !f.serviceId),
                    monthlyRent: "",
                    depositRequired: "0",
                    rentTiming:
                      properties.data?.find((p) => p.id === id)
                        ?.defaultRentTiming ?? "PREPAID",
                  });
                }}
              >
                <option value="">Chọn khu trọ</option>
                {properties.data?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
                {initial &&
                  !properties.data?.some((p) => p.id === property) && (
                    <option value={property}>{initial.propertyName}</option>
                  )}
              </select>
            </label>
            <label>
              Phòng
              <select
                name="unit"
                className={field}
                required
                disabled={!!initial || !property}
                value={draft.unitId}
                onChange={(e) => {
                  const u = units.data?.find(
                    (row) => row.id === e.target.value,
                  );
                  patch({
                    unitId: u?.id ?? "",
                    fees: draft.fees.filter((f) => !f.serviceId),
                    monthlyRent: u?.suggestedRent ?? "",
                    depositRequired: u?.suggestedDeposit ?? "0",
                  });
                }}
              >
                <option value="">Chọn phòng</option>
                {units.data?.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.code} · tối đa {u.maxOccupants} người
                  </option>
                ))}
                {initial && !unit && (
                  <option value={initial.unitId}>{initial.unitCode}</option>
                )}
              </select>
            </label>
            <label>
              Ngày bắt đầu
              <input
                className={field}
                required
                type="date"
                name="start"
                value={draft.startDate}
                onChange={(e) =>
                  patch({
                    startDate: e.target.value,
                    members: draft.members.map((m) =>
                      m.moveInDate === draft.startDate
                        ? { ...m, moveInDate: e.target.value }
                        : m,
                    ),
                  })
                }
              />
            </label>
            <label>
              Ngày kết thúc (nếu có)
              <input
                className={field}
                type="date"
                name="end"
                value={draft.endDate ?? ""}
                onChange={(e) => patch({ endDate: e.target.value || null })}
              />
            </label>
          </div>
          <p className="font-normal text-stone-600">
            Tính ngày bắt đầu và bỏ qua ngày kết thúc. Để trống ngày kết thúc
            nếu thuê không thời hạn.
          </p>
          {(properties.data?.length === 0 ||
            units.data?.length === 0 ||
            (initial && units.data && !unit)) && (
            <Link className="underline" href="/properties">
              Kiểm tra khu trọ hoạt động và phòng sẵn sàng
            </Link>
          )}
        </section>
        <section className={section}>
          <h2 className={title}>Thành viên cư trú</h2>
          <p className="font-normal text-stone-600">
            Mỗi ngày cần đúng một đại diện. Để trống ngày ra nếu ở đến hết hợp
            đồng.
          </p>
          {draft.members.map((m, i) => (
            <div
              key={i}
              className="grid gap-3 rounded-xl bg-stone-50 p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1.3fr_1.3fr_1.3fr_auto]"
            >
              <label>
                Cư dân
                <select
                  className={field}
                  name="resident"
                  required
                  value={m.residentId}
                  onChange={(e) => member(i, { residentId: e.target.value })}
                >
                  <option value="">Chọn cư dân</option>
                  {residents.data?.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.fullName} · {r.phone || r.email || r.id.slice(0, 8)}
                    </option>
                  ))}
                  {m.residentId &&
                    !residents.data?.some((r) => r.id === m.residentId) && (
                      <option value={m.residentId} disabled>
                        {initial?.residentNames[m.residentId]} · Kiểm tra hồ sơ
                      </option>
                    )}
                </select>
              </label>
              <label>
                Vai trò
                <select
                  className={field}
                  value={m.role}
                  onChange={(e) =>
                    member(i, { role: e.target.value as typeof m.role })
                  }
                >
                  <option value="PRIMARY">Đại diện</option>
                  <option value="MEMBER">Ở ghép</option>
                </select>
              </label>
              <label>
                Ngày vào
                <input
                  type="date"
                  className={field}
                  required
                  value={m.moveInDate}
                  onChange={(e) => member(i, { moveInDate: e.target.value })}
                />
              </label>
              <label>
                Ngày ra
                <input
                  type="date"
                  className={field}
                  value={m.moveOutDate ?? ""}
                  onChange={(e) =>
                    member(i, { moveOutDate: e.target.value || null })
                  }
                />
              </label>
              {draft.members.length > 1 && (
                <button
                  className="self-end py-3 text-rose-800"
                  type="button"
                  onClick={() =>
                    patch({ members: draft.members.filter((_, n) => i !== n) })
                  }
                >
                  Bỏ
                </button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-4">
            <button
              className={secondary}
              type="button"
              onClick={() =>
                patch({
                  members: [
                    ...draft.members,
                    {
                      residentId: "",
                      role: "MEMBER",
                      moveInDate: draft.startDate,
                      moveOutDate: null,
                    },
                  ],
                })
              }
            >
              Thêm thành viên
            </button>
            <Link className="underline" href="/residents" target="_blank">
              Mở hồ sơ cư dân ↗
            </Link>
          </div>
        </section>
        <section className={section}>
          <h2 className={title}>Giá thuê và tiền cọc</h2>
          <div className={grid}>
            <label>
              Giá thuê mỗi tháng (₫)
              <input
                required
                name="rent"
                inputMode="numeric"
                className={field}
                value={draft.monthlyRent}
                onChange={(e) => patch({ monthlyRent: e.target.value })}
              />
            </label>
            <label>
              Tiền cọc yêu cầu (₫)
              <input
                required
                name="deposit"
                className={field}
                inputMode="numeric"
                value={draft.depositRequired}
                onChange={(e) => patch({ depositRequired: e.target.value })}
              />
            </label>
            <label>
              Ngày đến hạn trong tháng
              <input
                className={field}
                required
                type="number"
                min={1}
                max={31}
                value={draft.paymentDueDay || ""}
                onChange={(e) =>
                  patch({ paymentDueDay: Number(e.target.value) })
                }
              />
            </label>
            <label>
              Thu tiền thuê
              <select
                className={field}
                value={draft.rentTiming}
                onChange={(e) =>
                  patch({
                    rentTiming: e.target.value as DraftInput["rentTiming"],
                  })
                }
              >
                {options(timing)}
              </select>
            </label>
            <label>
              Tháng lẻ
              <select
                className={field}
                value={draft.rentProration}
                onChange={(e) =>
                  patch({
                    rentProration: e.target
                      .value as DraftInput["rentProration"],
                  })
                }
              >
                {options(proration)}
              </select>
            </label>
          </div>
        </section>
        <section className={section}>
          <h2 className={title}>Phí định kỳ</h2>
          {property && draft.unitId && (
            <CatalogPicker
              owner={owner}
              property={property}
              unit={draft.unitId}
              fees={draft.fees}
              add={(f) => patch({ fees: [...draft.fees, f] })}
            />
          )}
          <Fees fees={draft.fees} onChange={(fees) => patch({ fees })} />
          <label>
            Điều khoản khác
            <textarea
              rows={3}
              maxLength={5000}
              className={field}
              value={draft.terms ?? ""}
              onChange={(e) => patch({ terms: e.target.value || null })}
            />
          </label>
        </section>
        <div className="flex flex-wrap items-center justify-end gap-4">
          {issue && (
            <p role="alert" className="text-rose-800">
              {issue}
            </p>
          )}
          <Button disabled={save.isPending || !!failure} type="submit">
            {save.isPending ? "Đang lưu…" : "Lưu bản nháp"}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
