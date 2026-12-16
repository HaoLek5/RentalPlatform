import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  readingRow,
  imageLimit,
  meterValue,
  type ReadingRow,
} from "@rent/shared";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { ReadingInfo } from "@/components/reading-info";
import { authenticated, errorText } from "@/lib/session";
import { field } from "@/app/(landlord)/properties/labels";

export function TenantReadings({ contractId }: { contractId: string }) {
  const query = useQuery({
    queryKey: ["tenant-readings", contractId],
    gcTime: 0,
    retry: false,
    queryFn: async () =>
      z
        .object({ period: z.string(), rows: readingRow.array() })
        .parse(await authenticated("/tenancy/" + contractId + "/readings")),
  });
  if (query.error) return <p role="alert">{errorText(query.error)}</p>;
  const data = query.data;
  if (!data?.rows.length) return null;
  return (
    <section className="grid min-w-0 gap-3 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">Điện nước · {data.period}</h2>
        <button className="text-sm underline" onClick={() => query.refetch()}>
          Cập nhật
        </button>
      </div>
      {data.rows.map((r) => (
        <div
          className="grid min-w-0 gap-3 rounded-xl bg-stone-50 p-4"
          key={r.meterId}
        >
          <ReadingInfo row={r} />
          {!r.blocked && (!r.entry || r.entry.status === "REJECTED") && (
            <Upload
              row={r}
              period={data.period}
              reload={async () => {
                await query.refetch();
              }}
            />
          )}
        </div>
      ))}
    </section>
  );
}
function Upload({
  row,
  period,
  reload,
}: {
  row: ReadingRow;
  period: string;
  reload: () => Promise<void>;
}) {
  const [issue, warn] = useState("");
  const send = useMutation({
    mutationFn: async (data: FormData) =>
      authenticated("/tenancy/readings", { method: "POST", data }),
    onSuccess: reload,
  });
  return (
    <form
      className="grid min-w-0 gap-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        warn("");
        const data = new FormData(e.currentTarget);
        const file = data.get("file");
        if (!(file instanceof File) || !file.size || file.size > imageLimit)
          return warn("Cần ảnh tối đa 10 MiB.");
        const value = String(data.get("value")).trim().replace(",", ".");
        if (!meterValue.safeParse(value).success)
          return warn("Chỉ số không âm, tối đa 3 số lẻ.");
        for (const [key, v] of Object.entries({
          period,
          value,
          meterId: row.meterId,
          contractId: row.contractId,
          updatedAt: row.updatedAt,
        }))
          data.set(key, v);
        send.mutate(data);
      }}
    >
      <label>
        Chỉ số hiện tại
        <input name="value" className={field} inputMode="decimal" required />
      </label>
      <label className="min-w-0">
        Ảnh đồng hồ · JPEG, PNG hoặc WebP
        <input
          name="file"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className={field}
          required
        />
      </label>
      {(issue || send.error) && (
        <p role="alert" className="text-rose-800">
          {issue || errorText(send.error)}
        </p>
      )}
      <Button disabled={send.isPending}>
        {send.isPending ? "Đang gửi…" : "Gửi chỉ số"}
      </Button>
    </form>
  );
}
