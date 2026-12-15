"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  House,
  LoaderCircle,
  Mail,
} from "lucide-react";
import axios from "axios";
import {
  authInput,
  loginResult,
  type ApiError,
  type LoginResult,
} from "@rent/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import Neighborhood from "./neighborhood";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api",
  withCredentials: true,
  timeout: 12000,
  headers: { "X-Rental-Client": "web" },
});
const copy = {
  login: ["Đăng nhập", "Dùng email đã xác minh để đăng nhập.", "Đăng nhập"],
  register: [
    "Tạo tài khoản",
    "Một tài khoản cho cả người thuê và chủ nhà.",
    "Tạo tài khoản",
  ],
  "verify-email": [
    "Xác minh email",
    "Xác nhận địa chỉ này để bắt đầu sử dụng Nhà thuê.",
    "Xác nhận email",
  ],
  "forgot-password": [
    "Quên mật khẩu?",
    "Nhập email của bạn để nhận liên kết đặt lại mật khẩu.",
    "Gửi liên kết",
  ],
  "reset-password": [
    "Đặt mật khẩu mới",
    "Sau khi đổi mật khẩu, bạn sẽ đăng xuất khỏi mọi thiết bị.",
    "Lưu mật khẩu",
  ],
  "resend-verification": [
    "Gửi lại thư xác minh",
    "Liên kết mới sẽ thay thế liên kết cũ.",
    "Gửi lại thư",
  ],
};
type Action = keyof typeof copy;
const fieldClass =
  "mt-2 block h-12 w-full rounded-xl border border-stone-300 bg-white px-4 text-base font-normal text-stone-900 placeholder:text-stone-400 focus:border-emerald-800 focus:ring-2 focus:ring-emerald-800/15 focus:outline-none";
const linkClass =
  "font-semibold text-emerald-800 underline-offset-4 hover:underline";
export default function Account({ action }: { action: Action }) {
  const [title, hint, button] = copy[action];
  const [shown, show] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resend, setResend] = useState(false);
  const [notice, setNotice] = useState("");
  const [session, setSession] = useState<LoginResult | null>(null);
  const [token, setToken] = useState("");
  const cache = useQueryClient();
  const login = action === "login",
    register = action === "register",
    reset = action === "reset-password",
    verify = action === "verify-email";
  useEffect(() => {
    if (reset || verify) {
      const hash = new URLSearchParams(window.location.hash.slice(1));
      if (hash.has("token")) {
        setToken(hash.get("token") ?? "");
        history.replaceState(history.state, "", location.pathname);
      }
    }
  }, [reset, verify]);
  const mailSent =
    register ||
    action === "resend-verification" ||
    action === "forgot-password";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setResend(false);
    const input = Object.fromEntries(new FormData(event.currentTarget));
    const parsed = register
      ? authInput.register.safeParse(input)
      : login
        ? authInput.login.safeParse(input)
        : reset
          ? authInput.reset.safeParse({ ...input, token })
          : verify
            ? authInput.verify.safeParse({ token })
            : authInput.email.safeParse(input);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setBusy(true);
    try {
      const response = await api.post("/auth/" + action, parsed.data);
      if (login) {
        cache.clear();
        setSession(loginResult.parse(response.data.data));
      } else if (reset) {
        cache.clear();
        setNotice(
          "Mật khẩu đã được cập nhật. Hãy đăng nhập lại bằng mật khẩu mới.",
        );
      } else if (verify)
        setNotice("Email đã được xác minh. Bạn có thể đăng nhập.");
      else
        setNotice(
          action === "forgot-password"
            ? "Nếu email đã được xác minh, bạn sẽ nhận được liên kết đặt lại mật khẩu trong hộp thư. Liên kết có hiệu lực 15 phút."
            : "Nếu địa chỉ đủ điều kiện, bạn sẽ nhận được liên kết xác minh có hiệu lực 24 giờ. Hãy kiểm tra cả thư rác.",
        );
    } catch (err) {
      const detail = axios.isAxiosError<ApiError>(err)
        ? err.response?.data?.error
        : undefined;
      setResend(detail?.reason === "EMAIL_NOT_VERIFIED");
      setError(
        typeof detail?.message === "string"
          ? detail.message
          : "Chưa thể kết nối. Vui lòng thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    setBusy(true);
    try {
      await api.post("/auth/logout", {});
      cache.clear();
      setSession(null);
      setError("");
    } catch {
      setError("Chưa đăng xuất được. Hãy kiểm tra kết nối và thử lại.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="grid min-h-dvh grid-rows-[auto_1fr] bg-[#fffdfa] lg:grid-cols-[47%_53%] lg:grid-rows-1">
      <aside className="relative flex flex-col justify-between overflow-hidden bg-[#dcede3] lg:min-h-[690px]">
        <div className="p-6 sm:px-12 lg:p-[10%]">
          <Link
            href="/login"
            className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight"
          >
            <span className="rounded-xl bg-[#124e40] p-2 text-white">
              <House size={23} />
            </span>
            Nhà thuê
          </Link>
          <div className="mt-14 hidden lg:block">
            <p className="text-[clamp(2.4rem,3.6vw,4.4rem)] leading-[1.12] font-semibold tracking-[-0.045em]">
              Tìm nơi ở.
              <br />
              Quản lý nhà thuê.
            </p>
            <p className="mt-5 max-w-sm text-lg leading-relaxed text-[#426359]">
              Kết nối trực tiếp người thuê và chủ nhà, từ lúc xem phòng đến ngày
              nhận chìa khóa.
            </p>
          </div>
        </div>
        <div className="hidden lg:block">
          <Neighborhood />
        </div>
      </aside>
      <section className="flex items-center justify-center px-6 py-12 sm:px-10">
        <div className="w-full max-w-[410px]">
          {session || notice ? (
            <div role="status" className="space-y-5">
              {mailSent ? <Mail size={38} /> : <CheckCircle2 size={38} />}
              <h1 className="text-3xl font-bold tracking-tight">
                {session
                  ? "Chào " + session.user.fullName
                  : mailSent
                    ? "Kiểm tra hộp thư"
                    : reset
                      ? "Đã đổi mật khẩu"
                      : "Xác minh thành công"}
              </h1>
              <p className="break-words text-stone-600">
                {session
                  ? "Bạn đã đăng nhập bằng " + session.user.email
                  : notice}
              </p>
              {session ? (
                <Button disabled={busy} onClick={logout}>
                  Đăng xuất
                </Button>
              ) : (
                <div className="flex flex-wrap items-center gap-5">
                  <Button asChild>
                    <Link href="/login">Đến đăng nhập</Link>
                  </Button>
                  {mailSent && action !== "forgot-password" && (
                    <a className={linkClass} href="/resend-verification">
                      Gửi lại thư
                    </a>
                  )}
                  {action === "forgot-password" && (
                    <button className={linkClass} onClick={() => setNotice("")}>
                      Gửi lại
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              <h1 className="text-[34px] leading-tight font-bold tracking-tight">
                {title}
              </h1>
              <p className="mt-3 leading-relaxed text-stone-600">{hint}</p>
              <form
                className="mt-8 space-y-5 text-sm font-semibold"
                onSubmit={submit}
              >
                {register && (
                  <label className="block">
                    Họ và tên
                    <input
                      name="fullName"
                      autoComplete="name"
                      required
                      maxLength={100}
                      className={fieldClass}
                      placeholder="Nguyễn Minh An"
                    />
                  </label>
                )}
                {!reset && !verify && (
                  <label className="block">
                    Email
                    <input
                      name="email"
                      autoComplete="email"
                      type="email"
                      required
                      maxLength={254}
                      className={fieldClass}
                      placeholder="ban@example.com"
                    />
                  </label>
                )}
                {(register || reset || login) && (
                  <div>
                    <div className="flex justify-between">
                      <label htmlFor="password">
                        {reset ? "Mật khẩu mới" : "Mật khẩu"}
                      </label>
                      {login && (
                        <Link className={linkClass} href="/forgot-password">
                          Quên mật khẩu?
                        </Link>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="password"
                        name={reset ? "newPassword" : "password"}
                        type={shown ? "text" : "password"}
                        autoComplete={
                          login ? "current-password" : "new-password"
                        }
                        required
                        maxLength={128}
                        className={fieldClass + " pr-12"}
                        placeholder={
                          login ? "Nhập mật khẩu" : "Tối thiểu 12 ký tự"
                        }
                      />
                      <button
                        aria-label={shown ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                        type="button"
                        className="absolute inset-y-0 right-0 grid w-12 place-items-center text-stone-500"
                        onClick={() => show(!shown)}
                      >
                        {shown ? <EyeOff size={19} /> : <Eye size={19} />}
                      </button>
                    </div>
                  </div>
                )}
                <Button
                  disabled={busy}
                  className="mt-2 h-12 w-full rounded-xl text-base"
                >
                  {button}
                  {busy ? (
                    <LoaderCircle className="animate-spin" size={18} />
                  ) : (
                    <ArrowRight size={18} />
                  )}
                </Button>
              </form>
              <div className="mt-7 border-t border-stone-200 pt-6 text-center text-sm text-stone-600">
                {login
                  ? "Chưa có tài khoản? "
                  : register
                    ? "Đã có tài khoản? "
                    : ""}
                <Link
                  href={login ? "/register" : "/login"}
                  className={linkClass}
                >
                  {login ? "Tạo tài khoản" : "Quay lại đăng nhập"}
                </Link>
              </div>
            </>
          )}
          {error && (
            <div
              role="alert"
              className="mt-5 rounded-lg bg-rose-50 p-4 text-sm text-rose-900"
            >
              {error}{" "}
              {(resend || verify || reset) && (
                <Link
                  className={linkClass}
                  href={reset ? "/forgot-password" : "/resend-verification"}
                >
                  Yêu cầu liên kết mới
                </Link>
              )}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
