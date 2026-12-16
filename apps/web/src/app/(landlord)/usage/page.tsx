"use client";
import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Droplets, Zap, RefreshCw } from "lucide-react";
import {
  usageReport,
  propertyView,
  monthVN,
  type UsageRow,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { stamp } from "@/components/reading-info";
import { OwnerPage } from "../properties/owner-page";
import { field, secondary } from "../properties/labels";
import { useChoices } from "../contracts/editor";

export default function Usage() {
  return (
    <OwnerPage>{(owner) => <Picker key={owner} owner={owner} />}</OwnerPage>
  );
}
function Picker({ owner }: { owner: string }) {
  const [property, select] = useState(""),
    [period, change] = useState(monthVN);
  const choices = useChoices(owner, "/properties", "ACTIVE", propertyView);
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Tiêu thụ điện nước</h1>
      <p className="mt-2 text-sm text-stone-600">
        Đối chiếu chỉ số đã duyệt và giá theo hợp đồng trước khi tính tiền.
      </p>
      <div className="my-6 grid gap-4 text-sm font-semibold sm:grid-cols-2">
        <label>
          Khu trọ
          <select
            className={field}
            name="property"
            value={property}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">Chọn khu trọ</option>
            {choices.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tháng tiêu thụ
          <input
            name="period"
            type="month"
            max={monthVN()}
            className={field}
            value={period}
            onChange={(e) => change(e.target.value)}
          />
        </label>
      </div>
      {choices.error && <p role="alert">{errorText(choices.error)}</p>}
      {property && period ? (
        <Report
          key={property + period}
          owner={owner}
          property={property}
          period={period}
        />
      ) : (
        <p className="rounded-xl border bg-white p-6 text-sm">
          Chọn khu trọ và tháng để xem báo cáo.
        </p>
      )}
    </>
  );
}
const labels = {
  READY: "Đủ dữ liệu",
  REVIEW: "Cần xác nhận",
  BLOCKED: "Chưa thể tính",
};
const tones = {
  READY: "bg-emerald-50 text-emerald-900",
  REVIEW: "bg-amber-100 text-amber-900",
  BLOCKED: "bg-rose-50 text-rose-900",
};
const numberText = (s: string) => s.replace(".", ",");
function Report({
  owner,
  property,
  period,
}: {
  owner: string;
  property: string;
  period: string;
}) {
  const [filter, set] = useState("ALL");
  const path = "/properties/" + property + "/usage";
  const query = useQuery({
    queryKey: ["usage", owner, property, period],
    retry: false,
    queryFn: async ({ signal }) =>
      usageReport.parse(
        await authenticated(path, { params: { period }, signal }),
      ),
  });
  const data = query.data;
  if (query.error) return <p role="alert">{errorText(query.error)}</p>;
  if (!data) return <p>Đang tổng hợp…</p>;
  if (!data.rows.length)
    return (
      <div className="rounded-xl border bg-white p-6">
        Chưa có hợp đồng tính theo đồng hồ trong kỳ này.
      </div>
    );
  const visible = data.rows.filter(
    (r) => filter === "ALL" || r.status === filter,
  );
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        {(["ELECTRICITY", "WATER"] as const).map((type) => {
          const electric = type === "ELECTRICITY";
          const rows = data.rows.filter((r) => r.type === type);
          const count = rows.filter((r) => r.status === "READY").length;
          return (
            <section key={type} className="rounded-2xl border bg-white p-5">
              <h2 className="flex items-center gap-2 font-semibold">
                {electric ? (
                  <Zap className="text-amber-600" />
                ) : (
                  <Droplets className="text-sky-700" />
                )}
                {electric ? "Điện" : "Nước"} đủ dữ liệu
              </h2>
              <p className="my-2 break-words text-3xl font-bold">
                {count
                  ? numberText(electric ? data.electricity : data.water)
                  : "—"}{" "}
                <span className="text-lg">{electric ? "kWh" : "m³"}</span>
              </p>
              <p className="text-sm text-stone-600">
                {count}/{rows.length} hợp đồng được cộng vào tổng
              </p>
            </section>
          );
        })}
      </div>
      <div className="my-5 flex flex-wrap items-center justify-between gap-3">
        <select
          aria-label="Lọc trạng thái"
          value={filter}
          onChange={(e) => set(e.target.value)}
          className={secondary}
        >
          <option value="ALL">Tất cả ({data.rows.length})</option>
          {Object.entries(labels).map(([k, v]) => (
            <option key={k} value={k}>
              {v} ({data.rows.filter((r) => r.status === k).length})
            </option>
          ))}
        </select>
        <button
          className={secondary}
          disabled={query.isFetching}
          onClick={() => query.refetch()}
        >
          <RefreshCw size={16} />
          Cập nhật
        </button>
      </div>
      <div className="grid gap-3">
        {!visible.length && <p>Không có dòng phù hợp.</p>}
        {visible.map((r) => (
          <Row
            key={r.contractId + r.type + r.revision}
            row={r}
            path={path}
            refresh={async () => {
              await query.refetch();
            }}
          />
        ))}
      </div>
      <p className="mt-5 text-sm text-stone-600">
        Cảnh báo khi mức dùng vượt 200% trung bình ba kỳ liền trước cùng hợp
        đồng, mỗi kỳ có thời lượng chênh tối đa 20% so với thời lượng kỳ đối
        chiếu. Thiếu dữ liệu sẽ không tự ước tính.
      </p>
    </>
  );
}
function Row({
  row: r,
  path,
  refresh,
}: {
  row: UsageRow;
  path: string;
  refresh: () => Promise<void>;
}) {
  const unit = r.type === "WATER" ? "m³" : "kWh";
  const check = useMutation({
    mutationFn: async () =>
      authenticated(path + "/confirm", {
        method: "POST",
        data: {
          contractId: r.contractId,
          type: r.type,
          period: r.period,
          revision: r.revision,
        },
      }),
    onSuccess: refresh,
  });
  return (
    <section className="grid min-w-0 gap-3 rounded-2xl border bg-white p-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 break-words">
          <h3 className="text-lg font-bold">
            {r.room} · {r.type === "WATER" ? "Nước" : "Điện"}
          </h3>
          <p className="text-xs text-stone-600">{r.code}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <strong className="text-lg">
            {r.quantity === null ? "—" : numberText(r.quantity) + " " + unit}
          </strong>
          <span
            className={"rounded-lg px-3 py-2 font-semibold " + tones[r.status]}
          >
            {labels[r.status]}
          </span>
        </div>
      </div>
      {r.problems.map((p) => (
        <p className="text-rose-800" key={p}>
          {p}
        </p>
      ))}
      {r.status === "BLOCKED" && (
        <div className="flex flex-wrap gap-3">
          <Link className="underline" href="/readings">
            Chốt chỉ số
          </Link>
          <Link className="underline" href="/meters">
            Lịch sử đồng hồ
          </Link>
          <Link className="underline" href="/contracts">
            Kiểm tra giá
          </Link>
        </div>
      )}
      {r.quantity === "0" && (
        <p className="text-amber-900">
          Chỉ số không tăng trong kỳ. Hãy kiểm tra lại nếu phòng vẫn có người ở.
        </p>
      )}
      {r.average !== null && (
        <p
          className={
            r.spike ? "font-semibold text-amber-900" : "text-stone-600"
          }
        >
          {r.spike ? "Tiêu thụ tăng đột biến. " : ""}Trung bình ba kỳ trước{" "}
          {numberText(r.average)} {unit}. {r.confirmed && "Đã xác nhận."}
        </p>
      )}
      {r.segments.length > 0 && (
        <details>
          <summary className="cursor-pointer font-semibold text-emerald-900">
            Chi tiết {r.segments.length} đoạn tiêu thụ
          </summary>
          <ol className="mt-3 grid gap-2">
            {r.segments.map((s, i) => (
              <li
                key={s.startId + s.endId}
                className="grid gap-2 break-words rounded-lg bg-stone-50 p-3"
              >
                <strong>
                  {i + 1}. Sê-ri {s.serial ?? "chưa ghi"} ·{" "}
                  {numberText(s.unitPrice)} ₫/{unit}
                </strong>
                <p>
                  {stamp(s.from)} → {stamp(s.to)}
                </p>
                <p>
                  {numberText(s.end)} − {numberText(s.start)} ={" "}
                  <strong>
                    {numberText(s.quantity)} {unit}
                  </strong>
                </p>
              </li>
            ))}
          </ol>
        </details>
      )}
      {r.status === "REVIEW" && (
        <Button
          className="justify-self-start"
          disabled={check.isPending}
          onClick={() => {
            if (
              confirm(
                "Bạn đã đối chiếu " +
                  r.quantity +
                  " " +
                  unit +
                  " của phòng " +
                  r.room +
                  " với chỉ số thực tế?",
              )
            )
              check.mutate();
          }}
        >
          Xác nhận đã kiểm tra
        </Button>
      )}
      {check.error && <p role="alert">{errorText(check.error)}</p>}
    </section>
  );
}
