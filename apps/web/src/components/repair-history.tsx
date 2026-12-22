"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { repairHistory, type RepairView } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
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
}: {
  contractId: string;
  row: RepairView;
}) {
  const [open, setOpen] = useState(false);

  const base = "/leases/" + contractId + "/maintenance/" + row.id;

  const q = useQuery({
    queryKey: ["repair-history", row.id, row.updatedAt],
    gcTime: 0,
    retry: false,
    enabled: open,
    queryFn: async () =>
      repairHistory.parse(await authenticated(base + "/history")),
  });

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
    </div>
  );
}
