import { Details } from "./details";
import { AssetPanel } from "./asset-panel";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pencil, X } from "lucide-react";
import { propertyView, type PropertyView } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { path, secondary } from "./labels";
import { PropertyForm } from "./property-form";

type Props = {
  id: string;
  userId: string;
  close: () => void;
  saved: (o: PropertyView) => void;
};
export function PropertyDialog({ id, userId, close, saved }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [draft, edit] = useState<PropertyView | null>(null);
  const create = id === "new";
  const detail = useQuery({
    queryKey: ["property", userId, id],
    queryFn: async () =>
      propertyView.parse(await authenticated(path + "/" + id)),
    enabled: !create,
    retry: false,
  });
  const item = detail.data;
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      aria-labelledby="property-title"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      className="m-auto max-h-[94dvh] w-[calc(100%-1.25rem)] max-w-3xl rounded-2xl bg-white text-inherit shadow-2xl backdrop:bg-emerald-950/45"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-stone-200 bg-white px-5 py-4 sm:px-7">
        <h2 id="property-title" className="text-xl font-bold">
          {create
            ? "Thêm khu trọ"
            : draft
              ? "Chỉnh sửa khu trọ"
              : "Chi tiết khu trọ"}
        </h2>
        <button
          disabled={busy}
          className="cursor-pointer rounded-lg p-2 hover:bg-stone-100"
          aria-label="Đóng"
          onClick={close}
        >
          <X size={20} />
        </button>
      </div>
      {create || draft ? (
        <PropertyForm
          key={draft?.updatedAt ?? "new"}
          initial={draft}
          saved={saved}
          busy={busy}
          setBusy={setBusy}
          cancel={() => (draft ? edit(null) : close())}
          latest={item}
          refresh={() => detail.refetch()}
          reload={edit}
        />
      ) : detail.error ? (
        <p role="alert" className="p-6">
          {errorText(detail.error)}{" "}
          <button className={secondary} onClick={() => detail.refetch()}>
            Thử lại
          </button>
        </p>
      ) : !item ? (
        <p className="p-6">Đang tải…</p>
      ) : (
        <>
          <Details item={item} />
          <AssetPanel
            endpoint={path + "/" + item.id}
            label={item.name}
            archived={item.status === "ARCHIVED"}
            onChanged={() => void detail.refetch()}
          />
          <div className="flex flex-wrap justify-end gap-3 border-t border-stone-200 px-6 py-4">
            {item.status !== "ARCHIVED" && (
              <button className={secondary} onClick={() => edit(item)}>
                <Pencil size={16} />
                Chỉnh sửa
              </button>
            )}
            <Button asChild>
              <Link href={path + "/" + item.id + "/units"}>Quản lý phòng</Link>
            </Button>
          </div>
        </>
      )}
    </dialog>
  );
}
