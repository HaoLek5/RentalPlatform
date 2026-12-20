"use client";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  repairHistory,
  type RepairResponse,
  type RepairView,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { field, secondary } from "@/app/(landlord)/properties/labels";
const labels: Record<string, string> = {
  OPEN: "Đã báo hỏng",
  TAKE_OVER: "Chủ trọ đã nhận toàn bộ trách nhiệm",
  ACKNOWLEDGE: "Đã tiếp nhận",
  START: "Bắt đầu xử lý",
  UPDATE: "Cập nhật tiến độ",
  RESOLVE: "Đã xử lý",
  CLOSE: "Cư dân xác nhận đóng",
  REOPEN: "Yêu cầu sửa lại",
  AUTO_CLOSE: "Tự đóng sau 72 giờ",
};
export function RepairHistory({
  contractId,
  row,
  tenant = false,
}: {
  contractId: string;
  row: RepairView;
  tenant?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const base = "/leases/" + contractId + "/maintenance/" + row.id;
  const cache = useQueryClient();
  const q = useQuery({
    queryKey: ["repair-history", row.id, row.updatedAt],
    gcTime: 0,
    retry: false,
    enabled: open,
    queryFn: async () =>
      repairHistory.parse(await authenticated(base + "/history")),
  });
  const reply = useMutation({
    mutationFn: (data: RepairResponse) =>
      authenticated(base + "/response", { method: "PATCH", data }),
    onSuccess: async () => {
      setReason("");
      await Promise.all(
        ["maintenance", "owner-maintenance", "repair-costs"].map((key) =>
          cache.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  const updatedAt = row.updatedAt;
  return (
    <div className="grid min-w-0 gap-2">
      <details onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer font-semibold">
          Lịch sử xử lý
        </summary>
        {q.error && <p role="alert">{errorText(q.error)}</p>}
        <ol className="my-2 grid gap-2 border-l pl-3">
          {q.data?.map((item, i) => (
            <li key={i}>
              <small>
                {new Date(item.at).toLocaleString("vi-VN", {
                  timeZone: "Asia/Ho_Chi_Minh",
                })}
              </small>
              <p>
                {labels[item.action.replace("MAINTENANCE_", "")] ?? item.action}
                {item.note && " · " + item.note}
              </p>
            </li>
          ))}
        </ol>
      </details>
      {tenant && row.status === "RESOLVED" && (
        <fieldset disabled={reply.isPending} className="grid min-w-0 gap-2">
          <p>
            Yêu cầu tự đóng sau 72 giờ từ khi báo đã xử lý nếu không có phản đối
            hoặc chi phí chờ xác nhận.
          </p>
          <Button onClick={() => reply.mutate({ action: "CLOSE", updatedAt })}>
            Xác nhận và đóng yêu cầu
          </Button>
          <label>
            Lý do cần sửa lại
            <textarea
              maxLength={1000}
              className={field}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <button
            disabled={!reason.trim()}
            className={secondary}
            onClick={() =>
              reply.mutate({ action: "REOPEN", reason, updatedAt })
            }
          >
            Yêu cầu xử lý lại
          </button>
          {reply.error && <p role="alert">{errorText(reply.error)}</p>}
        </fieldset>
      )}
    </div>
  );
}
