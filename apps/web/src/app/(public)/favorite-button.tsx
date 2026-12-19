"use client";
import Link from "next/link";
import { Heart } from "lucide-react";
import { useState, useEffect } from "react";
import { favoriteState } from "@rent/shared";
import {
  authenticated,
  errorText,
  SessionExpired,
  mayHaveSession,
  syncEvent,
  tabChannel,
} from "@/lib/session";
export function FavoriteButton({ slug }: { slug: string }) {
  const [state, set] = useState<"busy" | "saved" | "empty" | "login">("busy");
  const [error, warn] = useState("");
  const url = "/favorites/" + encodeURIComponent(slug);
  useEffect(() => {
    let active = true;
    const clear = () => {
      active = false;
      set("empty");
      warn("");
    };
    const channel = tabChannel();
    channel?.addEventListener("message", clear);
    window.addEventListener(syncEvent, clear);
    if (!mayHaveSession()) set("empty");
    else
      authenticated(url)
        .then((data) => {
          if (active) set(favoriteState.parse(data).saved ? "saved" : "empty");
        })
        .catch(() => {
          if (active) set("empty");
        });
    return () => {
      active = false;
      channel?.removeEventListener("message", clear);
      window.removeEventListener(syncEvent, clear);
    };
  }, [url]);
  async function toggle() {
    const saved = state === "saved";
    set("busy");
    warn("");
    try {
      const result = await authenticated(url, {
        method: saved ? "DELETE" : "PUT",
      });
      set(favoriteState.parse(result).saved ? "saved" : "empty");
    } catch (e) {
      if (e instanceof SessionExpired) set("login");
      else {
        set(saved ? "saved" : "empty");
        warn(errorText(e));
      }
    }
  }
  const style =
    "flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-800 p-3 font-semibold";
  return (
    <div className="grid gap-2">
      {state === "login" ? (
        <Link
          href={"/login?listing=" + encodeURIComponent(slug)}
          className={style}
        >
          Đăng nhập để lưu tin
        </Link>
      ) : (
        <button
          className={style}
          aria-pressed={state === "saved"}
          disabled={state === "busy"}
          onClick={toggle}
        >
          <Heart size={18} fill={state === "saved" ? "currentColor" : "none"} />
          {state === "saved"
            ? "Bỏ lưu tin"
            : state === "busy"
              ? "Đang kiểm tra…"
              : "Lưu tin"}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      <Link href="/favorites" className="text-center text-sm underline">
        Xem tin đã lưu
      </Link>
    </div>
  );
}
