import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, LockOpen } from "lucide-react";
import { adminUser, adminLog, paged, type AdminUser } from "@rent/shared";
import { authenticated } from "@/lib/session";
import {
  Badge,
  Editor,
  Feedback,
  Filters,
  Pages,
  field,
  line,
  size,
  small,
} from "./controls";

const labels = {
  ACTIVE: "Hoạt động",
  SUSPENDED: "Đã khóa",
  DEACTIVATED: "Ngừng sử dụng",
};
const path = "/admin/users";
export function Users() {
  const [q, search] = useState(""),
    [status, filter] = useState(""),
    [page, go] = useState(1);
  const [target, select] = useState<AdminUser | null>(null);
  const cache = useQueryClient();
  const query = useQuery({
    queryKey: ["admin-users", q, status, page],
    queryFn: ({ signal }) =>
      authenticated(path, {
        signal,
        params: { q, status: status || undefined, page, limit: size },
      }).then((data) => paged(adminUser).parse(data)),
  });
  const lock = target?.status === "ACTIVE";
  const action = lock ? "Khóa" : "Mở khóa";
  const change = useMutation({
    mutationFn: (reason: string) =>
      authenticated(path + "/" + target!.id + "/status", {
        method: "PATCH",
        data: { status: lock ? "SUSPENDED" : "ACTIVE", reason },
      }),
    onSuccess: () => {
      select(null);
      if (status && page > 1 && query.data?.items.length === 1) go(page - 1);
    },
    onSettled: async () => {
      await cache.invalidateQueries({ queryKey: ["admin-users"] });
      await cache.invalidateQueries({ queryKey: ["logs"] });
    },
  });
  return (
    <>
      <Filters
        q={q}
        onQuery={(s) => {
          search(s);
          go(1);
        }}
        hint="Tìm theo tên hoặc email"
        labels={labels}
        state={status}
        onFilter={(s) => {
          filter(s);
          go(1);
        }}
      />
      <Feedback loading={query.isPending} error={query.error} />
      <ul className="divide-y divide-stone-100">
        {query.data?.items.map((u) => (
          <li key={u.id} className={line}>
            <div className="min-w-0 flex-1 basis-60 wrap-anywhere">
              <strong>{u.fullName}</strong>
              {u.role === "ADMIN" && (
                <span className="ml-2 text-xs font-bold text-emerald-700">
                  ADMIN
                </span>
              )}
              <p className="text-stone-600">{u.email}</p>
              {!u.emailVerifiedAt && (
                <p className="text-xs text-amber-800">Chưa xác minh</p>
              )}
            </div>
            <Badge state={u.status} label={labels[u.status]} />
            <div className="sm:w-28 sm:text-right">
              {u.role === "USER" && u.status !== "DEACTIVATED" && (
                <button
                  className={small}
                  onClick={() => {
                    change.reset();
                    select(u);
                  }}
                >
                  {u.status === "ACTIVE" ? (
                    <>
                      <Lock size={15} />
                      Khóa
                    </>
                  ) : (
                    <>
                      <LockOpen size={15} />
                      Mở khóa
                    </>
                  )}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {query.data && <Pages page={page} go={go} total={query.data.total} />}
      {target && (
        <Editor
          title={action + " tài khoản"}
          save={(v) => change.mutate(String(v.get("reason")))}
          close={() => select(null)}
          busy={change.isPending}
          error={change.error}
          submit={"Xác nhận " + action.toLowerCase()}
        >
          <strong className="wrap-anywhere">{target.email}</strong>
          <p>
            {lock
              ? "Tất cả thiết bị sẽ bị đăng xuất."
              : "Người dùng cần đăng nhập lại trên từng thiết bị."}
          </p>
          <label>
            Lý do ghi vào nhật ký
            <textarea
              className={field}
              required
              name="reason"
              maxLength={500}
            />
          </label>
        </Editor>
      )}
    </>
  );
}
export const actions: Record<string, string> = {
  REVIEW_REPORT_KEEP: "Giữ đánh giá",
  REVIEW_REPORT_HIDE: "Ẩn đánh giá",
  ADMIN_BOOTSTRAP: "Cấp ADMIN đầu tiên",
  USER_SUSPEND: "Khóa tài khoản",
  USER_RESTORE: "Mở khóa tài khoản",
  OPTION_CREATE: "Thêm mục",
  OPTION_UPDATE: "Cập nhật mục",
  OPTION_ORDER: "Sắp xếp danh mục",
  LISTING_BLOCK: "Khóa tin",
  LISTING_UNBLOCK: "Gỡ khóa tin",
};
export function Logs() {
  const [page, go] = useState(1);
  const query = useQuery({
    queryKey: ["logs", page],
    queryFn: async () =>
      paged(adminLog).parse(
        await authenticated("/admin/audit-logs", {
          params: { page, limit: size },
        }),
      ),
  });
  return (
    <>
      <Feedback loading={query.isPending} error={query.error} />
      <ul className="divide-y divide-stone-100">
        {query.data?.items.map((row) => (
          <li key={row.id} className={line + " items-start"}>
            <div className="min-w-0 flex-1 basis-64 wrap-anywhere">
              <strong>{actions[row.action] ?? row.action}</strong> ·{" "}
              {row.actor?.fullName ?? "Hệ thống"}
              {row.reason && <p className="my-1">{row.reason}</p>}
              {row.entityId && (
                <p className="text-xs text-stone-500">
                  {row.entityType === "User" ? "Tài khoản" : "Mục"} ·{" "}
                  {row.entityId}
                </p>
              )}
            </div>
            <time className="text-stone-600" dateTime={row.createdAt}>
              {new Date(row.createdAt).toLocaleString("vi-VN", {
                timeZone: "Asia/Ho_Chi_Minh",
              })}
            </time>
          </li>
        ))}
      </ul>
      {query.data && <Pages page={page} go={go} total={query.data.total} />}
    </>
  );
}
