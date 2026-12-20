"use client";
import { RepairCosts } from "@/components/repair-costs";
import { TenantReadings } from "./tenant-readings";
import { ReviewEligibilityPanel } from "./review-eligibility";
import { Maintenance } from "./maintenance";
import { TenantInvoices } from "@/components/payments";
import { FormerSettlements } from "@/components/settlement";
import { Checkout } from "@/components/checkout";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { NoticeBell } from "@/components/notice-bell";
import { tenantLease, invitationInput } from "@rent/shared";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Summary, Stay } from "@/components/lease-summary";

function Invitation({ token }: { token: string }) {
  const [notice, tell] = useState("");
  const preview = useMutation({
    mutationFn: async () =>
      tenantLease.parse(
        await authenticated("/tenancy/preview", {
          method: "POST",
          data: { token },
        }),
      ),
  });
  const respond = useMutation({
    mutationFn: async (action: "accept" | "reject") => {
      await authenticated("/tenancy/" + action, {
        method: "POST",
        data: { token },
      });
      return action;
    },
    onSuccess: (action) => {
      window.history.replaceState(null, "", "/tenancy");
      preview.reset();
      tell(
        action === "accept"
          ? "Đã xác nhận thông tin của bạn. Hợp đồng sẽ hiện khi đã nhận phòng và đến ngày bạn vào ở."
          : "Đã từ chối lời mời.",
      );
    },
  });
  const c = preview.data;
  if (notice)
    return (
      <section>
        <p role="status">{notice}</p>
        <a className="mt-5 inline-block underline" href="/tenancy">
          Xem hợp đồng của tôi
        </a>
      </section>
    );
  return (
    <section className="grid gap-5 rounded-2xl border bg-white p-6">
      <h1 className="text-2xl font-bold">Xác nhận thông tin cư trú</h1>
      {c ? (
        <>
          <Summary lease={c} />
          <Stay person={c.self} />
          <p className="text-sm">
            Bạn chỉ xác nhận thông tin cư trú của mình. Nếu có sai lệch, hãy
            liên hệ chủ trọ trước khi xác nhận.
          </p>
          <div className="flex flex-wrap gap-4">
            <Button
              disabled={respond.isPending}
              onClick={() => respond.mutate("accept")}
            >
              Xác nhận cư trú
            </Button>
            <button
              className="text-rose-800"
              disabled={respond.isPending}
              onClick={() => {
                if (confirm("Từ chối lời mời này?")) respond.mutate("reject");
              }}
            >
              Từ chối
            </button>
          </div>
          {respond.error && <p role="alert">{errorText(respond.error)}</p>}
        </>
      ) : (
        <>
          <p>
            Hãy dùng tài khoản đã xác minh đúng email nhận thư. Nếu chưa đăng
            nhập, hãy{" "}
            <Link className="underline" href="/login" target="_blank">
              đăng nhập ở tab mới
            </Link>{" "}
            rồi quay lại đây.
          </p>
          <Button disabled={preview.isPending} onClick={() => preview.mutate()}>
            Kiểm tra lời mời
          </Button>
          {preview.error && <p role="alert">{errorText(preview.error)}</p>}
        </>
      )}
    </section>
  );
}
function Home() {
  const query = useQuery({
    queryKey: ["tenancy"],
    gcTime: 0,
    retry: false,
    queryFn: async () =>
      tenantLease.array().parse(await authenticated("/tenancy")),
  });
  return (
    <>
      <h1 className="text-2xl font-bold">Hợp đồng của tôi</h1>
      {query.error ? (
        <p role="alert">{errorText(query.error)}</p>
      ) : !query.data ? (
        <p>Đang tải…</p>
      ) : !query.data.length ? (
        <p>
          Chưa có hợp đồng đang ở đã xác nhận. Mở liên kết trong email mời để
          kiểm tra thông tin.
        </p>
      ) : (
        query.data.map((c) => (
          <section
            key={c.id}
            className="grid gap-5 rounded-2xl border bg-white p-6"
          >
            <Summary lease={c} />
            {c.self.role === "PRIMARY" && <Checkout lease={c} tenant />}
            <Maintenance contractId={c.id} />
            {c.self.role === "PRIMARY" && <RepairCosts contractId={c.id} />}
            <TenantReadings contractId={c.id} />
            <TenantInvoices contractId={c.id} />
            <h2 className="font-bold">Thông tin của bạn</h2>
            <Stay person={c.self} />
            {!!c.housemates.length && (
              <>
                <h2 className="font-bold">Thành viên đang ở cùng</h2>
                {c.housemates.map((m, i) => (
                  <Stay key={i} person={m} />
                ))}
              </>
            )}
          </section>
        ))
      )}
      {query.data && !query.error && <ReviewEligibilityPanel />}
      <FormerSettlements />
      <TenantInvoices />
    </>
  );
}
export default function Tenancy() {
  const [hash, setHash] = useState<string>();
  useEffect(() => {
    const sync = () => setHash(location.hash);
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const parsed = invitationInput.safeParse({
    token: new URLSearchParams(hash?.slice(1)).get("token"),
  });
  return (
    <div className="min-h-dvh bg-[#f6f7f2]">
      <main className="mx-auto grid max-w-3xl gap-6 px-4 py-10">
        <Link className="font-bold text-emerald-900" href="/account">
          Nhà thuê · Tài khoản
        </Link>
        {!hash && hash !== undefined && <NoticeBell />}
        {hash === undefined ? null : !hash ? (
          <Home />
        ) : parsed.success ? (
          <Invitation key={hash} token={parsed.data.token} />
        ) : (
          <p role="alert">Liên kết không hợp lệ.</p>
        )}
      </main>
    </div>
  );
}
