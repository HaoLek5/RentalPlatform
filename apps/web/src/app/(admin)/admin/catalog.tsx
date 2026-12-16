import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUp,
  ArrowDown,
  Pencil,
  Plus,
  Layers,
  Building2,
  Sofa,
  ScrollText,
  DoorOpen,
} from "lucide-react";
import {
  adminOption,
  paged,
  optionGroups,
  type AdminOption,
  type OptionGroup,
  type OptionState,
} from "@rent/shared";
import { authenticated } from "@/lib/session";
import { Button } from "@/components/ui/button";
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

const groups = {
  SPACE: ["Không gian", DoorOpen],
  FURNITURE: ["Nội thất", Sofa],
  RULE: ["Quy định", ScrollText],
  BUILDING_AMENITY: ["Tiện ích chung", Building2],
} as const;
const labels = { ACTIVE: "Đang bật", INACTIVE: "Đã tắt", HIDDEN: "Đã ẩn" };
const path = "/admin/master-options";
// Reordering requires versions for the entire group, even across page boundaries.
async function load(group: OptionGroup) {
  const get = async (page: number) =>
    paged(adminOption).parse(
      await authenticated(path, { params: { page, group, limit: 100 } }),
    );
  const { items, total } = await get(1);
  for (let i = 2; i <= Math.ceil(total / 100); i++)
    items.push(...(await get(i)).items);
  return items;
}
export function Catalog() {
  const [group, setGroup] = useState<OptionGroup>("SPACE");
  return (
    <>
      <div className="grid grid-cols-2 gap-2 border-b border-stone-200 bg-stone-50 p-3 sm:grid-cols-4">
        {optionGroups.options.map((key) => {
          const [name, Icon] = groups[key];
          return (
            <button
              className={
                small +
                " py-3 aria-pressed:bg-emerald-900 aria-pressed:text-white"
              }
              key={key}
              aria-pressed={key === group}
              onClick={() => setGroup(key)}
            >
              <Icon size={17} />
              {name}
            </button>
          );
        })}
      </div>
      <Options key={group} group={group} />
    </>
  );
}
type Write = {
  method: "POST" | "PUT" | "PATCH";
  suffix?: string;
  data: object;
};
function Options({ group }: { group: OptionGroup }) {
  const cache = useQueryClient();
  const [q, search] = useState(""),
    [state, filter] = useState(""),
    [page, go] = useState(1);
  const [edit, open] = useState<AdminOption | "new" | null>(null);
  const current = edit === "new" ? null : edit;
  const query = useQuery({
    queryKey: ["options", group],
    queryFn: () => load(group),
  });
  const rows = query.data ?? [];
  const term = q.trim().toLowerCase();
  const shown = rows.filter(
    (o) =>
      (!state || state === o.state) &&
      (o.name + " " + o.code).toLowerCase().includes(term),
  );
  const write = useMutation({
    mutationFn: ({ method, suffix = "", data }: Write) =>
      authenticated(path + suffix, { method, data }),
    onSuccess: (_, variables) => {
      open(null);
      if (variables.method === "POST") {
        search("");
        filter("");
        go(Math.ceil((rows.length + 1) / size));
      }
    },
    onSettled: async () => {
      await cache.invalidateQueries({ queryKey: ["options", group] });
      await cache.invalidateQueries({ queryKey: ["logs"] });
    },
  });
  const busy = write.isPending;
  function move(index: number, delta: number) {
    const items = rows.map(({ id, updatedAt }) => ({ id, updatedAt }));
    const next = index + delta;
    [items[index], items[next]] = [items[next], items[index]];
    write.mutate(
      { method: "PUT", suffix: "/order", data: { group, items } },
      { onSuccess: () => go(Math.floor(next / size) + 1) },
    );
  }
  function toggle(o: AdminOption, state: OptionState) {
    write.mutate({
      method: "PATCH",
      suffix: "/" + o.id,
      data: { updatedAt: o.updatedAt, state },
    });
  }
  function save(f: FormData) {
    const values = {
      name: f.get("name"),
      description: f.get("description") || null,
      icon: f.get("icon") || null,
    };
    write.mutate(
      current
        ? {
            method: "PATCH",
            suffix: "/" + current.id,
            data: { ...values, updatedAt: current.updatedAt },
          }
        : { method: "POST", data: { ...values, group, code: f.get("code") } },
    );
  }
  function select(o: typeof edit) {
    write.reset();
    open(o);
  }
  const activePage = Math.min(
    page,
    Math.max(1, Math.ceil(shown.length / size)),
  );
  const start = (activePage - 1) * size;
  return (
    <>
      <div className={line}>
        <div>
          <h2 className="text-lg font-bold">{groups[group][0]}</h2>
          <p className="mt-1 text-stone-600">
            Mục đã tắt vẫn hiện ở dữ liệu cũ. Mục đã ẩn sẽ không hiển thị công
            khai.
          </p>
        </div>
        <Button disabled={busy} onClick={() => select("new")}>
          <Plus size={17} />
          Thêm mục
        </Button>
      </div>
      <Filters
        hint="Tìm tên hoặc mã"
        q={q}
        onQuery={(s) => {
          search(s);
          go(1);
        }}
        labels={labels}
        state={state}
        onFilter={(s) => {
          filter(s);
          go(1);
        }}
      />
      <Feedback
        error={query.error || (!edit && write.error)}
        loading={query.isPending}
      />
      {(term || state) && (
        <p className="px-6 pt-4 text-stone-600">Xóa bộ lọc để sắp xếp lại.</p>
      )}
      {query.data && !shown.length && (
        <div className="grid place-items-center gap-3 px-5 py-12 text-center text-stone-600">
          <Layers size={32} />
          {rows.length
            ? "Thử từ khóa hoặc trạng thái khác."
            : "Nhóm này chưa có lựa chọn. Dùng “Thêm mục” để bắt đầu."}
        </div>
      )}
      <ul className="divide-y divide-stone-100">
        {shown.slice(start, start + size).map((o, i) => (
          <li key={o.id} className={line}>
            <div className="min-w-0 flex-1 basis-56 wrap-anywhere">
              <div className="flex flex-wrap items-center gap-2">
                <strong>{o.name}</strong>
                <Badge state={o.state} label={labels[o.state]} />
              </div>
              <div className="mt-1 font-mono text-xs text-stone-500">
                {o.code}
              </div>
              {o.description && (
                <p className="mt-1 text-stone-600">{o.description}</p>
              )}
            </div>
            <fieldset disabled={busy} className="flex flex-wrap items-center">
              {!term && !state && (
                <>
                  <button
                    className={small}
                    aria-label={"Đưa lên " + o.name}
                    disabled={start + i === 0}
                    onClick={() => move(start + i, -1)}
                  >
                    <ArrowUp size={16} />
                  </button>
                  <button
                    className={small}
                    aria-label={"Đưa xuống " + o.name}
                    disabled={start + i === rows.length - 1}
                    onClick={() => move(start + i, 1)}
                  >
                    <ArrowDown size={16} />
                  </button>
                </>
              )}
              <button className={small} onClick={() => select(o)}>
                <Pencil size={15} />
                Sửa
              </button>
              {o.state !== "HIDDEN" && (
                <button
                  className={small}
                  onClick={() =>
                    toggle(o, o.state === "ACTIVE" ? "INACTIVE" : "ACTIVE")
                  }
                >
                  {o.state === "ACTIVE" ? "Tắt" : "Bật"}
                </button>
              )}
              <button
                className={small}
                onClick={() =>
                  toggle(o, o.state === "HIDDEN" ? "INACTIVE" : "HIDDEN")
                }
              >
                {o.state === "HIDDEN" ? "Gỡ ẩn" : "Ẩn"}
              </button>
            </fieldset>
          </li>
        ))}
      </ul>
      {query.data && <Pages page={activePage} total={shown.length} go={go} />}
      {edit && (
        <Editor
          title={(current ? "Sửa mục" : "Thêm mục") + " · " + groups[group][0]}
          busy={busy}
          save={save}
          close={() => select(null)}
          error={write.error}
          submit="Lưu mục"
        >
          <label>
            Mã mục
            <input
              className={field}
              required
              name="code"
              maxLength={60}
              pattern="[A-Za-z][A-Za-z0-9_]*"
              title="Bắt đầu bằng chữ cái, chỉ dùng chữ không dấu, số và gạch dưới"
              placeholder="VD. BAN_CONG"
              readOnly={!!current}
              defaultValue={current?.code}
            />
            <span className="text-xs text-stone-500">
              Mã và nhóm được giữ cố định sau khi tạo.
            </span>
          </label>
          <label>
            Tên hiển thị
            <input
              name="name"
              className={field}
              defaultValue={current?.name}
              required
              pattern=".*\S.*"
              maxLength={100}
            />
          </label>
          <label>
            Tên biểu tượng
            <input
              name="icon"
              className={field}
              defaultValue={current?.icon ?? ""}
              placeholder="VD. door-open"
              pattern="[A-Za-z][A-Za-z0-9\-]*"
              maxLength={60}
            />
          </label>
          <label>
            Mô tả
            <textarea
              className={field}
              name="description"
              defaultValue={current?.description ?? ""}
              maxLength={500}
            />
          </label>
        </Editor>
      )}
    </>
  );
}
