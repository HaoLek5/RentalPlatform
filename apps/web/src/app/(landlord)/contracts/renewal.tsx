import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { carryInput, draftView, localDay, type OwnerLease } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { field, vnd } from "../properties/labels";

export function Renew({ lease: c }: { lease: OwnerLease }) {
  const cache = useQueryClient();
  const create = useMutation({
    mutationFn: async (endDate: string | null) =>
      draftView.parse(
        await authenticated("/leases/" + c.id + "/renew", {
          method: "POST",
          data: { updatedAt: c.updatedAt, endDate },
        }),
      ),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["contracts"] }),
  });
  if (!c.endDate)
    return (
      <p className="text-sm">
        Hợp đồng không thời hạn, chưa có ngày chuyển tiếp.
      </p>
    );
  return (
    <details className="rounded-xl border p-4 text-sm">
      <summary className="cursor-pointer font-bold">Gia hạn hợp đồng</summary>
      <p className="my-3">
        Kỳ mới bắt đầu {c.endDate}. Bản nháp kế thừa người ở, giá và phí cuối
        kỳ. Kiểm tra lại trên danh sách nháp và mời lại cư dân sau khi xác lập.
        Cọc chỉ chuyển khi bàn giao.
      </p>
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate(
            String(new FormData(e.currentTarget).get("endDate")) || null,
          );
        }}
      >
        <label>
          Ngày kết thúc mới (để trống nếu không thời hạn)
          <input className={field} min={c.endDate} type="date" name="endDate" />
        </label>
        <Button disabled={create.isPending || !!create.data}>
          Tạo nháp gia hạn
        </Button>
      </form>
      {create.data && (
        <p role="status">
          Đã tạo {create.data.code}. Mở danh sách nháp để kiểm tra và chỉnh giá.
        </p>
      )}
      {create.error && <p role="alert">{errorText(create.error)}</p>}
    </details>
  );
}

export function Carry({ lease: c }: { lease: OwnerLease }) {
  const cache = useQueryClient();
  const path = "/leases/" + c.id;
  const query = useQuery({
    queryKey: ["carry", c.id],
    gcTime: 0,
    retry: false,
    queryFn: async () =>
      carryInput
        .extend({ code: z.string() })
        .parse(await authenticated(path + "/carry")),
  });
  const [choice, setChoice] = useState("");
  const move = useMutation({
    mutationFn: async (carry: unknown) =>
      authenticated(path + "/move-in", {
        method: "POST",
        data: { updatedAt: c.updatedAt, actualMoveInDate: c.startDate, carry },
      }),
    onSuccess: async () => {
      await Promise.all(
        [
          "leases",
          "deposits",
          "contracts",
          "units",
          "tenancy",
          "debts",
          "tenant-invoices",
        ].map((name) => cache.invalidateQueries({ queryKey: [name] })),
      );
    },
    onError: () => query.refetch(),
  });
  if (query.error) return <p role="alert">{errorText(query.error)}</p>;
  if (!query.data) return <p>Đang kiểm tra cọc…</p>;
  const { code, balance, missing } = query.data;
  const diff = BigInt(balance) - BigInt(missing);
  return (
    <form
      className="grid gap-3 rounded-xl bg-emerald-50 p-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        const agreement = String(
          new FormData(e.currentTarget).get("agreement") ?? "",
        ).trim();
        if (diff > 0n && !agreement)
          return window.alert("Cần ghi rõ thỏa thuận hoặc xác nhận hoàn cọc.");
        if (
          !window.confirm(
            "Kết thúc " +
              code +
              " và chuyển sang " +
              c.code +
              " từ " +
              c.startDate +
              "?" +
              (diff > 0n && choice !== "KEEP"
                ? " Chỉ xác nhận khi đã hoàn " +
                  vnd(String(diff)) +
                  " cho khách."
                : ""),
          )
        )
          return;
        move.mutate({
          balance,
          missing,
          ...(diff > 0n ? { surplus: choice, agreement } : {}),
        });
      }}
    >
      <strong>
        Chuyển tiếp từ {code} · {c.startDate}
      </strong>
      <p>
        Nếu có đồng hồ, chốt trả phòng cho kỳ trước đúng ngày chuyển tiếp. Chỉ
        số cuối được dùng làm mốc đầu khi kỳ mới tiếp tục tính theo đồng hồ.
      </p>
      <p>
        Kỳ trước đang giữ {vnd(balance)} · Kỳ mới còn thiếu {vnd(missing)}
      </p>
      {diff > 0n ? (
        <>
          <label>
            Xử lý phần dư {vnd(String(diff))}
            <select
              required
              className={field}
              name="surplus"
              value={choice}
              onChange={(e) => setChoice(e.target.value)}
            >
              <option value="">Chọn cách xử lý</option>
              <option value="KEEP">Giữ lại theo thỏa thuận</option>
              <option value="CASH">Đã hoàn tiền mặt</option>
              <option value="BANK_TRANSFER">Đã hoàn qua chuyển khoản</option>
            </select>
          </label>
          <label>
            Thỏa thuận hoặc xác nhận hoàn tiền
            <input
              required
              maxLength={500}
              className={field}
              name="agreement"
            />
          </label>
        </>
      ) : (
        <p>Chuyển toàn bộ cọc cũ. Còn thiếu {vnd(String(-diff))} sau chuyển.</p>
      )}
      <button
        type="button"
        className="underline"
        onClick={() => query.refetch()}
      >
        Đối chiếu lại cọc
      </button>
      {localDay() < c.startDate ? (
        <p>Chưa đến ngày chuyển tiếp.</p>
      ) : (
        <Button disabled={move.isPending || query.isFetching}>
          Xác nhận chuyển tiếp
        </Button>
      )}
      {move.error && <p role="alert">{errorText(move.error)}</p>}
    </form>
  );
}
