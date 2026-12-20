import type { ReactNode } from "react";
import Link from "next/link";
import { NoticeBell } from "@/components/notice-bell";
import { useQuery } from "@tanstack/react-query";
import { House, CircleUser } from "lucide-react";
import { myProfile } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
export function OwnerPage({
  children,
}: {
  children: (userId: string) => ReactNode;
}) {
  const profile = useQuery({
    queryKey: ["me"],
    queryFn: async () => myProfile.parse(await authenticated("/users/me")),
    retry: false,
  });
  return (
    <div className="min-h-dvh bg-[#f6f7f2]">
      <header className="border-b border-emerald-900/10 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-8">
          <div className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight">
            <span className="rounded-xl bg-[#124e40] p-2 text-white">
              <House size={22} />
            </span>
            Nhà thuê
            <span className="ml-3 hidden border-l border-stone-300 pl-5 text-sm font-normal tracking-normal text-stone-600 sm:block">
              Chủ trọ
            </span>
          </div>
          {profile.data && <NoticeBell />}
          <Link
            className="flex items-center gap-2 text-sm font-semibold hover:underline"
            href="/account"
          >
            <CircleUser size={18} />
            Tài khoản
          </Link>
        </div>
      </header>
      {profile.data?.role === "USER" && (
        <nav
          aria-label="Chủ trọ"
          className="mx-auto flex max-w-6xl flex-wrap gap-4 px-4 pt-5 text-sm font-semibold sm:px-8"
        >
          <Link href="/dashboard" className="hover:underline">
            Tổng quan
          </Link>
          <Link href="/properties" className="hover:underline">
            Khu trọ
          </Link>
          <Link href="/appointments" className="hover:underline">
            Lịch xem phòng
          </Link>
          <Link href="/reviews" className="hover:underline">
            Đánh giá
          </Link>
          <Link href="/listings" className="hover:underline">
            Tin cho thuê
          </Link>
          <Link href="/residents" className="hover:underline">
            Cư dân
          </Link>
          <Link href="/contracts" className="hover:underline">
            Hợp đồng
          </Link>
          <Link href="/services" className="hover:underline">
            Dịch vụ
          </Link>
          <Link href="/meters" className="hover:underline">
            Đồng hồ
          </Link>
          <Link href="/readings" className="hover:underline">
            Chốt chỉ số
          </Link>
          <Link href="/usage" className="hover:underline">
            Tiêu thụ
          </Link>
          <Link href="/maintenance" className="hover:underline">
            Bảo trì
          </Link>
          <Link href="/finance" className="hover:underline">
            Tài chính
          </Link>
          <Link href="/debts" className="hover:underline">
            Công nợ
          </Link>
          <Link href="/billing" className="hover:underline">
            Tính tiền
          </Link>
        </nav>
      )}
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-10">
        {profile.isPending ? (
          <p role="status">Đang kiểm tra tài khoản…</p>
        ) : profile.error ? (
          <p role="alert">
            {errorText(profile.error)}{" "}
            <Link className="underline" href="/login">
              Đăng nhập
            </Link>
          </p>
        ) : profile.data.role !== "USER" ? (
          <p role="alert">
            Hãy dùng tài khoản người dùng để quản lý khu trọ.{" "}
            <Link className="underline" href="/account">
              Về tài khoản
            </Link>
          </p>
        ) : (
          children(profile.data.id)
        )}
      </main>
    </div>
  );
}
