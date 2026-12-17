import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ownerLease, draftView, localDay, type OwnerLease } from "@rent/shared";
import { Button } from "@/components/ui/button";
import { Summary, Stay } from "@/components/lease-summary";
import { RateForm } from "../services/rate-form";
import { Deposits } from "./deposits";
import { Checkout, Handovers } from "@/components/checkout";
import { Renew, Carry } from "./renewal";
import { authenticated, errorText } from "@/lib/session";
import { field, secondary } from "../properties/labels";

type Task = { path: string; data: object; message: string };
function useAction() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async ({ path, data, message }: Task) => {
      await authenticated("/leases/" + path, { method: "POST", data });
      return message;
    },
    onSuccess: async () => {
      await Promise.all(
        [
          "leases",
          "contracts",
          "contract",
          "units",
          "properties",
          "residents",
        ].map((name) => cache.invalidateQueries({ queryKey: [name] })),
      );
    },
  });
}
export function Review({
  id,
  owner,
  done,
}: {
  id: string;
  owner: string;
  done: () => void;
}) {
  const request = useAction();
  const q = useQuery({
    queryKey: ["review", owner, id],
    queryFn: async () =>
      draftView.parse(await authenticated("/contracts/" + id)),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  const draft = q.data;
  return (
    <section className="mx-auto grid max-w-3xl gap-5 rounded-2xl border bg-white p-6">
      <h1 className="text-2xl font-bold">Kiểm tra trước khi xác lập</h1>
      {q.error ? (
        <p role="alert">{errorText(q.error)}</p>
      ) : draft ? (
        <>
          <Summary lease={draft} />
          {draft.members.map((m, i) => (
            <Stay
              key={i}
              person={{ ...m, fullName: draft.residentNames[m.residentId]! }}
            />
          ))}
          <p className="rounded-xl bg-amber-50 p-4 text-sm">
            Xác lập sẽ khóa nội dung, giữ lịch thuê và ẩn tin đăng của phòng.
            Bạn cần xác nhận bàn giao riêng khi khách nhận phòng.
          </p>
          {request.error && <p role="alert">{errorText(request.error)}</p>}
          <Button
            disabled={request.isPending}
            onClick={() =>
              request.mutate(
                {
                  path: id + "/establish",
                  data: { updatedAt: draft.updatedAt },
                  message: "Đã xác lập",
                },
                { onSuccess: done },
              )
            }
          >
            Xác lập hợp đồng
          </Button>
        </>
      ) : (
        <p>Đang tải…</p>
      )}
      <button className={secondary} disabled={request.isPending} onClick={done}>
        Về danh sách
      </button>
    </section>
  );
}
const states: Record<string, string> = {
  INVITED: "Đã mời",
  CONFIRMED: "Đã xác nhận",
  REJECTED: "Đã từ chối",
  UNCONFIRMED: "Chưa xác nhận",
  EXPIRED: "Đã hết hạn",
  DISPUTED: "Đang đối chiếu",
};
function Lease({ lease: c }: { lease: OwnerLease }) {
  const action = useAction();
  const [date, setDate] = useState(localDay());
  const day = localDay();
  return (
    <details className="rounded-2xl border bg-white p-5">
      <summary className="cursor-pointer break-words font-semibold">
        {c.propertyName} · {c.unitCode}{" "}
        <span className="ml-2 text-sm text-emerald-800">
          {c.status === "SCHEDULED" ? "Chờ bàn giao" : "Đang thuê"}
        </span>{" "}
        <span className="block pl-4 text-xs font-normal text-stone-500">
          {c.code}
        </span>
      </summary>
      <div className="mt-5 grid gap-5">
        <Summary lease={c} />
        <Deposits id={c.id} />
        <RateForm key={c.updatedAt} lease={c} />
        {c.status === "ACTIVE" && <Checkout lease={c} />}
        {c.status === "ACTIVE" && !c.checkout && <Renew lease={c} />}
        {c.status === "SCHEDULED" && c.previousContractId ? (
          <Carry lease={c} />
        ) : c.status === "SCHEDULED" ? (
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (
                confirm("Xác nhận khách đã nhận phòng vào ngày " + date + "?")
              )
                action.mutate({
                  path: c.id + "/move-in",
                  data: { actualMoveInDate: date, updatedAt: c.updatedAt },
                  message: "Đã ghi nhận bàn giao.",
                });
            }}
          >
            {day < c.startDate ? (
              <p>Chưa đến ngày nhận phòng.</p>
            ) : (
              <>
                <label>
                  Ngày nhận thực tế
                  <input
                    className={field}
                    required
                    type="date"
                    min={c.startDate}
                    max={day}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
                <Button disabled={action.isPending}>Xác nhận bàn giao</Button>
              </>
            )}
          </form>
        ) : (
          <p>Đã nhận phòng ngày {c.actualMoveInDate}</p>
        )}
        <h3 className="font-bold">Thành viên và lời mời</h3>
        {c.members.map((m) => {
          const path = c.id + "/members/" + m.id;
          return (
            <div
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"
            >
              <div className="min-w-0">
                <Stay person={m} />
                <p className="break-all text-sm">
                  {m.email ?? "Bổ sung email trong hồ sơ cư dân"} ·{" "}
                  {states[m.confirmationStatus]}
                </p>
                {m.expiresAt && (
                  <p className="text-xs">
                    Hạn{" "}
                    {new Date(m.expiresAt).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                  </p>
                )}
              </div>
              {m.confirmationStatus !== "CONFIRMED" &&
                (!m.moveOutDate || m.moveOutDate > day) && (
                  <div className="flex flex-wrap gap-2">
                    {m.email && (
                      <button
                        className={secondary}
                        disabled={action.isPending}
                        onClick={() => {
                          if (
                            confirm(
                              "Gửi liên kết xác nhận đến " +
                                m.email +
                                "? Liên kết trước sẽ hết hiệu lực.",
                            )
                          )
                            action.mutate({
                              path: path + "/invite",
                              data: { email: m.email },
                              message: "Đã gửi lời mời có hiệu lực 72 giờ.",
                            });
                        }}
                      >
                        {m.expiresAt ? "Gửi lại" : "Gửi lời mời"}
                      </button>
                    )}
                    {m.expiresAt && (
                      <button
                        className={secondary}
                        disabled={action.isPending}
                        onClick={() =>
                          action.mutate({
                            path: path + "/revoke",
                            data: {},
                            message: "Đã thu hồi lời mời.",
                          })
                        }
                      >
                        Thu hồi
                      </button>
                    )}
                  </div>
                )}
            </div>
          );
        })}
        {action.error ? (
          <p role="alert" className="text-rose-800">
            {errorText(action.error)}
          </p>
        ) : (
          <p role="status">{action.data}</p>
        )}
      </div>
    </details>
  );
}
export function Leases({ owner }: { owner: string }) {
  const q = useQuery({
    queryKey: ["leases", owner],
    queryFn: async () =>
      ownerLease.array().parse(await authenticated("/leases")),
  });
  return (
    <section className="mb-9 grid gap-3">
      <h1 className="text-3xl font-bold tracking-tight">Hợp đồng đã xác lập</h1>
      {q.error ? (
        <p role="alert">{errorText(q.error)}</p>
      ) : q.data?.length === 0 ? (
        <p className="text-sm text-stone-600">
          Các hợp đồng chờ bàn giao và đang thuê sẽ hiện ở đây.
        </p>
      ) : (
        q.data?.map((c) => <Lease key={c.id} lease={c} />)
      )}
      <Handovers owner={owner} />
    </section>
  );
}
