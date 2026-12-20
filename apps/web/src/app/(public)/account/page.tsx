"use client";
import { ReviewNotices } from "./review-notices";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { NoticeBell } from "@/components/notice-bell";
import {
  House,
  LogOut,
  MonitorSmartphone,
  Check,
  Building2,
  KeyRound,
  Pencil,
  ShieldCheck,
  Smartphone,
  Monitor,
  RefreshCw,
} from "lucide-react";
import {
  devices,
  myProfile,
  profileUpdate,
  type MyProfile,
  type UserMode,
} from "@rent/shared";
import {
  api,
  exclusive,
  authenticated,
  errorText,
  forget,
  announce,
} from "@/lib/session";
import { Button } from "@/components/ui/button";
import Neighborhood from "@/components/neighborhood";

const path = "/users/me";
const date = (value: string) =>
  new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(value));
const field =
  "mt-2 block w-full rounded-lg border border-stone-300 px-3 py-2.5 text-base font-normal";
const soft =
  "cursor-pointer rounded-lg px-3 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50";

function ProfileEditor({
  user,
  close,
  saved,
}: {
  user: MyProfile;
  close: () => void;
  saved: (user: MyProfile) => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    const parsed = profileUpdate.safeParse({
      fullName: values.get("fullName"),
      phone: String(values.get("phone") ?? "").trim() || null,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setBusy(true);
    try {
      saved(
        myProfile.parse(
          await authenticated(path, { method: "PATCH", data: parsed.data }),
        ),
      );
      close();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="mt-5 space-y-4 text-sm font-semibold" onSubmit={save}>
      <label className="block">
        Họ và tên
        <input
          className={field}
          defaultValue={user.fullName}
          required
          maxLength={100}
          name="fullName"
          autoComplete="name"
        />
      </label>
      <label className="block">
        Số điện thoại
        <input
          className={field}
          defaultValue={user.phone ?? ""}
          name="phone"
          type="tel"
          autoComplete="tel"
          placeholder="Chưa cập nhật"
        />
      </label>
      {error && (
        <p role="alert" className="text-rose-800">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button className={soft} disabled={busy} type="button" onClick={close}>
          Hủy
        </button>
        <Button disabled={busy}>Lưu thay đổi</Button>
      </div>
    </form>
  );
}

export default function Profile() {
  const [editing, edit] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const router = useRouter();
  const cache = useQueryClient();
  const profile = useQuery({
    queryKey: ["me"],
    queryFn: async () => myProfile.parse(await authenticated(path)),
    retry: false,
    refetchInterval: 60000,
    enabled: !leaving,
  });
  const sessions = useQuery({
    queryKey: ["me", "sessions"],
    queryFn: async () => devices.parse(await authenticated(path + "/sessions")),
    retry: false,
    refetchInterval: 60000,
    enabled: !!profile.data && !leaving,
  });
  const user = profile.data;
  const mode = user?.preferredMode ?? "TENANT";
  function saved(next: MyProfile) {
    cache.setQueryData(["me"], next);
    announce("profile");
    setError("");
    setNotice("Đã lưu thay đổi.");
  }
  async function action(run: () => Promise<void>) {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await run();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }
  function changeMode(next: UserMode) {
    if (next !== mode)
      void action(async () =>
        saved(
          myProfile.parse(
            await authenticated(path + "/mode", {
              method: "PATCH",
              data: { mode: next },
            }),
          ),
        ),
      );
  }
  function signOut(all = false) {
    void action(async () => {
      if (all)
        await authenticated("/auth/logout-all", { method: "POST", data: {} });
      else await exclusive(() => api.post("/auth/logout", {}));
      setLeaving(true);
      forget();
      cache.clear();
      announce("logout");
      router.replace("/login");
    });
  }
  function revoke(id: string) {
    void action(async () => {
      await authenticated(path + "/sessions/" + id, { method: "DELETE" });
      await sessions.refetch();
      setNotice("Đã đăng xuất thiết bị.");
    });
  }
  if (!user || leaving)
    return (
      <main className="grid min-h-dvh place-content-center gap-4 p-6 text-center">
        {profile.isError && !leaving ? (
          <>
            <p>Không thể tải hồ sơ.</p>
            <Button onClick={() => profile.refetch()}>Thử lại</Button>
          </>
        ) : (
          <p role="status">
            {leaving ? "Đang đăng xuất…" : "Đang kiểm tra phiên…"}
          </p>
        )}
      </main>
    );
  return (
    <div className="min-h-dvh bg-[#f6f7f2]">
      <header className="border-b border-emerald-900/10 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
          <div className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight">
            <span className="rounded-xl bg-[#124e40] p-2 text-white">
              <House size={22} />
            </span>
            Nhà thuê
          </div>
          <NoticeBell />
          <button
            disabled={busy}
            onClick={() => signOut()}
            className={soft + " inline-flex items-center gap-2"}
          >
            <LogOut size={17} /> Đăng xuất
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 pt-8 pb-14 sm:px-8">
        <div className="relative flex min-h-40 items-center overflow-hidden rounded-3xl bg-[#dcede3] px-7 py-8 sm:px-10">
          <div className="z-10 min-w-0 sm:max-w-[65%]">
            <p className="mb-2 text-sm font-medium text-emerald-800">
              Tài khoản của tôi
            </p>
            <h1 className="text-3xl font-bold tracking-tight break-words sm:text-4xl">
              Chào {user.fullName}
            </h1>
          </div>
          <div className="absolute right-0 bottom-0 hidden w-[31%] max-w-[222px] sm:block">
            <Neighborhood />
          </div>
        </div>
        <div aria-live="polite">
          {error || notice ? (
            <p
              className={
                "mt-4 text-sm " + (error ? "text-rose-800" : "text-emerald-800")
              }
            >
              {error || notice}
            </p>
          ) : null}
        </div>
        <div className="mt-6 grid items-start gap-6 md:grid-cols-[1fr_1.15fr]">
          <div className="grid gap-6">
            {user.role === "ADMIN" && (
              <Button asChild>
                <Link href="/admin">
                  <ShieldCheck size={18} />
                  Mở trang quản trị
                </Link>
              </Button>
            )}
            {user.role === "USER" && <ReviewNotices key={user.id} />}
            {user.role === "USER" && (
              <section className="rounded-2xl border border-stone-200 bg-white p-6">
                <h2 className="text-lg font-bold">Chế độ sử dụng</h2>
                <div className="mt-4 flex rounded-xl bg-stone-100 p-1 text-sm font-semibold">
                  {(["TENANT", "LANDLORD"] as const).map((key) => (
                    <button
                      key={key}
                      aria-pressed={mode === key}
                      disabled={busy}
                      onClick={() => changeMode(key)}
                      className={
                        "flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg " +
                        (mode === key
                          ? "bg-[#124e40] text-white"
                          : "text-stone-600")
                      }
                    >
                      {key === "TENANT" ? (
                        <KeyRound size={16} />
                      ) : (
                        <Building2 size={16} />
                      )}
                      {key === "TENANT" ? "Người thuê" : "Chủ trọ"}
                    </button>
                  ))}
                </div>
                <Button className="mt-3 w-full" asChild>
                  <Link href="/my-viewings">Lịch xem của tôi</Link>
                </Button>
                {mode === "TENANT" && (
                  <Button className="mt-3 w-full" asChild>
                    <Link href="/tenancy">Hợp đồng của tôi</Link>
                  </Button>
                )}
                {mode === "LANDLORD" && (
                  <>
                    <Button className="mt-4 w-full" asChild>
                      <Link href="/dashboard">Tổng quan vận hành</Link>
                    </Button>
                    <Button className="mt-2 w-full" asChild>
                      <Link href="/properties">
                        <Building2 size={17} />
                        Quản lý khu trọ
                      </Link>
                    </Button>
                    <Button className="mt-2 w-full" asChild>
                      <Link href="/residents">Quản lý cư dân</Link>
                    </Button>
                    <Button className="mt-2 w-full" asChild>
                      <Link href="/contracts">Quản lý hợp đồng</Link>
                    </Button>
                  </>
                )}
              </section>
            )}
            <section className="rounded-2xl border border-stone-200 bg-white p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold">Thông tin cá nhân</h2>
                {!editing && (
                  <button
                    className={soft + " flex items-center gap-1"}
                    disabled={busy}
                    onClick={() => edit(true)}
                  >
                    <Pencil size={15} /> Sửa
                  </button>
                )}
              </div>
              {editing ? (
                <ProfileEditor
                  user={user}
                  close={() => edit(false)}
                  saved={saved}
                />
              ) : (
                <dl className="mt-5 space-y-5 break-words">
                  <div>
                    <dt className="text-sm text-stone-500">Họ và tên</dt>
                    <dd className="mt-1 font-medium">{user.fullName}</dd>
                  </div>
                  <div>
                    <dt className="flex flex-wrap items-center gap-2 text-sm text-stone-500">
                      Email{" "}
                      {user.emailVerifiedAt && (
                        <span className="flex items-center gap-1 text-xs text-emerald-700">
                          <Check size={14} />
                          Đã xác minh
                        </span>
                      )}
                    </dt>
                    <dd className="mt-1 break-all">{user.email}</dd>
                  </div>
                  <div>
                    <dt className="text-sm text-stone-500">Số điện thoại</dt>
                    <dd className="mt-1">
                      {user.phone ?? "Chưa cập nhật"}
                      {user.phone && !user.phoneVerifiedAt && (
                        <span className="ml-2 text-xs text-stone-500">
                          Chưa xác minh
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              )}
            </section>
          </div>
          <section className="rounded-2xl border border-stone-200 bg-white p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <MonitorSmartphone size={20} /> Thiết bị đăng nhập
              </h2>
              <button
                className={soft}
                aria-label="Tải lại thiết bị"
                onClick={() => sessions.refetch()}
                disabled={sessions.isFetching}
              >
                <RefreshCw
                  size={16}
                  className={sessions.isFetching ? "animate-spin" : ""}
                />
              </button>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">
              Đăng xuất khỏi những phiên bạn không nhận ra.
            </p>
            {sessions.isError && (
              <p role="alert" className="mt-3 text-sm text-rose-800">
                Chưa tải được thiết bị. Vui lòng thử lại.
              </p>
            )}
            {sessions.isPending && (
              <p className="mt-3 text-sm">Đang tải thiết bị…</p>
            )}
            <ul className="mt-2 divide-y divide-stone-100">
              {sessions.data?.map((s) => (
                <li
                  key={s.id}
                  className="flex flex-wrap items-center gap-3 py-5"
                >
                  <span className="rounded-full bg-[#eaf4ec] p-3">
                    {/Android|iOS/.test(s.deviceName) ? (
                      <Smartphone size={19} />
                    ) : (
                      <Monitor size={19} />
                    )}
                  </span>
                  <div className="min-w-0 flex-1 basis-40">
                    <strong className="text-sm">{s.deviceName}</strong>
                    {s.current && (
                      <span className="ml-2 inline-block rounded-full bg-[#eaf4ec] px-2 py-1 text-xs text-emerald-900">
                        Hiện tại
                      </span>
                    )}
                    <p className="mt-1 text-xs text-stone-600">
                      Đăng nhập lúc {date(s.createdAt)}
                    </p>
                  </div>
                  {!s.current &&
                    (confirm === s.id ? (
                      <div className="flex gap-3">
                        <button
                          className={soft}
                          onClick={() => setConfirm(null)}
                        >
                          Hủy
                        </button>
                        <button
                          className="cursor-pointer text-sm font-bold text-rose-800"
                          disabled={busy}
                          onClick={() => revoke(s.id)}
                        >
                          Xác nhận
                        </button>
                      </div>
                    ) : (
                      <button
                        className={soft}
                        disabled={busy}
                        onClick={() => setConfirm(s.id)}
                      >
                        Thu hồi
                      </button>
                    ))}
                </li>
              ))}
            </ul>
            <div className="border-t border-stone-200 pt-5">
              {confirm === "all" ? (
                <div className="space-y-3">
                  <p className="text-sm">
                    Bạn sẽ phải đăng nhập lại trên mọi thiết bị, kể cả thiết bị
                    này.
                  </p>
                  <button className={soft} onClick={() => setConfirm(null)}>
                    Hủy
                  </button>
                  <Button
                    className="bg-rose-800 hover:bg-rose-900"
                    disabled={busy}
                    onClick={() => signOut(true)}
                  >
                    Xác nhận đăng xuất
                  </Button>
                </div>
              ) : (
                <button
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-stone-300 px-3 py-3 text-sm font-semibold hover:bg-stone-50"
                  disabled={busy}
                  onClick={() => setConfirm("all")}
                >
                  <ShieldCheck size={18} />
                  Đăng xuất tất cả thiết bị
                </button>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
