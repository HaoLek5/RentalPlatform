"use client";
import { useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ChevronRight,
  Plus,
  CopyPlus,
  DoorOpen,
  Search,
  MapPin,
  SlidersHorizontal,
  Users,
  Scan,
} from "lucide-react";
import {
  paged,
  propertyView,
  unitView,
  type UnitView,
  type PropertyView,
} from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { OwnerPage } from "../../owner-page";
import { field, secondary, states, path, address, vnd } from "../../labels";
import { UnitDialog } from "./unit-dialog";
import { Badge, type Panel, statuses } from "./common";

export default function Units() {
  const { id } = useParams<{ id: string }>();
  return (
    <OwnerPage>
      {(userId) => <Rooms key={userId + id} userId={userId} id={id} />}
    </OwnerPage>
  );
}
function Rooms({ userId, id }: { userId: string; id: string }) {
  const cache = useQueryClient();
  const [panel, open] = useState<Panel | null>(null);
  const [q, search] = useState(""),
    [status, filter] = useState(""),
    [occupancy, occupy] = useState(""),
    [page, go] = useState(1);
  const [notice, tell] = useState("");
  const url = path + "/" + encodeURIComponent(id);
  const options = {
    q: q.trim() || undefined,
    status: status || undefined,
    occupancy: occupancy || undefined,
    page,
    limit: 12,
  };
  const property = useQuery({
    queryKey: ["property", userId, id],
    queryFn: async () => propertyView.parse(await authenticated(url)),
    retry: false,
  });
  const rooms = useQuery({
    queryKey: ["units", userId, id, options],
    enabled: property.isSuccess,
    retry: false,
    queryFn: async ({ signal }) =>
      paged(unitView).parse(
        await authenticated(url + "/units", { params: options, signal }),
      ),
  });
  const parent = property.data,
    data = rooms.data;
  function reset() {
    search("");
    filter("");
    occupy("");
    go(1);
  }
  function refresh() {
    return Promise.all(
      [
        ["units", userId, id],
        ["property", userId, id],
        ["properties", userId],
      ].map((queryKey) => cache.invalidateQueries({ queryKey })),
    );
  }
  async function saved(message: string, created: boolean) {
    if (created) reset();
    else if (data?.items.length === 1 && page > 1) go(page - 1);
    await refresh();
    tell(message);
    open(null);
  }
  const start = (value: Panel) => {
    tell("");
    open(value);
  };
  const canCreate =
    parent?.status === "ACTIVE" && parent.type !== "WHOLE_HOUSE";
  return (
    <>
      <Link
        href={path}
        className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-800 hover:underline"
      >
        <ArrowLeft size={17} />
        Khu trọ của tôi
      </Link>
      {property.error ? (
        <p role="alert" className="mt-6">
          {errorText(property.error)}
        </p>
      ) : !parent ? (
        <p>Đang tải…</p>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-5 rounded-2xl border border-emerald-950/10 bg-[#e2efe6] p-5 sm:p-7">
            <div className="min-w-0 flex-1 basis-72 wrap-anywhere">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <span
                  className={
                    "size-2 rounded-full " +
                    (parent.status === "ACTIVE"
                      ? "bg-emerald-700"
                      : "bg-amber-700")
                  }
                />
                {states[parent.status]}
              </div>
              <h1 className="mt-2 text-3xl font-bold tracking-tight">
                {parent.name}
              </h1>
              <p className="mt-2 flex items-start gap-2 text-sm text-stone-600">
                <MapPin size={16} className="mt-0.5 shrink-0" />
                {address(parent)}
              </p>
            </div>
            <button
              className={secondary}
              onClick={() => start({ mode: "property", property: parent })}
            >
              <SlidersHorizontal size={16} />
              Trạng thái khu
            </button>
          </div>
          <div className="mt-8 mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">Danh sách phòng</h2>
            {canCreate && (
              <div className="flex flex-wrap gap-2">
                <button
                  className={secondary}
                  onClick={() => start({ mode: "batch" })}
                >
                  <CopyPlus size={16} />
                  Tạo hàng loạt
                </button>
                <Button onClick={() => start({ mode: "new" })}>
                  <Plus size={17} />
                  Thêm phòng
                </Button>
              </div>
            )}
          </div>
          {parent.status !== "ACTIVE" && (
            <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
              {parent.status === "ARCHIVED"
                ? "Khôi phục khu trước khi quản lý phòng."
                : "Khu đang tạm ngưng. Bật lại khu để mở phòng hoặc thêm phòng mới."}
            </p>
          )}
          {notice && (
            <p
              role="status"
              className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900"
            >
              {notice}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2 text-sm md:grid-cols-[1fr_12rem_12rem]">
            <label className="relative col-span-2 md:col-auto">
              <Search
                className="absolute bottom-3 left-3 text-stone-500"
                size={18}
              />
              <input
                aria-label="Tìm theo mã hoặc tên"
                type="search"
                className={field + " pl-10"}
                value={q}
                maxLength={100}
                onChange={(e) => {
                  search(e.target.value);
                  go(1);
                }}
                placeholder="Tìm theo mã hoặc tên phòng"
              />
            </label>
            <select
              className={field}
              value={status}
              aria-label="Trạng thái phòng"
              onChange={(e) => {
                filter(e.target.value);
                go(1);
              }}
            >
              <option value="">Mọi trạng thái</option>
              {Object.entries(statuses).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select
              className={field}
              value={occupancy}
              aria-label="Tình trạng thuê"
              onChange={(e) => {
                occupy(e.target.value);
                go(1);
              }}
            >
              <option value="">Tình trạng thuê</option>
              <option value="VACANT">Đang trống</option>
              <option value="OCCUPIED">Đang thuê</option>
              <option value="SCHEDULED">Sắp nhận phòng</option>
            </select>
          </div>
          {rooms.error ? (
            <p role="alert" className="mt-4">
              {errorText(rooms.error)}{" "}
              <button className={secondary} onClick={() => rooms.refetch()}>
                Thử lại
              </button>
            </p>
          ) : !data ? (
            <p className="mt-6">Đang tải phòng…</p>
          ) : (
            <>
              <div className="my-4 flex items-center gap-4 text-sm text-stone-600">
                {data.total} kết quả
                {(q || status || occupancy) && (
                  <button
                    className="cursor-pointer font-semibold text-emerald-800 hover:underline"
                    onClick={reset}
                  >
                    Xóa bộ lọc
                  </button>
                )}
              </div>
              {!data.total && (
                <div className="grid place-items-center gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-12 text-center">
                  <DoorOpen className="text-emerald-800" size={34} />
                  <strong>
                    {q || status || occupancy
                      ? "Không có phòng phù hợp."
                      : "Khu này chưa có phòng."}
                  </strong>
                  {canCreate && !q && !status && !occupancy && (
                    <p className="text-sm text-stone-600">
                      Thêm từng phòng hoặc tạo tối đa 50 phòng cùng thông số.
                    </p>
                  )}
                </div>
              )}
              <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {data.items.map((room) => (
                  <RoomCard
                    key={room.id}
                    room={room}
                    parent={parent}
                    start={start}
                  />
                ))}
              </ul>
              {(page > 1 || data.total > data.limit) && (
                <div className="mt-5 flex items-center justify-center gap-4 text-sm">
                  <button
                    className={secondary}
                    disabled={page <= 1}
                    onClick={() => go(page - 1)}
                  >
                    Trang trước
                  </button>
                  {page} / {Math.max(1, Math.ceil(data.total / data.limit))}
                  <button
                    className={secondary}
                    disabled={page * data.limit >= data.total}
                    onClick={() => go(page + 1)}
                  >
                    Trang sau
                  </button>
                </div>
              )}
            </>
          )}
          {panel && (
            <UnitDialog
              initial={panel}
              parent={parent}
              close={() => open(null)}
              refresh={refresh}
              saved={saved}
            />
          )}
        </>
      )}
    </>
  );
}
function RoomCard({
  room: o,
  parent,
  start,
}: {
  room: UnitView;
  parent: PropertyView;
  start: (p: Panel) => void;
}) {
  return (
    <li className="min-w-0">
      <button
        className="flex h-full w-full cursor-pointer flex-col gap-4 rounded-2xl border border-stone-200 bg-white p-5 text-left text-sm shadow-sm hover:border-emerald-700"
        onClick={() => start({ mode: "detail", room: o })}
      >
        <span className="flex w-full items-center justify-between gap-2">
          <span className="rounded-xl bg-emerald-50 p-2.5 text-emerald-900">
            <DoorOpen size={21} />
          </span>
          <Badge status={o.status} />
        </span>
        <span className="block w-full wrap-anywhere">
          <strong className="text-xl">
            {parent.type === "WHOLE_HOUSE"
              ? "Nhà nguyên căn"
              : "Phòng " + o.code}
          </strong>
          {o.name && (
            <span className="mt-1 block text-stone-600">{o.name}</span>
          )}
        </span>
        <span className="flex flex-wrap gap-x-4 gap-y-2 text-stone-600">
          <span className="inline-flex items-center gap-1">
            <Scan size={16} />
            {o.area} m²
          </span>
          <span className="inline-flex items-center gap-1">
            <Users size={16} />
            {o.maxOccupants} người
          </span>
          {o.floor != null && <span>Tầng {o.floor}</span>}
        </span>
        <span
          className={
            o.scheduled ? "font-semibold text-amber-800" : "text-emerald-800"
          }
        >
          {o.occupied ? "Đang thuê" : "Đang trống"}
          {o.scheduled && " · Sắp nhận phòng"}
          {o.published && " · Đang đăng tin"}
        </span>
        <span className="mt-auto flex w-full items-center justify-between gap-1 border-t border-stone-100 pt-4 font-semibold">
          <span className="wrap-anywhere">{vnd(o.suggestedRent)} / tháng</span>
          <ChevronRight className="shrink-0" size={17} />
        </span>
      </button>
    </li>
  );
}
