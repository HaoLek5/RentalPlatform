"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Plus, Search, UsersRound } from "lucide-react";
import { residentCard, paged } from "@rent/shared";
import { OwnerPage } from "../properties/owner-page";
import { field, secondary } from "../properties/labels";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Profile } from "./profile";

export default function Residents() {
  return <OwnerPage>{(id) => <Directory key={id} owner={id} />}</OwnerPage>;
}
function Directory({ owner }: { owner: string }) {
  const [q, search] = useState(""),
    [status, filter] = useState("ACTIVE"),
    [page, go] = useState(1);
  const [id, open] = useState(""),
    [notice, tell] = useState("");
  const cache = useQueryClient();
  const query = useQuery({
    queryKey: ["residents", owner, status, q, page],
    queryFn: async ({ signal }) =>
      paged(residentCard).parse(
        await authenticated("/residents", {
          params: { q: q.trim(), page, status },
          signal,
        }),
      ),
    retry: false,
  });
  const data = query.data;
  function saved(message: string, archived: boolean) {
    void cache.invalidateQueries({ queryKey: ["residents", owner] });
    search("");
    filter(archived ? "ARCHIVED" : "ACTIVE");
    go(1);
    open("");
    tell(message);
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Hồ sơ cư dân</h1>
          <p className="mt-2 text-sm text-stone-600">
            Quản lý người thuê tại tất cả khu trọ của bạn.
          </p>
        </div>
        <Button
          onClick={() => {
            tell("");
            open("new");
          }}
        >
          <Plus size={18} />
          Thêm cư dân
        </Button>
      </div>
      <div className="mt-6 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-stone-200 px-5 pt-3 pb-5 text-sm sm:flex-row">
          <label className="relative flex-1">
            <Search
              className="absolute bottom-3 left-3 text-stone-500"
              size={18}
            />
            <input
              className={field + " pl-10"}
              placeholder="Tìm tên, điện thoại hoặc email"
              aria-label="Tìm cư dân"
              type="search"
              value={q}
              maxLength={100}
              onChange={(e) => {
                search(e.target.value);
                go(1);
                tell("");
              }}
            />
          </label>
          <select
            className={field + " sm:w-52"}
            aria-label="Lọc hồ sơ"
            value={status}
            onChange={(e) => {
              filter(e.target.value);
              go(1);
              tell("");
            }}
          >
            <option value="ACTIVE">Chưa lưu trữ</option>
            <option value="ARCHIVED">Đã lưu trữ</option>
            <option value="ALL">Tất cả hồ sơ</option>
          </select>
        </div>
        {notice && (
          <p role="status" className="bg-emerald-50 px-5 py-3 text-sm">
            {notice}
          </p>
        )}
        {query.error ? (
          <p role="alert" className="p-6">
            {errorText(query.error)}{" "}
            <button className={secondary} onClick={() => query.refetch()}>
              Thử lại
            </button>
          </p>
        ) : !data ? (
          <p className="p-6">Đang tải…</p>
        ) : (
          <>
            {!data.total && (
              <div className="grid place-items-center gap-3 p-12 text-center">
                <UsersRound size={40} />
                <strong>
                  {q
                    ? "Không tìm thấy cư dân"
                    : "Chưa có hồ sơ trong danh sách này"}
                </strong>
                <p className="text-sm text-stone-600">
                  Bạn có thể thêm người thuê chưa có tài khoản.
                </p>
              </div>
            )}
            <ul className="divide-y divide-stone-100">
              {data.items.map((o) => (
                <li key={o.id}>
                  <button
                    className="flex w-full cursor-pointer items-center gap-3 px-5 py-4 text-left hover:bg-emerald-50"
                    onClick={() => {
                      open(o.id);
                      tell("");
                    }}
                  >
                    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#e2efe6] font-bold">
                      {o.fullName
                        .split(/\s+/)
                        .slice(-2)
                        .map((n) => n[0])
                        .join("")
                        .toUpperCase()}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <span className="min-w-0 flex-1 basis-56 wrap-anywhere">
                        <strong>{o.fullName}</strong>
                        <span className="mt-1 block text-sm text-stone-600">
                          {[o.phone, o.email].filter(Boolean).join(" · ") ||
                            "Chưa có liên hệ"}
                        </span>
                      </span>
                      <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold">
                        {o.archivedAt
                          ? "Đã lưu trữ"
                          : o.linked
                            ? "Đã liên kết"
                            : "Chưa liên kết"}
                      </span>
                    </span>
                    <ChevronRight size={17} />
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 p-5 text-sm">
              <span>{data.total} hồ sơ</span>
              {(page > 1 || data.total > data.limit) && (
                <div className="flex items-center gap-2">
                  <button
                    disabled={page === 1}
                    className={secondary}
                    onClick={() => go(page - 1)}
                  >
                    Trước
                  </button>
                  {page} / {Math.max(1, Math.ceil(data.total / data.limit))}
                  <button
                    disabled={page * data.limit >= data.total}
                    className={secondary}
                    onClick={() => go(page + 1)}
                  >
                    Sau
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
      {id && <Profile key={id} id={id} open={open} saved={saved} />}
    </>
  );
}
