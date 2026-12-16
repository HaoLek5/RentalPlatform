"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  House,
  Building2,
  MapPin,
  DoorOpen,
  CircleUser,
  Plus,
  Search,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
} from "lucide-react";
import {
  myProfile,
  paged,
  propertyView,
  type PropertyView,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import Neighborhood from "@/components/neighborhood";
import { types, states, path, field, secondary, address, vnd } from "./labels";
import { PropertyDialog } from "./property-dialog";

export default function Properties() {
  const profile = useQuery({
    queryKey: ["me"],
    queryFn: async () => myProfile.parse(await authenticated("/users/me")),
    retry: false,
  });
  return (
    <div className="min-h-dvh bg-[#f6f7f2]">
      <header className="border-b border-emerald-900/10 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-8">
          <div className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight">
            <span className="rounded-xl bg-[#124e40] p-2 text-white">
              <House size={22} />
            </span>
            Nhà thuê
            <span className="ml-3 hidden border-l border-stone-300 pl-5 text-sm font-normal tracking-normal text-stone-600 sm:block">
              Chủ trọ
            </span>
          </div>
          <Link
            className="flex items-center gap-2 text-sm font-semibold hover:underline"
            href="/account"
          >
            <CircleUser size={18} />
            Tài khoản
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-10">
        {profile.isPending ? (
          <p role="status">Đang kiểm tra tài khoản…</p>
        ) : profile.error ? (
          <p role="alert">
            {errorText(profile.error)}{" "}
            <Link className="underline" href="/login">
              Đăng nhập
            </Link>
          </p>
        ) : profile.data.role !== "USER" ? (
          <p role="alert">
            Hãy dùng tài khoản người dùng để quản lý khu trọ.{" "}
            <Link className="underline" href="/account">
              Về tài khoản
            </Link>
          </p>
        ) : (
          <Portfolio key={profile.data.id} userId={profile.data.id} />
        )}
      </main>
    </div>
  );
}
function Portfolio({ userId }: { userId: string }) {
  const cache = useQueryClient();
  const [q, search] = useState(""),
    [type, filterType] = useState(""),
    [status, filterStatus] = useState(""),
    [page, go] = useState(1);
  const [dialog, open] = useState<string | null>(null),
    [notice, tell] = useState("");
  const filters = {
    q: q.trim() || undefined,
    type: type || undefined,
    status: status || undefined,
    page,
    limit: 12,
  };
  const list = useQuery({
    queryKey: ["properties", userId, filters],
    queryFn: async ({ signal }) =>
      paged(propertyView).parse(
        await authenticated(path, { params: filters, signal }),
      ),
    retry: false,
  });
  const data = list.data;
  const filtered = q.trim() || status || type;
  function reset() {
    search("");
    filterType("");
    filterStatus("");
    go(1);
  }
  function saved(value: PropertyView) {
    tell((dialog === "new" ? "Đã tạo " : "Đã cập nhật ") + value.name + ".");
    cache.setQueryData(["property", userId, value.id], value);
    void cache.invalidateQueries({ queryKey: ["properties", userId] });
    reset();
    open(null);
  }
  const start = (id: string) => {
    tell("");
    open(id);
  };
  const empty = data?.total === 0 && !filtered;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Khu trọ của tôi
        </h1>
        {!empty && (
          <Button onClick={() => start("new")}>
            <Plus size={18} />
            Thêm khu trọ
          </Button>
        )}
      </div>
      {notice && (
        <p
          role="status"
          className="mt-5 wrap-anywhere rounded-xl bg-emerald-100 px-4 py-3 text-sm text-emerald-950"
        >
          {notice}
        </p>
      )}
      {empty ? (
        <div className="mt-8 grid items-center gap-5 overflow-hidden rounded-3xl border border-emerald-900/10 bg-[#e2efe6] px-6 pt-8 sm:grid-cols-[1fr_0.9fr] sm:px-12 sm:pt-10">
          <div className="sm:pb-12">
            <h2 className="text-2xl font-bold tracking-tight">
              Thêm nơi cho thuê đầu tiên
            </h2>
            <p className="mt-3 max-w-sm leading-7 text-stone-700">
              Lưu địa chỉ, số liên hệ và lịch thu tiền cho từng khu trọ, căn hộ
              hoặc nhà nguyên căn.
            </p>
            <Button className="mt-6" onClick={() => start("new")}>
              <Plus size={18} />
              Thêm khu trọ
            </Button>
          </div>
          <div className="self-end">
            <Neighborhood />
          </div>
        </div>
      ) : (
        <>
          <div className="mt-7 grid items-end gap-3 text-sm sm:grid-cols-[1fr_12rem_12rem]">
            <label className="relative col-span-2 sm:col-auto">
              <Search
                className="absolute bottom-3 left-3 text-stone-500"
                size={19}
              />
              <input
                type="search"
                aria-label="Tìm theo tên hoặc địa chỉ"
                placeholder="Tìm theo tên hoặc địa chỉ"
                className={field + " pl-10"}
                value={q}
                maxLength={100}
                onChange={(e) => {
                  search(e.target.value);
                  go(1);
                }}
              />
            </label>
            <select
              aria-label="Lọc loại hình"
              className={field}
              value={type}
              onChange={(e) => {
                filterType(e.target.value);
                go(1);
              }}
            >
              <option value="">Mọi loại hình</option>
              {Object.entries(types).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select
              aria-label="Lọc trạng thái"
              className={field}
              value={status}
              onChange={(e) => {
                filterStatus(e.target.value);
                go(1);
              }}
            >
              <option value="">Mọi trạng thái</option>
              {Object.entries(states).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          {list.isPending ? (
            <p role="status" className="py-8">
              Đang tải khu trọ…
            </p>
          ) : list.isError ? (
            <p role="alert" className="py-6">
              {errorText(list.error)}{" "}
              <button className={secondary} onClick={() => list.refetch()}>
                Thử lại
              </button>
            </p>
          ) : (
            data && (
              <>
                <div className="my-5 flex items-center gap-4 text-sm text-stone-600">
                  <span>{data.total} kết quả</span>
                  {filtered && (
                    <button
                      onClick={reset}
                      className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-emerald-900 hover:underline"
                    >
                      <SlidersHorizontal size={15} />
                      Xóa bộ lọc
                    </button>
                  )}
                </div>
                {!data.items.length && (
                  <p className="py-12 text-center text-stone-600">
                    Không có khu trọ phù hợp.
                  </p>
                )}
                <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {data.items.map((o) => (
                    <li key={o.id} className="min-w-0">
                      <button
                        className="group flex h-full w-full cursor-pointer flex-col gap-4 rounded-2xl border border-stone-200 bg-white p-5 text-left shadow-sm transition hover:border-emerald-700 hover:shadow-md"
                        onClick={() => start(o.id)}
                      >
                        <span className="flex w-full flex-wrap items-center justify-between gap-2">
                          <span
                            className={
                              "rounded-xl p-3 " +
                              (o.house
                                ? "bg-orange-100 text-orange-900"
                                : "bg-emerald-50 text-emerald-900")
                            }
                          >
                            {o.house ? <House /> : <Building2 />}
                          </span>
                          <span
                            className={
                              "rounded-full px-3 py-1 text-xs font-semibold " +
                              (o.status === "ACTIVE"
                                ? "bg-emerald-50 text-emerald-800"
                                : "bg-stone-100 text-stone-700")
                            }
                          >
                            {states[o.status]}
                          </span>
                        </span>
                        <span className="block w-full wrap-anywhere">
                          <span className="text-sm text-stone-600">
                            {types[o.type]}
                          </span>
                          <strong className="mt-1 block text-xl">
                            {o.name}
                          </strong>
                        </span>
                        <span className="flex w-full gap-2 text-sm leading-6 text-stone-600">
                          <MapPin className="mt-1 shrink-0" size={16} />
                          <span className="wrap-anywhere">{address(o)}</span>
                        </span>
                        <span className="mt-auto flex w-full flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-4 text-sm font-semibold">
                          <span className="inline-flex items-center gap-2">
                            <DoorOpen size={17} />
                            {o.house
                              ? vnd(o.house.suggestedRent) + " / tháng"
                              : o.unitCount + " phòng"}
                          </span>
                          <span className="inline-flex items-center gap-1 text-emerald-800 group-hover:underline">
                            Chi tiết <ArrowRight size={16} />
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {(data.total > data.limit || page > 1) && (
                  <div className="mt-6 flex items-center justify-center gap-4 text-sm">
                    <button
                      className={secondary}
                      aria-label="Trang trước"
                      disabled={page <= 1}
                      onClick={() => go(page - 1)}
                    >
                      <ChevronLeft size={16} />
                    </button>
                    Trang {page} / {Math.ceil(data.total / data.limit)}
                    <button
                      className={secondary}
                      aria-label="Trang sau"
                      disabled={page * data.limit >= data.total}
                      onClick={() => go(page + 1)}
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}
              </>
            )
          )}
        </>
      )}
      {dialog && (
        <PropertyDialog
          id={dialog}
          userId={userId}
          close={() => open(null)}
          saved={saved}
        />
      )}
    </>
  );
}
