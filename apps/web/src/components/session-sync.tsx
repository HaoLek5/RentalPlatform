"use client";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { syncEvent, forget, tabChannel } from "@/lib/session";

export function SessionSync() {
  const cache = useQueryClient();
  const router = useRouter();
  useEffect(() => {
    function handle(msg: string) {
      if (msg === "profile") {
        void cache.invalidateQueries({ queryKey: ["me"] });
        return;
      }
      forget();
      cache.clear();
      if (location.pathname === "/tenancy" && location.hash) {
        location.reload();
        return;
      }
      if (
        [
          "/account",
          "/notifications",
          "/favorites",
          "/listings",
          "/appointments",
          "/reviews",
          "/my-viewings",
          "/admin",
          "/dashboard",
          "/finance",
          "/properties",
          "/residents",
          "/contracts",
          "/services",
          "/meters",
          "/readings",
          "/usage",
          "/billing",
          "/debts",
          "/tenancy",
        ].includes(location.pathname) ||
        location.pathname.startsWith("/properties/")
      ) {
        if (msg === "login") location.reload();
        else
          router.replace(
            location.pathname === "/favorites"
              ? "/login?favorites=1"
              : "/login",
          );
      }
    }
    const channel = tabChannel();
    if (channel) channel.onmessage = (e) => handle(e.data);
    const onExpired = () => handle("logout");
    window.addEventListener(syncEvent, onExpired);
    return () => {
      if (channel) channel.onmessage = null;
      window.removeEventListener(syncEvent, onExpired);
    };
  }, [cache, router]);
  return null;
}
