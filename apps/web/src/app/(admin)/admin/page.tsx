"use client";
import { Overview } from "./overview";
import { ChartColumn } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { NoticeBell } from "@/components/notice-bell";
import { useQuery } from "@tanstack/react-query";
import {
  House,
  CircleUser,
  History,
  UsersRound,
  LayoutGrid,
} from "lucide-react";
import { myProfile } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { ReviewReports } from "./review-reports";
import { Moderation } from "./moderation";
import { ShieldCheck } from "lucide-react";
import { Catalog } from "./catalog";
import { Users, Logs } from "./users";

const sections = [
  { name: "Tổng quan", Icon: ChartColumn, Panel: Overview },
  { name: "Danh mục", Icon: LayoutGrid, Panel: Catalog },
  { name: "Người dùng", Icon: UsersRound, Panel: Users },
  { name: "Tin đăng", Icon: ShieldCheck, Panel: Moderation },
  { name: "Đánh giá", Icon: ShieldCheck, Panel: ReviewReports },
  { name: "Nhật ký", Icon: History, Panel: Logs },
];
export default function Admin() {
  const profile = useQuery({
    queryKey: ["me"],
    queryFn: async () => myProfile.parse(await authenticated("/users/me")),
    retry: false,
  });
  const [active, choose] = useState(0);
  const { Panel } = sections[active];
  return (
    <div className="min-h-dvh bg-[#f6f7f2]">
      <header className="border-b border-emerald-900/10 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5 sm:px-8">
          <div className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight">
            <span className="rounded-xl bg-[#124e40] p-2 text-white">
              <House size={22} />
            </span>
            Nhà thuê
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
      <main className="mx-auto max-w-5xl px-4 pt-8 pb-14 sm:px-8">
        <h1 className="mb-5 text-3xl font-bold tracking-tight">Quản trị</h1>
        {profile.isPending ? (
          <p role="status">Đang kiểm tra quyền…</p>
        ) : profile.error ? (
          <p role="alert">
            {errorText(profile.error)}{" "}
            <Link className="underline" href="/login">
              Đăng nhập
            </Link>
          </p>
        ) : profile.data.role !== "ADMIN" ? (
          <p role="alert">
            Chỉ quản trị viên có quyền truy cập.{" "}
            <Link className="underline" href="/account">
              Về tài khoản
            </Link>
          </p>
        ) : (
          <>
            <nav
              className="mb-5 flex flex-wrap gap-4 border-b border-stone-200 sm:gap-8"
              aria-label="Quản trị"
            >
              {sections.map(({ name, Icon }, i) => (
                <button
                  key={name}
                  aria-pressed={active === i}
                  onClick={() => choose(i)}
                  className="flex cursor-pointer items-center gap-2 border-b-2 border-transparent pb-3 text-sm font-semibold text-stone-600 hover:text-emerald-800 aria-pressed:border-emerald-800 aria-pressed:text-emerald-900"
                >
                  <Icon className="hidden sm:block" size={18} />
                  {name}
                </button>
              ))}
            </nav>
            <section
              aria-label={sections[active].name}
              className="overflow-hidden rounded-2xl border border-stone-200 bg-white text-sm shadow-sm"
            >
              <Panel
                open={(name: string) => {
                  const index = sections.findIndex((s) => s.name === name);
                  if (index >= 0) choose(index);
                }}
              />
            </section>
          </>
        )}
      </main>
    </div>
  );
}
