"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  readingRow,
  propertyView,
  monthVN,
  meterValue,
  type ReadingRow,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { ReadingInfo, meterLabel } from "@/components/reading-info";
import { OwnerPage } from "../properties/owner-page";
import { field, secondary } from "../properties/labels";
import { useChoices } from "../contracts/editor";
import Link from "next/link";

export default function Readings() {
  return <OwnerPage>{(id) => <Picker key={id} owner={id} />}</OwnerPage>;
}
function Picker({ owner }: { owner: string }) {
  const [property, choose] = useState(""),
    [period, month] = useState(monthVN);
  const props = useChoices(owner, "/properties", "ACTIVE", propertyView);
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Chốt chỉ số</h1>
      <p className="mt-2 text-sm text-stone-600">
        Nhập những ô cần chốt hoặc mở ảnh để đối chiếu số cư dân gửi. Ô trống
        được bỏ qua.
      </p>
      <div className="my-6 grid gap-4 text-sm font-semibold sm:grid-cols-2">
        <label>
          Khu trọ
          <select
            name="property"
            className={field}
            value={property}
            onChange={(e) => choose(e.target.value)}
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
          Kỳ ghi
          <input
            type="month"
            className={field}
            name="period"
            max={monthVN()}
            value={period}
            onChange={(e) => month(e.target.value)}
          />
        </label>
      </div>
      {props.error && <p role="alert">{errorText(props.error)}</p>}
      {property && period ? (
        <Board
          key={property + period}
          owner={owner}
          property={property}
          period={period}
        />
      ) : (
        <p>Chọn khu trọ và tháng để mở bảng.</p>
      )}
    </>
  );
}
function initialTime(period: string) {
  if (period === monthVN())
    return new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 19);
  const d = new Date(period + "-01");
  d.setUTCMonth(d.getUTCMonth() + 1);
  return new Date(+d - 1000).toISOString().slice(0, 19);
}
type Cell = { value: string; row: ReadingRow };
function Board({
  property,
  owner,
  period,
}: {
  property: string;
  owner: string;
  period: string;
}) {
  const path = "/properties/" + property + "/readings";
  const cache = useQueryClient();
  const [cells, set] = useState<Record<string, Cell>>({}),
    [notice, tell] = useState(""),
    [at, time] = useState(() => initialTime(period)),
    [pending, filter] = useState(false);
  const query = useQuery({
    queryKey: ["readings", owner, property, period],
    retry: false,
    queryFn: async ({ signal }) =>
      readingRow
        .array()
        .parse(await authenticated(path, { params: { period }, signal })),
  });
  const rows = query.data ?? [];
  const visible = rows.filter((r) => !pending || r.entry?.status === "PENDING");
  const changes = Object.values(cells).filter((c) => c.value.trim());
  const stale = changes.some(
    ({ row }) =>
      !rows.some(
        (r) =>
          r.meterId === row.meterId &&
          r.contractId === row.contractId &&
          r.updatedAt === row.updatedAt,
      ),
  );
  async function refresh(message: string) {
    await Promise.all([
      query.refetch(),
      cache.invalidateQueries({ queryKey: ["meters"] }),
    ]);
    tell(message);
  }
  const save = useMutation({
    mutationFn: async () => {
      const items = changes.map(
        ({ value, row: { meterId, contractId, updatedAt } }) => ({
          meterId,
          contractId,
          updatedAt,
          value: value.trim().replace(",", "."),
        }),
      );
      return authenticated(path, {
        method: "POST",
        data: { period, at: new Date(at + "+07:00").toISOString(), items },
      });
    },
    onSuccess: async () => {
      set({});
      await refresh("Đã lưu bảng chỉ số.");
    },
  });
  if (query.error) return <p role="alert">{errorText(query.error)}</p>;
  if (query.isPending) return <p>Đang tải…</p>;
  if (!rows.length)
    return (
      <div className="rounded-xl border bg-white p-6">
        Chưa có hợp đồng đang thuê tính phí theo đồng hồ trong kỳ này.{" "}
        <Link href="/meters" className="underline">
          Kiểm tra đồng hồ
        </Link>
      </div>
    );
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 text-sm">
        <label className="min-w-0">
          Giờ ghi chung cho ô nhập tay (Việt Nam)
          <input
            name="at"
            type="datetime-local"
            step="1"
            className={field}
            value={at}
            onChange={(e) => time(e.target.value)}
          />
        </label>
        <button
          className={secondary}
          disabled={!!changes.length}
          onClick={() => filter(!pending)}
        >
          {pending
            ? "Tất cả"
            : "Chờ duyệt · " +
              rows.filter((r) => r.entry?.status === "PENDING").length}
        </button>
        <button className={secondary} onClick={() => query.refetch()}>
          Cập nhật
        </button>
      </div>
      <section className="divide-y rounded-2xl border bg-white">
        {!visible.length && <p className="p-6">Không có chỉ số chờ duyệt.</p>}
        {visible.map((r) => {
          const item = r.entry;
          return (
            <article
              className="grid min-w-0 gap-3 p-4 sm:grid-cols-[100px_1fr_1fr]"
              key={r.meterId}
            >
              <strong className="break-words">{r.room}</strong>
              <ReadingInfo row={r} />
              {item && item.status !== "REJECTED" ? (
                <Review
                  key={item.updatedAt + item.id}
                  entry={item}
                  refresh={refresh}
                />
              ) : !r.blocked ? (
                <label className="text-sm">
                  Chỉ số mới
                  <input
                    className={field}
                    disabled={save.isPending}
                    name="reading"
                    placeholder="Bỏ qua"
                    inputMode="decimal"
                    value={cells[r.meterId]?.value ?? ""}
                    onChange={(e) => {
                      tell("");
                      set({
                        ...cells,
                        [r.meterId]: { value: e.target.value, row: r },
                      });
                    }}
                  />
                </label>
              ) : null}
            </article>
          );
        })}
      </section>
      {notice && (
        <p className="mt-3 text-sm" role="status">
          {notice}
        </p>
      )}
      {!pending && (
        <div className="sticky bottom-2 mt-4 flex flex-wrap items-center justify-end gap-3 rounded-xl border bg-white p-3 shadow-sm">
          {save.error && (
            <p role="alert" className="text-sm text-rose-800">
              {errorText(save.error)}
            </p>
          )}
          {stale && (
            <p role="alert">Dữ liệu đã đổi. Hãy đối chiếu và nhập lại.</p>
          )}
          <button
            className={secondary}
            disabled={save.isPending}
            onClick={() => {
              set({});
              save.reset();
              tell("");
            }}
          >
            Xóa ô nhập
          </button>
          <Button
            disabled={!changes.length || save.isPending || !at || stale}
            onClick={() => {
              if (changes.length > 100)
                return tell("Mỗi lần chốt tối đa 100 đồng hồ.");
              const invalid = changes.find(
                (c) =>
                  !meterValue.safeParse(c.value.trim().replace(",", "."))
                    .success,
              );
              if (invalid)
                return tell(
                  invalid.row.room +
                    " · " +
                    meterLabel(invalid.row) +
                    " · Chỉ số không hợp lệ.",
                );
              if (
                confirm(
                  "Chốt " +
                    changes.length +
                    " chỉ số vào " +
                    at.replace("T", " ") +
                    "?",
                )
              ) {
                tell("");
                save.mutate();
              }
            }}
          >
            Chốt {changes.length} chỉ số
          </Button>
        </div>
      )}
    </>
  );
}
function Review({
  entry: e,
  refresh,
}: {
  entry: NonNullable<ReadingRow["entry"]>;
  refresh: (v: string) => Promise<void>;
}) {
  const approved = e.status === "APPROVED";
  const [value, set] = useState(e.approved ?? e.submitted),
    [reason, explain] = useState(""),
    [error, warn] = useState("");
  const review = useMutation({
    mutationFn: async (action: string) =>
      authenticated("/readings/" + e.id + "/review", {
        method: "POST",
        data: {
          action,
          updatedAt: e.updatedAt,
          value: action === "REJECT" ? undefined : value,
          reason: reason.trim() || undefined,
        },
      }),
    onSuccess: async () => refresh("Đã cập nhật chỉ số."),
  });
  function submit(action: string) {
    warn("");
    if (action !== "REJECT" && !meterValue.safeParse(value).success)
      return warn("Chỉ số không hợp lệ.");
    if ((action !== "APPROVE" || value !== e.submitted) && !reason.trim())
      return warn("Hãy nhập lý do.");
    if (
      confirm(
        action === "REJECT"
          ? "Từ chối bản gửi này?"
          : "Xác nhận chốt chỉ số " + value + "?",
      )
    )
      review.mutate(action);
  }
  return (
    <details className="min-w-0 text-sm">
      <summary className="cursor-pointer font-semibold text-emerald-900">
        {approved ? "Điều chỉnh" : "Duyệt chỉ số"}
      </summary>
      <fieldset className="mt-3 grid min-w-0 gap-3" disabled={review.isPending}>
        <label>
          Giá trị duyệt
          <input
            className={field}
            name="approved"
            inputMode="decimal"
            value={value}
            onChange={(e) => set(e.target.value.replace(",", "."))}
          />
        </label>
        <label>
          Lý do điều chỉnh hoặc từ chối
          <input
            name="reason"
            className={field}
            maxLength={500}
            value={reason}
            onChange={(e) => explain(e.target.value)}
          />
        </label>
        {(review.error || error) && (
          <p role="alert" className="text-rose-800">
            {error || errorText(review.error)}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => submit(approved ? "CORRECT" : "APPROVE")}>
            {approved ? "Lưu bản điều chỉnh" : "Duyệt"}
          </Button>
          {!approved && (
            <button className={secondary} onClick={() => submit("REJECT")}>
              Từ chối
            </button>
          )}
        </div>
      </fieldset>
    </details>
  );
}
