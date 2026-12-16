import { useState } from "react";
import axios from "axios";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, LockKeyhole } from "lucide-react";
import { optionsView, type OptionsView, type OptionGroup } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { field, secondary } from "./labels";
import type { TabProps } from "./asset-panel";

const groups: Record<OptionGroup, string> = {
  BUILDING_AMENITY: "Tiện ích chung",
  RULE: "Quy định",
  SPACE: "Không gian",
  FURNITURE: "Nội thất",
};
type Item = OptionsView["items"][number];
type Edits = Record<string, Item["local"]>;
const effect = (o: Item, changes: Edits) =>
  Object.hasOwn(changes, o.id) ? changes[o.id] : o.local;
function applies(o: Item, local: Item["local"]) {
  return (
    o.state !== "HIDDEN" &&
    (local === "INCLUDE" ||
      (o.inherited && !(local === "EXCLUDE" && o.canExclude)))
  );
}
export function Choices({
  path,
  busy,
  setBusy,
  committed,
  archived,
}: TabProps) {
  const cache = useQueryClient();
  const key = ["choices", path];
  const fetchChoices = async () => optionsView.parse(await authenticated(path));
  const query = useQuery({
    queryKey: key,
    queryFn: fetchChoices,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  const [changes, edit] = useState<Edits>({});
  const [q, search] = useState(""),
    [only, selected] = useState(false);
  const [notice, tell] = useState(""),
    [error, report] = useState("");
  const [latest, compare] = useState<OptionsView | null>(null);
  const data = query.data;
  if (!data)
    return query.error ? (
      <p role="alert" className="p-6">
        {errorText(query.error)}{" "}
        <button className={secondary} onClick={() => query.refetch()}>
          Thử lại
        </button>
      </p>
    ) : (
      <p className="p-6">Đang tải danh mục…</p>
    );
  const count = Object.keys(changes).length;
  function toggle(o: Item) {
    const next = { ...changes };
    if (Object.hasOwn(next, o.id)) delete next[o.id];
    else next[o.id] = o.local ? null : o.inherited ? "EXCLUDE" : "INCLUDE";
    edit(next);
    tell("");
  }
  function reset(value: OptionsView) {
    cache.setQueryData(key, value);
    edit({});
    compare(null);
    report("");
  }
  async function save() {
    if (!data || busy || !count) return;
    setBusy(true);
    report("");
    try {
      const add = Object.entries(changes).flatMap(([id, effect]) =>
        effect ? [{ id, effect }] : [],
      );
      const remove = Object.keys(changes).filter((id) => !changes[id]);
      const response = await authenticated(path, {
        method: "PATCH",
        data: {
          updatedAt: data.updatedAt,
          propertyUpdatedAt: data.propertyUpdatedAt,
          add,
          remove,
        },
      });
      reset(optionsView.parse(response));
      committed();
      tell("Đã lưu danh mục.");
    } catch (e) {
      report(errorText(e));
      if (axios.isAxiosError(e) && e.response?.status === 409) {
        try {
          compare(await fetchChoices());
        } catch {
          report("Chưa tải được danh mục mới. Hãy thử lại.");
        }
      }
    } finally {
      setBusy(false);
    }
  }
  const queryText = q.trim().toLowerCase();
  const filtered = data.items.filter(
    (o) =>
      (!only || applies(o, effect(o, changes))) &&
      o.name.toLowerCase().includes(queryText),
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 px-5 pt-4">
        <input
          className={field + " flex-1 basis-52"}
          aria-label="Tìm danh mục"
          placeholder="Tìm theo tên"
          type="search"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <button
          aria-pressed={only}
          className={secondary + " mt-1.5 aria-pressed:bg-emerald-100"}
          onClick={() => selected(!only)}
        >
          Đang áp dụng (
          {data.items.filter((o) => applies(o, effect(o, changes))).length})
        </button>
      </div>
      {!filtered.length && (
        <p className="px-5 py-10 text-center text-stone-600">
          {data.items.length
            ? "Không có lựa chọn phù hợp."
            : "Chưa có danh mục. Quản trị viên có thể thêm lựa chọn ở trang quản trị."}
        </p>
      )}
      <fieldset
        disabled={archived || busy || !!latest}
        className="min-w-0 px-5 pb-5"
      >
        {(Object.keys(groups) as OptionGroup[]).map((group) => {
          const items = filtered.filter((o) => o.group === group);
          return items.length ? (
            <section key={group}>
              <h3 className="mt-5 mb-2 text-base font-bold">{groups[group]}</h3>
              <ul className="divide-y divide-stone-100">
                {items.map((o) => {
                  const local = effect(o, changes);
                  const active = applies(o, local);
                  const pending = Object.hasOwn(changes, o.id);
                  const locked =
                    !o.local &&
                    (o.state !== "ACTIVE" || (o.inherited && !o.canExclude));
                  const source = o.inherited
                    ? local === "INCLUDE"
                      ? "Khu và phòng"
                      : "Kế thừa từ khu"
                    : local
                      ? path.startsWith("/units/")
                        ? "Riêng phòng"
                        : "Toàn khu"
                      : "";
                  return (
                    <li key={o.id} className="flex items-center gap-3 py-3">
                      <div className="min-w-0 flex-1 wrap-anywhere">
                        <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                          {active && (
                            <Check size={16} className="text-emerald-700" />
                          )}
                          {o.name}
                          {o.state !== "ACTIVE" && (
                            <span className="rounded bg-amber-50 px-2 text-xs text-amber-900">
                              {o.state === "HIDDEN" ? "Đã ẩn" : "Đã tắt"}
                            </span>
                          )}
                        </div>
                        {o.description && (
                          <p className="mt-1 text-stone-600">{o.description}</p>
                        )}
                        <p className="mt-1 text-xs text-stone-600">
                          {source}
                          {local === "EXCLUDE" &&
                            (o.canExclude
                              ? " · Miễn áp dụng"
                              : " · Ngoại lệ không còn hiệu lực")}
                          {pending && " · Chưa lưu"}
                        </p>
                      </div>
                      {locked ? (
                        <LockKeyhole size={16} aria-label="Áp dụng theo khu" />
                      ) : (
                        <button
                          onClick={() => toggle(o)}
                          className={secondary + " shrink-0 px-3"}
                        >
                          {pending
                            ? "Hoàn tác"
                            : o.local === "EXCLUDE"
                              ? "Bỏ ngoại lệ"
                              : o.local
                                ? "Bỏ chọn"
                                : o.inherited
                                  ? "Miễn áp dụng"
                                  : "Chọn"}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null;
        })}
      </fieldset>
      {!archived && (
        <footer className="sticky bottom-0 border-t border-stone-200 bg-white p-4">
          {error && (
            <p role="alert" className="mb-2 text-rose-800">
              {error}
            </p>
          )}
          {latest && (
            <div className="mb-2 max-h-32 overflow-auto">
              <p className="font-bold">Bản mới đang áp dụng</p>
              <p>
                {latest.items
                  .filter((o) => o.effective)
                  .map((o) => o.name)
                  .join(", ") || "Chưa có mục nào"}
              </p>
              <button className={secondary} onClick={() => reset(latest)}>
                Bỏ bản nhập và dùng bản mới
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span role="status">{notice || count + " thay đổi"}</span>
            <Button disabled={!count || busy || !!latest} onClick={save}>
              Lưu danh mục
            </Button>
          </div>
        </footer>
      )}
    </>
  );
}
