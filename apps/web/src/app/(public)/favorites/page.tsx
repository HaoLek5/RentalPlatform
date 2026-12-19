"use client";
import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { favoritesPage } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { vnd } from "../../(landlord)/properties/labels";
import { api } from "@/lib/session";
export default function Favorites() {
  const [page, go] = useState(1);
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["favorites", page],
    retry: false,
    gcTime: 0,
    refetchInterval: 60000,
    queryFn: async () =>
      favoritesPage.parse(await authenticated("/favorites?page=" + page)),
  });
  const remove = useMutation({
    mutationFn: (slug: string) =>
      authenticated("/favorites/" + encodeURIComponent(slug), {
        method: "DELETE",
      }),
    onSuccess: async () => {
      if (query.data?.items.length === 1 && page > 1) go(page - 1);
      await client.invalidateQueries({ queryKey: ["favorites"] });
    },
  });
  const data = query.data;
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">
          Tin đã lưu{data ? " · " + data.total : ""}
        </h1>
        <Link className="underline" href="/">
          Tìm phòng
        </Link>
      </header>
      {remove.error && <p role="alert">{errorText(remove.error)}</p>}
      {query.error ? (
        <p role="alert">
          Không tải được tin đã lưu.{" "}
          <Link href="/login?favorites=1" className="underline">
            Đăng nhập
          </Link>
        </p>
      ) : !data ? (
        <p>Đang tải tin…</p>
      ) : (
        <>
          {!data.total && (
            <div className="rounded-2xl bg-white p-6">
              Bạn chưa lưu tin nào. Mở một tin cho thuê và chọn “Lưu tin”.
            </div>
          )}
          <ul className="grid gap-3">
            {data.items.map((r) => (
              <li
                className="flex flex-wrap items-center gap-4 rounded-2xl border border-stone-200 bg-white p-4"
                key={r.slug}
              >
                {r.title ? (
                  <Link
                    href={"/tin/" + encodeURIComponent(r.slug)}
                    className="flex min-w-0 flex-1 flex-wrap items-center gap-4"
                  >
                    <img
                      className="h-20 w-28 rounded-lg object-cover"
                      alt=""
                      src={api.getUri({
                        url: "/market/" + encodeURIComponent(r.slug) + "/cover",
                      })}
                    />
                    <div className="min-w-0 flex-1 basis-36">
                      <h2 className="break-words font-semibold hover:underline">
                        {r.title}
                      </h2>
                      {r.rent && (
                        <p className="mt-1 text-sm text-orange-800">
                          {vnd(r.rent)} / tháng
                        </p>
                      )}
                    </div>
                  </Link>
                ) : (
                  <span className="flex-1 text-stone-600">
                    Tin không còn hiển thị
                  </span>
                )}
                <button
                  className="rounded-lg border px-3 py-2 text-sm"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(r.slug)}
                >
                  Bỏ lưu
                </button>
              </li>
            ))}
          </ul>
          {(page > 1 || data.total > data.limit) && (
            <div className="mt-5 flex justify-between">
              <button disabled={page === 1} onClick={() => go(page - 1)}>
                Trang trước
              </button>
              {page}
              <button
                disabled={page * data.limit >= data.total}
                onClick={() => go(page + 1)}
              >
                Trang sau
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
