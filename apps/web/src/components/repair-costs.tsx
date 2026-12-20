"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  costList,
  costStatusLabels,
  repairCategories,
  repairLocations,
  type RepairCost,
  type CostDecision,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { field, secondary, vnd } from "@/app/(landlord)/properties/labels";
import { Button } from "@/components/ui/button";

export function RepairCosts({
  contractId,
  requestId,
  closed = false,
}: {
  contractId: string;
  requestId?: string;
  closed?: boolean;
}) {
  const path = "/leases/" + contractId + "/maintenance";
  const tenant = !requestId;
  const q = useQuery({
    queryKey: ["repair-costs", contractId, tenant],
    queryFn: async () => costList.parse(await authenticated(path + "/costs")),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
  });
  const rows = q.data?.rows.filter((r) => tenant || r.id === requestId);
  return (
    <section className="grid min-w-0 gap-3 rounded-xl border p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">Chi phí bảo trì</h3>
        <button
          className="underline"
          disabled={q.isFetching}
          onClick={() => void q.refetch()}
        >
          Cập nhật chi phí
        </button>
      </div>
      {tenant && rows?.some((r) => r.costStatus === "PENDING_CONFIRMATION") && (
        <p className="rounded-lg bg-amber-50 p-3 text-amber-950">
          Bạn là đại diện hiện tại. Hãy kiểm tra cả những khoản đang chờ từ
          trước khi bạn làm đại diện.
        </p>
      )}
      {q.isLoading && <p>Đang đối chiếu…</p>}
      {q.error && <p role="alert">{errorText(q.error)}</p>}
      {!q.error && rows?.length === 0 && <p>Chưa có khoản chi phí nào.</p>}
      {q.data &&
        rows?.map((r) => (
          <CostRow
            key={r.id + r.updatedAt}
            path={path}
            row={r}
            tenant={tenant}
            active={q.data.active && !closed}
            linked={q.data.linked}
          />
        ))}
    </section>
  );
}
function CostRow({
  path,
  row: r,
  tenant,
  active,
  linked,
}: {
  path: string;
  row: RepairCost;
  tenant: boolean;
  active: boolean;
  linked: boolean;
}) {
  const client = useQueryClient();
  const [reason, setReason] = useState("");
  const [total, setTotal] = useState(r.totalCost ?? "");
  const [part, setPart] = useState(r.tenantCost ?? "");
  const [mode, setMode] = useState(
    r.tenantCost && r.tenantCost !== "0"
      ? r.tenantCost === r.totalCost
        ? "TENANT"
        : "SHARED"
      : "LANDLORD",
  );
  const share = mode === "LANDLORD" ? "0" : mode === "TENANT" ? total : part;
  const valid =
    !!total &&
    !!share &&
    (mode === "LANDLORD" ||
      (BigInt(share) > 0n &&
        (mode === "TENANT" || BigInt(share) < BigInt(total))));
  const change = useMutation({
    mutationFn: (data: CostDecision) =>
      authenticated(path + "/" + r.id + "/cost", { method: "PATCH", data }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["repair-costs"] }),
        client.invalidateQueries({ queryKey: ["owner-maintenance"] }),
        client.invalidateQueries({ queryKey: ["maintenance"] }),
      ]);
    },
  });
  const updatedAt = r.updatedAt;
  const cash = (value: string, set: (value: string) => void) => (
    <input
      required
      className={field}
      inputMode="numeric"
      placeholder="0"
      value={value}
      onChange={(e) => {
        if (/^(0|[1-9]\d{0,17})?$/.test(e.target.value)) set(e.target.value);
      }}
    />
  );
  return (
    <fieldset
      className="grid min-w-0 gap-3 border-t pt-3"
      disabled={change.isPending}
    >
      <strong>
        {repairCategories[r.category]} · {repairLocations[r.location]} · #
        {r.id.slice(0, 8)}
      </strong>
      {r.resolvedAt && (
        <p>
          Đã xử lý{" "}
          {new Date(r.resolvedAt).toLocaleString("vi-VN", {
            timeZone: "Asia/Ho_Chi_Minh",
          })}
        </p>
      )}
      {r.totalCost !== null && r.tenantCost !== null && (
        <div className="grid min-w-0 gap-1 break-words rounded-lg bg-stone-50 p-3">
          <strong
            className={
              r.costStatus === "DISPUTED" ? "text-red-800" : "text-emerald-900"
            }
          >
            {costStatusLabels[r.costStatus]}
          </strong>
          <p>
            Tổng {vnd(r.totalCost)} · Chủ trọ{" "}
            {vnd(String(BigInt(r.totalCost) - BigInt(r.tenantCost)))}
          </p>
          <strong>Người thuê chịu {vnd(r.tenantCost)}</strong>
          <p>Căn cứ · {r.reason}</p>
          {r.dispute && <p>Phản đối · {r.dispute}</p>}
          {r.confirmedAt && (
            <p>
              Xác nhận lúc{" "}
              {new Date(r.confirmedAt).toLocaleString("vi-VN", {
                timeZone: "Asia/Ho_Chi_Minh",
              })}
            </p>
          )}
        </div>
      )}
      {change.error && (
        <p role="alert" className="text-red-800">
          {errorText(change.error)}
        </p>
      )}
      {!active ? (
        <p>Hồ sơ đã đóng. Chỉ xem chi phí.</p>
      ) : tenant ? (
        r.costStatus === "PENDING_CONFIRMATION" && (
          <>
            <Button
              onClick={() => change.mutate({ action: "CONFIRM", updatedAt })}
            >
              Xác nhận phần người thuê trả
            </Button>
            <label>
              Lý do phản đối
              <textarea
                className={field}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <button
              className={secondary}
              disabled={!reason.trim()}
              onClick={() =>
                change.mutate({ action: "DISPUTE", updatedAt, reason })
              }
            >
              Phản đối chi phí
            </button>
          </>
        )
      ) : (
        ["NOT_REQUIRED", "PENDING_CONFIRMATION", "DISPUTED"].includes(
          r.costStatus,
        ) && (
          <form
            className="grid min-w-0 gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (valid && reason.trim())
                change.mutate({
                  action: "PROPOSE",
                  updatedAt,
                  reason,
                  totalCost: total,
                  tenantCost: share,
                });
            }}
          >
            {!linked && (
              <p>
                Chưa có đại diện đã xác nhận. Chỉ có thể ghi chi phí do chủ trọ
                chịu.
              </p>
            )}
            <label>
              Phân bổ chi phí
              <select
                className={field}
                value={mode}
                onChange={(e) => setMode(e.target.value)}
              >
                <option value="LANDLORD">Chủ trọ chịu</option>
                <option disabled={!linked} value="TENANT">
                  Người thuê chịu
                </option>
                <option disabled={!linked} value="SHARED">
                  Hai bên chia sẻ
                </option>
              </select>
            </label>
            <label>Tổng chi phí (đồng){cash(total, setTotal)}</label>
            {mode === "SHARED" && (
              <label>Phần người thuê trả (đồng){cash(part, setPart)}</label>
            )}
            {valid ? (
              <p>
                Chủ trọ {vnd(String(BigInt(total) - BigInt(share)))} · Người
                thuê {vnd(share)}
              </p>
            ) : (
              total && (
                <p role="alert">
                  Phần chia phải lớn hơn 0 và nhỏ hơn tổng chi phí. Nếu một bên
                  chịu toàn bộ, hãy chọn lại cách phân bổ.
                </p>
              )
            )}
            <label>
              Căn cứ gửi đại diện
              <textarea
                className={field}
                maxLength={500}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <Button
              disabled={
                !valid || !reason.trim() || (!linked && mode !== "LANDLORD")
              }
            >
              {mode === "LANDLORD"
                ? "Ghi nhận chủ trọ chịu"
                : "Gửi đề xuất chi phí"}
            </Button>
          </form>
        )
      )}
    </fieldset>
  );
}
