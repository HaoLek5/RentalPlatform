import { useEffect, useRef, type ReactNode, type FormEvent } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errorText } from "@/lib/session";

export const field =
  "block w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 font-normal";
export const small =
  "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 font-semibold text-emerald-900 hover:bg-emerald-50 disabled:cursor-default disabled:opacity-35";
export const line =
  "flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6";
export const size = 10;

export function Filters({
  hint,
  q,
  onQuery,
  labels,
  state,
  onFilter,
}: {
  hint: string;
  q: string;
  onQuery: (s: string) => void;
  labels: Record<string, string>;
  state: string;
  onFilter: (s: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-stone-200 p-4 sm:flex-row sm:px-6">
      <label className="relative grow">
        <Search className="absolute left-3 top-3 text-stone-500" size={18} />
        <input
          aria-label={hint}
          type="search"
          className={field + " pl-10"}
          placeholder={hint}
          maxLength={100}
          value={q}
          onChange={(e) => onQuery(e.target.value)}
        />
      </label>
      <select
        aria-label="Lọc trạng thái"
        className={field + " sm:w-48"}
        value={state}
        onChange={(e) => onFilter(e.target.value)}
      >
        <option value="">Tất cả trạng thái</option>
        {Object.entries(labels).map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}
export function Pages({
  page,
  total,
  go,
}: {
  page: number;
  total: number;
  go: (n: number) => void;
}) {
  const last = Math.max(1, Math.ceil(total / size));
  return (
    <div className={line + " border-t border-stone-200 text-stone-600"}>
      <span>{total ? total + " kết quả" : "Không có kết quả"}</span>
      {(last > 1 || page > 1) && (
        <div className="flex items-center gap-1">
          <button
            className={small}
            aria-label="Trang trước"
            onClick={() => go(page - 1)}
            disabled={page <= 1}
          >
            <ChevronLeft size={16} />
          </button>
          {page} / {last}
          <button
            className={small}
            aria-label="Trang sau"
            onClick={() => go(page + 1)}
            disabled={page >= last}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
export function Feedback({
  error,
  loading,
}: {
  error: unknown;
  loading?: boolean;
}) {
  if (error)
    return (
      <p className="bg-rose-50 px-6 py-3 text-rose-900" role="alert">
        {errorText(error)}
      </p>
    );
  return loading ? (
    <p role="status" className="p-6">
      Đang tải…
    </p>
  ) : null;
}
export function Editor({
  children,
  title,
  save,
  close,
  busy,
  error,
  submit,
}: {
  children: ReactNode;
  title: string;
  save: (values: FormData) => void;
  close: () => void;
  busy: boolean;
  error: unknown;
  submit: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  function handle(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!busy) save(new FormData(e.currentTarget));
  }
  return (
    <dialog
      ref={ref}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl p-6 text-inherit shadow-xl backdrop:bg-emerald-950/40"
      aria-labelledby="editor-heading"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form onSubmit={handle} className="grid gap-4">
        <h2 id="editor-heading" className="text-xl font-bold">
          {title}
        </h2>
        {children}
        <Feedback error={error} />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className={small}
            onClick={close}
            disabled={busy}
          >
            Hủy
          </button>
          <Button disabled={busy}>{busy ? "Đang lưu…" : submit}</Button>
        </div>
      </form>
    </dialog>
  );
}
export function Badge({ state, label }: { state: string; label: string }) {
  const color =
    state === "ACTIVE"
      ? "bg-emerald-50 text-emerald-800"
      : state === "SUSPENDED" || state === "HIDDEN"
        ? "bg-amber-50 text-amber-900"
        : "bg-stone-100 text-stone-600";
  return (
    <span
      className={
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold " +
        color
      }
    >
      <span className="size-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}
