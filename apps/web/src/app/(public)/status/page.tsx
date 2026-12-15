"use client";
import axios from "axios";
import { useQuery } from "@tanstack/react-query";
import { health } from "@rent/shared";
import { House, ArrowUpRight, RefreshCw, Database, Server } from "lucide-react";
import { Button } from "@/components/ui/button";
const base = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";
const api = axios.create({ baseURL: base, timeout: 4500 });
export default function Home() {
  const live = useQuery({
    queryKey: ["api"],
    queryFn: async () => health.parse((await api.get("/health")).data),
    retry: false,
  });
  const db = useQuery({
    queryKey: ["ready"],
    queryFn: async () => {
      if ((await api.get("/health/ready")).data?.data?.status !== "ready")
        throw Error();
      return true;
    },
    retry: false,
  });
  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <header className="flex items-center justify-between border-b border-emerald-900/15 pb-6">
        <span className="flex items-center gap-2 text-xl font-bold">
          <House /> Nhà thuê
        </span>
        <span className="font-mono text-xs">LOCAL / 0.2</span>
      </header>
      <h1 className="mt-20 text-4xl font-semibold tracking-tight sm:text-5xl">
        Trạng thái hệ thống
      </h1>
      <p className="mt-4 mb-9 text-stone-600">
        Kiểm tra kết nối trong môi trường phát triển.
      </p>
      <section aria-live="polite" className="grid gap-4 sm:grid-cols-2">
        {[live, db].map((q, i) => (
          <article
            key={i}
            className="rounded-2xl border border-stone-200 bg-white p-7"
          >
            {i ? <Database /> : <Server />}
            <h2 className="mt-8 text-xl font-semibold">
              {i ? "PostgreSQL" : "Rental API"}
            </h2>
            <p className="my-2 font-mono text-sm text-stone-500">
              {i ? "/api/health/ready" : "/api/health"}
            </p>
            <p className={q.isError ? "text-orange-800" : "text-emerald-800"}>
              {q.isFetching
                ? "Đang kiểm tra…"
                : q.isError
                  ? "Chưa kết nối"
                  : "Đã kết nối"}
            </p>
          </article>
        ))}
      </section>
      <footer className="mt-7 flex flex-wrap items-center gap-6">
        <Button
          disabled={live.isFetching || db.isFetching}
          onClick={() => {
            void live.refetch();
            void db.refetch();
          }}
        >
          <RefreshCw size={16} /> Kiểm tra lại
        </Button>
        <a
          className="flex items-center gap-1 text-sm font-semibold"
          href={base + "/docs"}
        >
          Tài liệu API <ArrowUpRight size={16} />
        </a>
      </footer>
    </main>
  );
}
