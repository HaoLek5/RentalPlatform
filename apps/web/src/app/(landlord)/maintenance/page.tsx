"use client";
import { RepairHistory } from "@/components/repair-history";
import { RepairCosts } from "@/components/repair-costs";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ownerRepair,
  repairCategories,
  repairLocations,
  repairPriorities,
  repairStatuses,
  type OwnerRepair,
  type RepairChange,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Photo } from "@/components/maintenance-photo";
import { Button } from "@/components/ui/button";
import { OwnerPage } from "../properties/owner-page";
import { field, secondary } from "../properties/labels";

const priority = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 };
const stamp = (date: string) =>
  new Date(date).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const options = (items: Record<string, string>) =>
  Object.entries(items).map(([key, name]) => (
    <option key={key} value={key}>
      {name}
    </option>
  ));

function Actions({ r }: { r: OwnerRepair }) {
  const cache = useQueryClient();
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const change = useMutation({
    mutationFn: (input: RepairChange) =>
      authenticated("/maintenance/" + r.id, { method: "PATCH", data: input }),
    onSuccess: async () => {
      await Promise.all(
        [
          "owner-maintenance",
          "maintenance",
          "repair-costs",
          "owner-dashboard",
        ].map((name) => cache.invalidateQueries({ queryKey: [name] })),
      );
    },
  });
  const updatedAt = r.updatedAt;
  const note = message.trim();
  return (
    <fieldset className="grid min-w-0 gap-3" disabled={change.isPending}>
      {r.canTakeOver && (
        <details className="rounded-lg border border-amber-200 bg-amber-50 p-3">
          <summary className="cursor-pointer font-semibold text-amber-950">
            Nhận trách nhiệm trước bàn giao
          </summary>
          <p className="my-2">
            Bạn chịu toàn bộ chi phí. Người thuê sẽ không bị thu thêm cho yêu
            cầu này. Tiến độ sửa chữa được giữ nguyên.
          </p>
          <label>
            Lý do nhận trách nhiệm
            <textarea
              className={field}
              maxLength={1000}
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <Button
            disabled={!reason.trim()}
            onClick={() => {
              if (
                window.confirm(
                  "Nhận toàn bộ trách nhiệm cho “" +
                    r.title +
                    "”? Bạn sẽ không thể chuyển lại chi phí cho người thuê.",
                )
              )
                change.mutate({
                  action: "TAKE_OVER",
                  updatedAt,
                  reason: reason.trim(),
                });
            }}
          >
            Xác nhận nhận trách nhiệm
          </Button>
        </details>
      )}
      {r.status === "OPEN" && (
        <Button
          onClick={() => change.mutate({ updatedAt, action: "ACKNOWLEDGE" })}
        >
          Tiếp nhận yêu cầu
        </Button>
      )}
      {(r.status === "ACKNOWLEDGED" || r.status === "REOPENED") && (
        <Button onClick={() => change.mutate({ updatedAt, action: "START" })}>
          Bắt đầu xử lý
        </Button>
      )}
      {r.status === "IN_PROGRESS" && (
        <>
          <label>
            Phản hồi cho cư dân
            <textarea
              rows={3}
              className={field}
              maxLength={1000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Ghi tiến độ hoặc kết quả sửa chữa"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              className={secondary + " disabled:opacity-50"}
              disabled={!note}
              onClick={() =>
                change.mutate({ updatedAt, action: "UPDATE", note })
              }
            >
              Gửi tiến độ
            </button>
            <Button
              disabled={!note}
              onClick={() =>
                change.mutate({ updatedAt, action: "RESOLVE", note })
              }
            >
              Xác nhận đã xử lý
            </Button>
          </div>
        </>
      )}
      {change.error && (
        <p role="alert" className="text-red-800">
          {errorText(change.error)}
        </p>
      )}
    </fieldset>
  );
}
function Request({ r }: { r: OwnerRepair }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="min-w-0 rounded-xl border border-stone-200 bg-white p-4 text-sm"
    >
      <summary className="cursor-pointer break-words">
        <strong>
          {r.property} · Phòng {r.room} · {r.title}
        </strong>
        <span className="mt-2 flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-emerald-50 px-2 py-1 font-medium text-emerald-900">
            {repairStatuses[r.status]}
          </span>
          <span
            className={
              priority[r.priority] < 2
                ? "font-semibold text-red-800"
                : "text-stone-600"
            }
          >
            {repairPriorities[r.priority]}
          </span>
          <span>
            {repairCategories[r.category]} · {repairLocations[r.location]}
          </span>
          <span
            className={
              r.takenOver
                ? "font-semibold text-emerald-800"
                : "font-semibold text-amber-900"
            }
          >
            {r.takenOver
              ? "Chủ trọ chịu toàn bộ chi phí"
              : r.blocksHandover
                ? "Cần xử lý trước bàn giao"
                : ""}
          </span>
        </span>
      </summary>
      <div className="mt-4 grid min-w-0 gap-3 break-words border-t pt-3">
        <p>
          {r.reporter} · {r.contractCode} · Gửi lúc {stamp(r.createdAt)}
        </p>
        <p className="whitespace-pre-wrap">{r.description}</p>
        {r.preferredTime && <p>Thời gian thuận tiện · {r.preferredTime}</p>}
        {!!r.photos.length && (
          <div className="flex flex-wrap gap-2">
            {r.photos.map((media, i) => (
              <Photo
                key={media}
                path={
                  "/leases/" +
                  r.contractId +
                  "/maintenance/" +
                  r.id +
                  "/photos/" +
                  media
                }
                index={i + 1}
              />
            ))}
          </div>
        )}
        {r.resolutionNote && (
          <p className="whitespace-pre-wrap rounded-lg bg-stone-50 p-3">
            {r.status === "RESOLVED" ? "Kết quả" : "Phản hồi mới nhất"} ·{" "}
            {r.resolutionNote}
          </p>
        )}
        <small>Cập nhật {stamp(r.updatedAt)}</small>
        <Actions key={r.updatedAt} r={r} />
        <RepairHistory contractId={r.contractId} row={r} />
        {open && (r.status === "RESOLVED" || r.status === "CLOSED") && (
          <RepairCosts
            contractId={r.contractId}
            requestId={r.id}
            closed={r.takenOver || r.status === "CLOSED"}
          />
        )}
      </div>
    </details>
  );
}
function Inbox({ owner }: { owner: string }) {
  const [blocking, setBlocking] = useState(false);
  const [property, setProperty] = useState("");
  const [status, setStatus] = useState("");
  const [level, setLevel] = useState("");
  const [search, setSearch] = useState("");
  const q = useQuery({
    queryKey: ["owner-maintenance", owner],
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () =>
      ownerRepair.array().parse(await authenticated("/maintenance")),
  });
  const rows = q.data ?? [];
  const properties = new Map(rows.map((r) => [r.propertyId, r.property]));
  const filtered = rows
    .filter(
      (r) =>
        (!blocking || r.blocksHandover) &&
        (!property || property === r.propertyId) &&
        (!status || status === r.status) &&
        (!level || level === r.priority) &&
        [r.title, r.room, r.contractCode, r.reporter].some((v) =>
          v.toLowerCase().includes(search.trim().toLowerCase()),
        ),
    )
    .sort((a, b) => priority[a.priority] - priority[b.priority]);
  return (
    <section className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Yêu cầu bảo trì</h1>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={blocking}
            onChange={(e) => setBlocking(e.target.checked)}
          />
          Cần xử lý trước bàn giao (
          {rows.filter((r) => r.blocksHandover).length})
        </label>
        <button
          className={secondary}
          disabled={q.isFetching}
          onClick={() => void q.refetch()}
        >
          Tải lại danh sách
        </button>
      </div>
      <div className="grid min-w-0 gap-3 rounded-xl bg-white p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <label>
          Khu trọ
          <select
            className={field}
            value={property}
            onChange={(e) => setProperty(e.target.value)}
          >
            <option value="">Tất cả khu</option>
            {options(Object.fromEntries(properties))}
          </select>
        </label>
        <label>
          Trạng thái
          <select
            className={field}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">Tất cả trạng thái</option>
            {options(repairStatuses)}
          </select>
        </label>
        <label>
          Mức ưu tiên
          <select
            className={field}
            value={level}
            onChange={(e) => setLevel(e.target.value)}
          >
            <option value="">Tất cả mức</option>
            {options(repairPriorities)}
          </select>
        </label>
        <label>
          Tìm kiếm
          <input
            className={field}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Phòng, hợp đồng, tên, tiêu đề"
          />
        </label>
      </div>
      {q.isPending ? (
        <p>Đang tải…</p>
      ) : q.error ? (
        <p role="alert">{errorText(q.error)}</p>
      ) : (
        <>
          <p role="status" className="text-sm">
            {filtered.length} yêu cầu · Ưu tiên khẩn cấp trước
          </p>
          {!filtered.length && (
            <p>
              {rows.length
                ? "Không có yêu cầu phù hợp với bộ lọc."
                : "Chưa có cư dân báo hỏng."}
            </p>
          )}
          {filtered.map((r) => (
            <Request key={r.id} r={r} />
          ))}
        </>
      )}
    </section>
  );
}
export default function MaintenancePage() {
  return <OwnerPage>{(owner) => <Inbox owner={owner} />}</OwnerPage>;
}
