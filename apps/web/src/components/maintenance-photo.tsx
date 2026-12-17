"use client";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { authenticated } from "@/lib/session";
export function Photo({ path, index }: { path: string; index: number }) {
  const [url, setUrl] = useState("");
  const q = useQuery({
    queryKey: ["maintenance-photo", path],
    enabled: false,
    retry: false,
    gcTime: 0,
    queryFn: async () =>
      (await authenticated(path, { responseType: "blob" })) as Blob,
  });
  useEffect(() => {
    if (!q.data) return;
    const src = URL.createObjectURL(q.data);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [q.data]);
  if (url)
    return (
      <img
        className="max-h-96 max-w-full rounded-lg object-contain"
        src={url}
        alt={"Ảnh báo hỏng " + index}
      />
    );
  return (
    <button
      className="underline"
      disabled={q.isFetching}
      onClick={() => void q.refetch()}
    >
      {q.error ? "Thử tải lại ảnh" : "Xem ảnh"} {index}
    </button>
  );
}
