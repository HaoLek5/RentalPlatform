import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CopyPlus, Pencil, SlidersHorizontal, X } from "lucide-react";
import { type PropertyView, type UnitView } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { path, secondary, states } from "../../labels";
import { RoomInfo, type Panel, type Saved, statuses } from "./common";
import { UnitForm } from "./unit-form";
import { AssetPanel } from "../../asset-panel";
import { unitView } from "@rent/shared";

const titles = {
  new: "Thêm phòng",
  batch: "Tạo phòng hàng loạt",
  detail: "Chi tiết phòng",
  edit: "Chỉnh sửa phòng",
  property: "Trạng thái khu",
  status: "Trạng thái phòng",
};
type Props = {
  initial: Panel;
  parent: PropertyView;
  close: () => void;
  refresh: () => Promise<unknown>;
  saved: Saved;
};
export function UnitDialog({ initial, parent, close, refresh, saved }: Props) {
  const [panel, show] = useState(initial);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    ref.current?.scrollTo(0, 0);
  }, [panel]);
  const back = () =>
    panel.mode === "detail" || initial.mode !== "detail"
      ? close()
      : show({
          ...initial,
          room:
            panel.mode !== "property" && panel.mode !== "new" && panel.room
              ? panel.room
              : initial.room,
        });
  return (
    <dialog
      ref={ref}
      aria-labelledby="unit-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) back();
      }}
      className="m-auto max-h-[94dvh] w-[calc(100%-1.25rem)] max-w-2xl scroll-py-24 rounded-2xl bg-white text-sm text-inherit shadow-xl backdrop:bg-emerald-950/45"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-stone-200 bg-white px-5 py-4">
        <h2 id="unit-title" className="text-xl font-bold">
          {titles[panel.mode]}
        </h2>
        <button
          className="cursor-pointer rounded-lg p-2 hover:bg-stone-100"
          aria-label="Đóng"
          disabled={busy}
          onClick={close}
        >
          <X size={20} />
        </button>
      </div>
      {panel.mode === "detail" ? (
        <>
          <RoomInfo room={panel.room} />
          <Link
            className="mx-5 inline-flex rounded-lg bg-emerald-900 px-4 py-2 font-semibold text-white"
            href={"/listings?unit=" + panel.room.id}
          >
            Quản lý tin cho thuê
          </Link>
          <AssetPanel
            endpoint={"/units/" + panel.room.id}
            label={"Phòng " + panel.room.code}
            archived={
              parent.status === "ARCHIVED" || panel.room.status === "ARCHIVED"
            }
            onChanged={async () => {
              try {
                const room = unitView.parse(
                  await authenticated("/units/" + panel.room.id),
                );
                show({ mode: "detail", room });
                await refresh();
              } catch {
                close();
              }
            }}
          />
          <div className="flex flex-wrap justify-end gap-2 border-t border-stone-200 p-5">
            {parent.status === "ACTIVE" && parent.type !== "WHOLE_HOUSE" && (
              <button
                className={secondary}
                onClick={() => show({ mode: "batch", room: panel.room })}
              >
                <CopyPlus size={16} />
                Sao chép
              </button>
            )}
            {parent.status !== "ARCHIVED" && (
              <>
                <button
                  className={secondary}
                  onClick={() => show({ mode: "status", room: panel.room })}
                >
                  <SlidersHorizontal size={16} />
                  Đổi trạng thái
                </button>
                {panel.room.status !== "ARCHIVED" && (
                  <Button
                    onClick={() => show({ mode: "edit", room: panel.room })}
                  >
                    <Pencil size={16} />
                    Chỉnh sửa
                  </Button>
                )}
              </>
            )}
          </div>
        </>
      ) : panel.mode === "status" || panel.mode === "property" ? (
        <Transition
          property={panel.mode === "property" ? panel.property : parent}
          room={panel.mode === "status" ? panel.room : undefined}
          saved={saved}
          busy={busy}
          setBusy={setBusy}
          back={back}
          refresh={refresh}
        />
      ) : (
        <UnitForm
          mode={panel.mode}
          room={panel.mode === "new" ? undefined : panel.room}
          parent={parent}
          busy={busy}
          setBusy={setBusy}
          back={back}
          saved={saved}
          refresh={refresh}
        />
      )}
    </dialog>
  );
}
type ChangeProps = {
  property: PropertyView;
  room?: UnitView;
  busy: boolean;
  setBusy: (b: boolean) => void;
  saved: Saved;
  back: () => void;
  refresh: () => Promise<unknown>;
};
function Transition({
  property: p,
  room: o,
  busy,
  setBusy,
  saved,
  back,
  refresh,
}: ChangeProps) {
  const [target, choose] = useState("");
  const [error, report] = useState("");
  const status = o?.status ?? p.status;
  const whole = p.type === "WHOLE_HOUSE";
  const options = o ? statuses : states;
  const possible = Object.entries(options).filter(
    ([k]) =>
      k !== status &&
      (status !== "ARCHIVED" || k === "INACTIVE") &&
      !(o && whole && k === "ARCHIVED") &&
      !(k === "READY" && p.status !== "ACTIVE"),
  );
  const label = (s: string, name: string) =>
    status === "ARCHIVED"
      ? "Khôi phục"
      : s === "ARCHIVED"
        ? "Lưu trữ"
        : s === "INACTIVE"
          ? "Tạm ngưng"
          : s === "ACTIVE"
            ? "Bật lại khu"
            : name;
  async function apply() {
    setBusy(true);
    report("");
    try {
      await authenticated(
        (o ? "/units/" + o.id : path + "/" + p.id) + "/status",
        {
          method: "PATCH",
          data: { status: target, updatedAt: o?.updatedAt ?? p.updatedAt },
        },
      );
      await saved(
        o
          ? "Đã đổi trạng thái phòng " + o.code + "."
          : "Đã đổi trạng thái khu trọ.",
        false,
      );
    } catch (e) {
      report(errorText(e));
      void refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4 p-5 sm:p-6">
      <p className="font-semibold wrap-anywhere">
        {o ? "Phòng " + o.code : p.name} ·{" "}
        {o ? statuses[o.status] : states[p.status]}
      </p>
      <fieldset className="flex flex-wrap gap-2" disabled={busy}>
        <legend className="mb-2 text-stone-600">Chọn thao tác</legend>
        {possible.map(([k, name]) => (
          <button
            className={
              secondary +
              " aria-pressed:border-emerald-900 aria-pressed:bg-emerald-100"
            }
            key={k}
            aria-pressed={target === k}
            onClick={() => {
              choose(k);
              report("");
            }}
          >
            {label(k, name)}
          </button>
        ))}
      </fieldset>
      {status === "ARCHIVED" ? (
        <p>
          Khôi phục về trạng thái tạm ngưng. Bạn cần bật lại riêng để tiếp tục
          khai thác.
        </p>
      ) : (
        <>
          {whole && (
            <p>
              Thao tác lưu trữ và khôi phục nhà nguyên căn áp dụng đồng thời cho
              khu và phòng WHOLE ở cấp khu.
            </p>
          )}
          {target === "ARCHIVED" && (
            <p>
              {!o && !whole ? "Cần lưu trữ mọi phòng trước. " : ""}Lịch sử và mã
              phòng vẫn được giữ.
            </p>
          )}
          {target === "INACTIVE" && (
            <p>
              Tạm ngưng sẽ chặn khai thác mới. Hãy xử lý hợp đồng và tin đang
              đăng trước.
            </p>
          )}
          {target === "MAINTENANCE" && (
            <p>Việc bảo trì giữ nguyên hợp đồng và quyền cư trú.</p>
          )}
          {o?.scheduled && (
            <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
              Phòng này có lịch nhận phòng sắp tới.
            </p>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-rose-800">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button className={secondary} onClick={back} disabled={busy}>
          Hủy
        </button>
        <Button disabled={busy || !target} onClick={apply}>
          Xác nhận
        </Button>
      </div>
    </div>
  );
}
