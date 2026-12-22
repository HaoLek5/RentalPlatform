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
import { field, vnd } from "@/app/(landlord)/properties/labels";
import { Button } from "@/components/ui/button";

export function RepairCosts({
  contractId,
  requestId,
  closed = false,
}: {
  contractId: string;
  requestId: string;
  closed?: boolean;
}) {
  const path = "/leases/" + contractId + "/maintenance";

  const q = useQuery({
    queryKey: ["repair-costs", contractId, requestId],
    queryFn: async () => costList.parse(await authenticated(path + "/costs")),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
  });
  const rows = q.data?.rows.filter((r) => r.id === requestId);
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

      {q.isLoading && <p>Đang đối chiếu…</p>}
      {q.error && <p role="alert">{errorText(q.error)}</p>}
      {!q.error && rows?.length === 0 && <p>Chưa có khoản chi phí nào.</p>}
      {q.data &&
        rows?.map((r) => (
          <CostRow
            key={r.id + r.updatedAt}
            path={path}
            row={r}

            active={q.data.active && !closed}
          />
        ))}
    </section>
  );
}
function CostRow({
  path,
  row: r,

  active,
}: {
  path: string;
  row: RepairCost;

  active: boolean;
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
      ) : r.costStatus === "PENDING_CONFIRMATION" ? (
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const fields = {
              agreedOn: String(f.get("agreedOn")),
              evidence: String(f.get("evidence")),
            };
            const agree = f.get("outcome") === "AGREED";
            change.mutate({
              action: agree ? "CONFIRM" : "DISPUTE",
              updatedAt,
              ...fields,
            });
          }}
        >
          <label>
            Ngày thỏa thuận
            <input
              className="block w-full rounded border p-2"
              type="date"
              name="agreedOn"
              required
            />
          </label>
          <label>
            Căn cứ thỏa thuận
            <textarea
              className="block w-full rounded border p-2"
              name="evidence"
              required
              maxLength={500}
            />
          </label>
          <select
            className="rounded border p-2"
            required
            name="outcome"
            defaultValue=""
          >
            <option disabled value="">
              Chọn kết quả
            </option>
            <option value="AGREED">Đã thống nhất</option>
            <option value="DISPUTED">Còn tranh chấp</option>
          </select>
          <Button>Ghi nhận kết quả</Button>
        </form>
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
            <label>
              Phân bổ chi phí
              <select
                className={field}
                value={mode}
                onChange={(e) => setMode(e.target.value)}
              >
                <option value="LANDLORD">Chủ trọ chịu</option>
                <option value="TENANT">Người thuê chịu</option>
                <option value="SHARED">Hai bên chia sẻ</option>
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
              Lý do phân bổ
              <textarea
                className={field}
                maxLength={500}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <Button disabled={!valid || !reason.trim()}>
              {mode === "LANDLORD"
                ? "Ghi nhận chủ trọ chịu"
                : "Lưu phân bổ chi phí"}
            </Button>
          </form>
        )
      )}
    </fieldset>
  );
}
