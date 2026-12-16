"use client";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  propertyView,
  unitView,
  serviceInput,
  validateFees,
  type DraftFee,
  type ServiceView,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { OwnerPage } from "../properties/owner-page";
import { field, secondary } from "../properties/labels";
import { Fees, defaults, methods } from "../contracts/fees";
import { useChoices } from "../contracts/editor";
import { useCatalog } from "./catalog";
import Link from "next/link";

export default function Services() {
  return (
    <OwnerPage>{(owner) => <Directory key={owner} owner={owner} />}</OwnerPage>
  );
}
const modes = {
  INHERIT: "Theo khu",
  CUSTOM: "Giá riêng",
  OFF: "Tắt cho phòng",
};
function Directory({ owner }: { owner: string }) {
  const [property, choose] = useState(""),
    [unit, select] = useState(""),
    [editing, edit] = useState<ServiceView | "new">(),
    [notice, tell] = useState("");
  const props = useChoices(owner, "/properties", "ACTIVE", propertyView);
  const rooms = useChoices(
    owner,
    property ? "/properties/" + property + "/units" : "",
    "READY",
    unitView,
  );
  const q = useCatalog(owner, property, unit);
  const failure = props.error || rooms.error || q.error;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dịch vụ</h1>
          <p className="mt-2 text-sm text-stone-600">
            Cấu hình cho hợp đồng mới. Để đổi giá đã chốt, mở{" "}
            <Link className="underline" href="/contracts">
              hợp đồng
            </Link>
            .
          </p>
        </div>
        {property && !unit && !editing && (
          <Button
            onClick={() => {
              tell("");
              edit("new");
            }}
          >
            Thêm dịch vụ
          </Button>
        )}
      </div>
      <div className="my-6 grid gap-4 text-sm font-semibold sm:grid-cols-2">
        <label>
          Khu trọ
          <select
            name="property"
            className={field}
            disabled={!!editing}
            value={property}
            onChange={(e) => {
              choose(e.target.value);
              select("");
              tell("");
            }}
          >
            <option value="">Chọn khu trọ</option>
            {props.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Phạm vi áp dụng
          <select
            name="unit"
            className={field}
            disabled={!property || !!editing}
            value={unit}
            onChange={(e) => {
              select(e.target.value);
              tell("");
            }}
          >
            <option value="">Mặc định toàn khu</option>
            {rooms.data?.map((r) => (
              <option key={r.id} value={r.id}>
                Phòng {r.code}
              </option>
            ))}
          </select>
        </label>
      </div>
      {failure && <p role="alert">{errorText(failure)}</p>}
      {notice && (
        <p className="mb-4 text-emerald-800" role="status">
          {notice}
        </p>
      )}
      {editing ? (
        <Form
          property={property}
          unit={unit}
          current={editing === "new" ? undefined : editing}
          close={(saved) => {
            edit(undefined);
            tell(saved ? "Đã lưu cấu hình dịch vụ." : "");
          }}
        />
      ) : !property ? (
        <p className="rounded-xl border bg-white p-6">
          Chọn khu trọ để xem danh mục dịch vụ.
        </p>
      ) : (
        <div className="grid gap-3">
          {q.isPending && <p>Đang tải…</p>}
          {q.data?.length === 0 && (
            <p className="rounded-xl border bg-white p-6">
              Chưa có dịch vụ dùng chung. Chọn mặc định toàn khu để thêm dịch
              vụ. Các phí nhập tay vẫn nằm trong từng hợp đồng.
            </p>
          )}
          {q.data?.map((s) => (
            <article
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-5"
            >
              <div className="min-w-0 break-words">
                <h2 className="font-bold">{s.name}</h2>
                <p className="mt-1 text-sm text-stone-600">
                  {methods[s.billingMethod]} ·{" "}
                  {!s.isActive
                    ? "Đã tắt toàn khu"
                    : unit
                      ? modes[s.mode]
                      : "Mặc định toàn khu"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <strong className="text-emerald-900">
                  {s.effective?.unitPrice ?? s.unitPrice} ₫/{s.unitLabel}
                </strong>
                <button
                  className={secondary}
                  disabled={!!unit && !s.isActive}
                  onClick={() => {
                    tell("");
                    edit(s);
                  }}
                >
                  {unit ? "Tùy chỉnh" : "Chỉnh sửa"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
function Form({
  property,
  unit,
  current,
  close,
}: {
  property: string;
  unit: string;
  current?: ServiceView;
  close: (saved: boolean) => void;
}) {
  const [mode, setMode] = useState<ServiceView["mode"]>(
    current?.mode ?? "INHERIT",
  );
  const [active, enable] = useState(current?.isActive ?? true);
  const [fee, set] = useState<DraftFee>(() => {
    if (!current) return defaults("WATER");
    const {
      name,
      category,
      billingMethod,
      unitPrice,
      unitLabel,
      quantity,
      billingTiming,
      prorationPolicy,
    } = current;
    return (
      current.effective ?? {
        name,
        category,
        billingMethod,
        unitPrice,
        unitLabel,
        quantity,
        billingTiming,
        prorationPolicy,
      }
    );
  });
  const [error, warn] = useState("");
  const cache = useQueryClient();
  const save = useMutation({
    mutationFn: async () => {
      const path =
        "/properties/" +
        property +
        "/services" +
        (current ? "/" + current.id : "");
      const { unitPrice, quantity, billingTiming, prorationPolicy } = fee;
      const payload = unit
        ? {
            mode,
            settings:
              mode === "CUSTOM"
                ? { unitPrice, quantity, billingTiming, prorationPolicy }
                : null,
          }
        : { ...fee, isActive: active };
      await authenticated(path + (unit ? "/units/" + unit : ""), {
        method: current ? "PUT" : "POST",
        data: { ...payload, updatedAt: current?.updatedAt },
      });
    },
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ["services"] });
      close(true);
    },
  });
  return (
    <form
      className="grid gap-4 rounded-2xl border bg-white p-5 text-sm font-medium"
      onSubmit={(e) => {
        e.preventDefault();
        warn("");
        if (!unit || mode === "CUSTOM") {
          const parsed = serviceInput.safeParse({ ...fee, isActive: active });
          if (!parsed.success)
            return warn("Kiểm tra tên, đơn vị, đơn giá và số lượng.");
          const issue = validateFees([parsed.data]);
          if (issue) return warn(issue);
        }
        save.mutate();
      }}
    >
      <h2 className="text-xl font-bold">
        {unit
          ? "Cấu hình phòng · " + current?.name
          : current
            ? "Chỉnh sửa dịch vụ"
            : "Dịch vụ mới"}
      </h2>
      {unit ? (
        <>
          <label>
            Áp dụng
            <select
              name="mode"
              className={field}
              value={mode}
              onChange={(e) => setMode(e.target.value as typeof mode)}
            >
              {Object.entries(modes).map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <p>
            Giá toàn khu {current?.unitPrice} ₫/{current?.unitLabel}. Chọn giá
            riêng để lưu riêng đơn giá, số lượng và cách thu cho phòng này.
          </p>
        </>
      ) : (
        <label className="flex gap-2">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => enable(e.target.checked)}
          />
          Bật dịch vụ cho khu trọ
        </label>
      )}
      {(!unit || mode === "CUSTOM") && (
        <Fees
          single={unit ? "room" : current ? "edit" : "create"}
          fees={[fee]}
          onChange={(rows) => set(rows[0]!)}
        />
      )}
      {(error || save.error) && (
        <p role="alert" className="text-rose-800">
          {error || errorText(save.error)}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          className={secondary}
          disabled={save.isPending}
          onClick={() => close(false)}
        >
          Hủy
        </button>
        <Button disabled={save.isPending}>Lưu dịch vụ</Button>
      </div>
    </form>
  );
}
