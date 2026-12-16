import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Images, ListChecks, X } from "lucide-react";
import { secondary } from "./labels";
import { Choices } from "./choices";
import { PhotoGallery } from "./photo-gallery";

type Props = {
  endpoint: string;
  label: string;
  archived: boolean;
  onChanged: () => void | Promise<void>;
};
export type TabProps = {
  path: string;
  archived: boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  committed: () => void;
};
export function AssetPanel(props: Props) {
  const [tab, open] = useState<"options" | "media" | null>(null);
  return (
    <div className="flex flex-wrap gap-2 px-5 pb-5 sm:px-6">
      <button className={secondary} onClick={() => open("options")}>
        <ListChecks size={17} />
        Tiện ích và quy định
      </button>
      <button className={secondary} onClick={() => open("media")}>
        <Images size={17} />
        Ảnh riêng tư
      </button>
      {tab &&
        createPortal(
          <Panel {...props} tab={tab} close={() => open(null)} />,
          document.body,
        )}
    </div>
  );
}
function Panel({
  endpoint,
  label,
  archived,
  onChanged,
  tab,
  close,
}: Props & { tab: "options" | "media"; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const cache = useQueryClient();
  const changed = useRef(false);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  async function finish() {
    if (busy) return;
    if (changed.current) {
      setBusy(true);
      await Promise.all(
        ["properties", "property", "units"].map((key) =>
          cache.invalidateQueries({ queryKey: [key] }),
        ),
      );
      await onChanged();
    }
    close();
  }
  const Tab = tab === "options" ? Choices : PhotoGallery;
  return (
    <dialog
      ref={ref}
      aria-labelledby="assets-title"
      className="m-auto max-h-[94dvh] w-[calc(100%-1.25rem)] max-w-3xl scroll-py-24 rounded-2xl bg-white text-sm text-inherit shadow-xl backdrop:bg-emerald-950/45"
      onCancel={(e) => {
        e.preventDefault();
        void finish();
      }}
    >
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-stone-200 bg-white px-5 py-4">
        <div className="min-w-0">
          <p className="truncate text-sm text-stone-600">{label}</p>
          <h2 className="text-xl font-bold" id="assets-title">
            {tab === "options" ? "Tiện ích và quy định" : "Ảnh riêng tư"}
          </h2>
        </div>
        <button
          aria-label="Đóng bảng"
          className="cursor-pointer rounded-lg p-2 hover:bg-stone-100"
          disabled={busy}
          onClick={finish}
        >
          <X size={20} />
        </button>
      </header>
      {archived && (
        <p className="bg-amber-50 p-4 text-amber-900">
          Tài sản đã lưu trữ. Khôi phục để chỉnh sửa.
        </p>
      )}
      <Tab
        path={endpoint + "/" + tab}
        archived={archived}
        busy={busy}
        setBusy={setBusy}
        committed={() => {
          changed.current = true;
        }}
      />
    </dialog>
  );
}
