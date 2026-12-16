"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { billTarget, billMonth, propertyView, monthVN } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { OwnerPage } from "../properties/owner-page";
import { useChoices } from "../contracts/editor";
import { field } from "../properties/labels";
import { Preview } from "./preview";
import { Register } from "./register";

export default function Billing() {
  return (
    <OwnerPage>{(owner) => <Picker owner={owner} key={owner} />}</OwnerPage>
  );
}
function Picker({ owner }: { owner: string }) {
  const [property, choose] = useState(""),
    [period, change] = useState(monthVN),
    [id, select] = useState("");
  const properties = useChoices(owner, "/properties", "ACTIVE", propertyView);
  const enabled = !!property && billMonth.safeParse(period).success;
  const contracts = useQuery({
    queryKey: ["bill-targets", owner, property, period],
    enabled,
    retry: false,
    queryFn: async ({ signal }) =>
      billTarget.array().parse(
        await authenticated("/properties/" + property + "/billing", {
          params: { period },
          signal,
        }),
      ),
  });
  const error = properties.error || contracts.error;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold tracking-tight">Tính tiền thuê</h1>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900">
          Hóa đơn định kỳ
        </span>
      </div>
      <p className="mt-2 text-sm text-stone-600">
        Tháng thu gồm khoản trả trước của tháng đã chọn và khoản trả sau của
        tháng liền trước.
      </p>
      <div className="my-6 grid gap-4 text-sm font-semibold sm:grid-cols-2 lg:grid-cols-[1fr_0.8fr_1.4fr]">
        <label className="min-w-0">
          Khu trọ
          <select
            className={field}
            name="property"
            value={property}
            onChange={(e) => {
              choose(e.target.value);
              select("");
            }}
          >
            <option value="">Chọn khu trọ</option>
            {properties.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0">
          Tháng thu
          <input
            type="month"
            name="period"
            className={field}
            value={period}
            onChange={(e) => {
              change(e.target.value);
              select("");
            }}
          />
        </label>
        <label className="min-w-0 sm:col-span-2 lg:col-span-1">
          Phòng và hợp đồng
          <select
            className={field}
            name="contract"
            disabled={!contracts.data?.length}
            value={id}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">
              {contracts.data?.length === 0
                ? "Không có hợp đồng phù hợp"
                : "Chọn hợp đồng"}
            </option>
            {contracts.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.room} · {c.code}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error ? (
        <p role="alert">{errorText(error)}</p>
      ) : id && enabled ? (
        <Preview
          key={id + period}
          id={id}
          period={period}
          owner={owner}
          property={property}
        />
      ) : (
        <p className="rounded-2xl border bg-white p-6 text-sm">
          Chọn hợp đồng để tính thử và nhập phí riêng, hoặc chọn nhiều phòng bên
          dưới để tạo nháp.
        </p>
      )}
      {enabled && contracts.data && (
        <Register
          key={property + period}
          owner={owner}
          property={property}
          period={period}
          targets={contracts.data}
        />
      )}
    </>
  );
}
