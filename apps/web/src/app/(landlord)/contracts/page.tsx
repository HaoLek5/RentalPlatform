"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, FileText, Plus } from "lucide-react";
import { paged, draftCard, draftView } from "@rent/shared";
import { OwnerPage } from "../properties/owner-page";
import { secondary } from "../properties/labels";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Editor } from "./editor";
import { Leases, Review } from "./leases";

export default function Contracts() {
  return <OwnerPage>{(id) => <Desk key={id} owner={id} />}</OwnerPage>;
}
const date = (d: string) => d.split("-").reverse().join("/");
function Desk({ owner }: { owner: string }) {
  const [review, check] = useState("");
  const [id, open] = useState(""),
    [page, go] = useState(1),
    [notice, tell] = useState("");
  const cache = useQueryClient();
  const list = useQuery({
    queryKey: ["contracts", owner, page],
    enabled: !id,
    queryFn: async ({ signal }) =>
      paged(draftCard).parse(
        await authenticated("/contracts", { params: { page }, signal }),
      ),
  });
  const detail = useQuery({
    queryKey: ["contract", owner, id],
    enabled: !!id && id !== "new",
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) =>
      draftView.parse(await authenticated("/contracts/" + id, { signal })),
  });
  function close(code?: string) {
    if (code) {
      void cache.invalidateQueries({ queryKey: ["contracts", owner] });
      void cache.invalidateQueries({ queryKey: ["units"] });
      go(1);
    }
    tell(code ? "Đã lưu bản nháp " + code + "." : "");
    open("");
    window.scrollTo(0, 0);
  }
  if (review)
    return (
      <Review
        id={review}
        owner={owner}
        done={() => {
          check("");
          tell("");
          window.scrollTo(0, 0);
        }}
      />
    );
  if (id) {
    if (id !== "new" && !detail.data)
      return (
        <div>
          {detail.error ? errorText(detail.error) : "Đang mở hợp đồng…"}{" "}
          <button className={secondary} onClick={() => close()}>
            Trở về
          </button>
        </div>
      );
    return (
      <Editor
        owner={owner}
        initial={id === "new" ? undefined : detail.data}
        close={close}
      />
    );
  }
  const data = list.data;
  return (
    <>
      <Leases owner={owner} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Hợp đồng nháp</h1>
          <p className="mt-2 text-sm text-stone-600">
            Bản nháp chưa giữ phòng và chưa gửi cho cư dân.
          </p>
        </div>
        <Button onClick={() => open("new")}>
          <Plus size={18} />
          Tạo hợp đồng
        </Button>
      </div>
      {notice && (
        <p role="status" className="mt-4 text-emerald-800">
          {notice}
        </p>
      )}
      <section className="mt-6 divide-y rounded-2xl border bg-white">
        {list.error ? (
          <p role="alert" className="p-6">
            {errorText(list.error)}
          </p>
        ) : !data ? (
          <p className="p-6">Đang tải…</p>
        ) : !data.total ? (
          <div className="p-10 text-center">
            <FileText className="mx-auto mb-4 text-emerald-800" />
            <strong>Chưa có hợp đồng nháp</strong>
            <p className="mt-2 text-sm text-stone-600">
              Hãy chuẩn bị phòng và hồ sơ cư dân trước khi tạo hợp đồng.
            </p>
          </div>
        ) : (
          data.items.map((c) => (
            <div
              key={c.id}
              className="flex flex-wrap items-center gap-2 pr-4 pb-3 sm:flex-nowrap sm:pb-0"
            >
              <button
                className="flex w-full cursor-pointer items-center justify-between gap-4 p-5 text-left hover:bg-emerald-50"
                onClick={() => open(c.id)}
              >
                <span className="min-w-0 break-words">
                  <strong>
                    {c.propertyName} · {c.unitCode}
                  </strong>
                  <span className="mt-1 block text-xs text-stone-500">
                    {c.code}
                  </span>
                  <span className="mt-2 block text-sm">
                    {date(c.startDate)} –{" "}
                    {c.endDate ? date(c.endDate) : "Không thời hạn"}
                  </span>
                </span>
                <ChevronRight className="shrink-0" />
              </button>
              <button
                className={secondary + " ml-4 shrink-0"}
                onClick={() => check(c.id)}
              >
                Xem và xác lập
              </button>
            </div>
          ))
        )}
      </section>
      {data && data.total > data.limit && (
        <div className="mt-4 flex items-center justify-between">
          <button
            className={secondary}
            disabled={page === 1}
            onClick={() => go(page - 1)}
          >
            Trang trước
          </button>
          {page}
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
  );
}
