import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { X } from "lucide-react";
import {
  residentView,
  residentCard,
  residentInput,
  type ResidentView,
  type ResidentCard,
} from "@rent/shared";
import { field, secondary } from "../properties/labels";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";

function Details({ row: o }: { row: ResidentView }) {
  const fields = [
    ["Điện thoại", o.phone],
    ["Email", o.email],
    ["Ngày sinh", o.dateOfBirth?.split("-").reverse().join("/")],
    ["Liên hệ khẩn cấp", o.emergencyContact],
    ["Ghi chú", o.note],
  ];
  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-xl font-bold wrap-anywhere">{o.fullName}</h3>
        <p className="text-stone-600">
          {o.archivedAt ? "Đã lưu trữ · " : ""}
          {o.linked ? "Đã liên kết tài khoản" : "Chưa liên kết tài khoản"}
        </p>
      </div>
      <dl className="grid gap-4 sm:grid-cols-2">
        {fields.map(([k, v]) => (
          <div key={k} className={k === "Ghi chú" ? "sm:col-span-2" : ""}>
            <dt className="text-stone-600">{k}</dt>
            <dd className="font-semibold whitespace-pre-line wrap-anywhere">
              {v || "Chưa nhập"}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
type Props = {
  id: string;
  open: (id: string) => void;
  saved: (msg: string, archived: boolean) => void;
};
export function Profile({ id, open, saved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const fresh = id === "new";
  const [editing, edit] = useState(fresh),
    [busy, setBusy] = useState(false),
    [confirm, ask] = useState(false);
  const [duplicates, warn] = useState<ResidentCard[]>([]),
    [error, report] = useState(""),
    [latest, compare] = useState<ResidentView | null>(null);
  const url = "/residents/" + id;
  const read = async () => residentView.parse(await authenticated(url));
  const query = useQuery({
    queryKey: ["resident", id],
    queryFn: read,
    enabled: !fresh,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const o = query.data;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  async function handle(e: unknown) {
    report(errorText(e));
    if (
      axios.isAxiosError(e) &&
      e.response?.data?.error?.reason === "STALE_VERSION"
    ) {
      try {
        compare(await read());
      } catch {
        report("Không tải được hồ sơ mới. Hãy mở lại hồ sơ.");
      }
    }
  }
  async function archive() {
    if (!o || busy) return;
    setBusy(true);
    try {
      await authenticated(url + "/archive", {
        method: "PATCH",
        data: { updatedAt: o.updatedAt, archived: !o.archivedAt },
      });
      saved(
        o.archivedAt ? "Đã khôi phục hồ sơ." : "Đã lưu trữ hồ sơ.",
        !o.archivedAt,
      );
    } catch (e) {
      await handle(e);
      ask(false);
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || latest) return;
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim() || null;
    const parsed = residentInput.safeParse({
      fullName: text("fullName") ?? "",
      email: text("email"),
      phone: text("phone"),
      dateOfBirth: text("dateOfBirth"),
      emergencyContact: text("emergencyContact"),
      note: text("note"),
      acknowledged: duplicates.map((d) => d.id),
    });
    if (!parsed.success) {
      report(parsed.error.issues[0].message);
      return;
    }
    const values = parsed.data;
    report("");
    setBusy(true);
    try {
      await authenticated(fresh ? "/residents" : url, {
        method: fresh ? "POST" : "PATCH",
        data: fresh ? values : { ...values, updatedAt: o?.updatedAt },
      });
      saved(fresh ? "Đã thêm cư dân." : "Đã cập nhật hồ sơ.", false);
    } catch (err) {
      if (
        axios.isAxiosError(err) &&
        err.response?.data?.error?.reason === "DUPLICATE_RESIDENT"
      ) {
        try {
          const rows = residentCard
            .array()
            .parse(
              await authenticated("/residents/duplicates", {
                method: "POST",
                data: {
                  phone: values.phone,
                  email: values.email,
                  excludeId: o?.id,
                },
              }),
            );
          warn(rows);
          if (!rows.length) report("Hồ sơ vừa thay đổi. Hãy lưu lại.");
        } catch (e) {
          await handle(e);
        }
      } else await handle(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="resident-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) open("");
      }}
      className="m-auto max-h-[94dvh] w-[calc(100%-1.25rem)] max-w-xl scroll-py-24 rounded-2xl bg-white text-sm text-inherit shadow-xl backdrop:bg-emerald-950/45"
    >
      <header className="sticky top-0 flex items-center justify-between gap-2 border-b border-stone-200 bg-white p-5">
        <h2 id="resident-title" className="text-xl font-bold">
          {fresh ? "Thêm cư dân" : editing ? "Chỉnh sửa hồ sơ" : "Hồ sơ cư dân"}
        </h2>
        <button
          aria-label="Đóng"
          className="cursor-pointer p-1"
          disabled={busy}
          onClick={() => open("")}
        >
          <X size={19} />
        </button>
      </header>
      {query.error ? (
        <p className="p-5" role="alert">
          {errorText(query.error)}
        </p>
      ) : editing ? (
        <form
          onSubmit={submit}
          onChange={() => {
            warn([]);
            report("");
          }}
        >
          <fieldset
            disabled={busy || !!latest}
            className="grid min-w-0 gap-4 p-5 font-semibold sm:grid-cols-2"
          >
            <label className="sm:col-span-2">
              Họ và tên *
              <input
                className={field}
                name="fullName"
                required
                maxLength={100}
                defaultValue={o?.fullName}
              />
            </label>
            <label>
              Điện thoại
              <input
                className={field}
                name="phone"
                type="tel"
                defaultValue={o?.phone ?? ""}
              />
            </label>
            <label>
              Email
              <input
                className={field}
                name="email"
                type="email"
                maxLength={254}
                defaultValue={o?.email ?? ""}
              />
            </label>
            <label>
              Ngày sinh
              <input
                className={field}
                name="dateOfBirth"
                type="date"
                defaultValue={o?.dateOfBirth ?? ""}
              />
            </label>
            <label>
              Liên hệ khẩn cấp
              <input
                className={field}
                name="emergencyContact"
                maxLength={200}
                defaultValue={o?.emergencyContact ?? ""}
              />
            </label>
            <label className="sm:col-span-2">
              Ghi chú
              <textarea
                className={field}
                name="note"
                maxLength={1500}
                rows={2}
                defaultValue={o?.note ?? ""}
              />
            </label>
            <p className="font-normal text-stone-600 sm:col-span-2">
              Thông tin liên hệ không tự liên kết với tài khoản. Không nhập số
              CCCD.
            </p>
          </fieldset>
          <footer className="sticky bottom-0 border-t border-stone-200 bg-white p-5">
            {duplicates.length > 0 && (
              <div
                role="alert"
                className="mb-3 max-h-[30dvh] overflow-auto rounded-xl bg-amber-50 p-3 text-amber-950"
              >
                <strong>Trùng email hoặc số điện thoại</strong>
                <p>
                  Mở hồ sơ cũ sẽ bỏ bản đang nhập. Chỉ lưu riêng nếu đây là hai
                  người khác nhau.
                </p>
                {duplicates.map((r) => (
                  <button
                    key={r.id}
                    disabled={busy}
                    type="button"
                    className="mt-2 block w-full cursor-pointer rounded-lg bg-white p-2 text-left wrap-anywhere hover:underline"
                    onClick={() => open(r.id)}
                  >
                    Mở hồ sơ {r.fullName}
                    {r.archivedAt ? " · Đã lưu trữ" : ""}
                    <span className="block text-xs">
                      {[r.phone, r.email].filter(Boolean).join(" · ")}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {error && (
              <p role="alert" className="mb-3 text-rose-800">
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                className={secondary}
                disabled={busy}
                type="button"
                onClick={() => {
                  if (fresh) open("");
                  else {
                    edit(false);
                    warn([]);
                    report("");
                  }
                }}
              >
                Hủy
              </button>
              <Button disabled={busy || !!latest}>
                {duplicates.length
                  ? fresh
                    ? "Vẫn tạo riêng"
                    : "Vẫn lưu riêng"
                  : fresh
                    ? "Tạo hồ sơ"
                    : "Lưu thay đổi"}
              </Button>
            </div>
          </footer>
        </form>
      ) : o ? (
        <div className="space-y-5 p-5">
          <Details row={o} />
          {error && (
            <p role="alert" className="text-rose-800">
              {error}
            </p>
          )}
          {confirm ? (
            <div className="rounded-xl bg-amber-50 p-4">
              <p>
                {o.archivedAt
                  ? "Đưa hồ sơ trở lại danh sách cư dân?"
                  : "Lưu trữ hồ sơ này? Lịch sử cư trú vẫn được giữ."}
              </p>
              <div className="mt-3 flex justify-end gap-2">
                <button
                  className={secondary}
                  onClick={() => ask(false)}
                  disabled={busy}
                >
                  Hủy
                </button>
                <Button disabled={busy} onClick={archive}>
                  Xác nhận
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end gap-2">
              <button
                disabled={!!latest}
                className={secondary}
                onClick={() => {
                  ask(true);
                  report("");
                }}
              >
                {o.archivedAt ? "Khôi phục" : "Lưu trữ"}
              </button>
              {!o.archivedAt && (
                <Button
                  disabled={!!latest}
                  onClick={() => {
                    edit(true);
                    report("");
                  }}
                >
                  Chỉnh sửa
                </Button>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="p-6">Đang tải…</p>
      )}
      {latest && (
        <div className="bg-amber-50 p-5">
          <strong>Bản mới trên hệ thống</strong>
          <Details row={latest} />
          <button
            className={secondary + " mt-3"}
            onClick={async () => {
              await query.refetch();
              edit(false);
              report("");
              compare(null);
            }}
          >
            Bỏ bản nhập và tải lại
          </button>
        </div>
      )}
    </dialog>
  );
}
