"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  meterSheet,
  propertyView,
  unitView,
  type MeterRow,
} from "@rent/shared";
import { Gauge, Zap, Droplets } from "lucide-react";
import { authenticated, errorText } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { OwnerPage } from "../properties/owner-page";
import { field, secondary } from "../properties/labels";
import { useChoices } from "../contracts/editor";
import { RecordForm, type Action, type Task } from "./record-form";

const labels: Record<string, string> = {
  INITIAL: "Ban đầu",
  METER_INSTALLATION: "Lắp đồng hồ",
  METER_REMOVAL: "Đóng chu kỳ",
  MOVE_IN: "Nhận phòng",
  MOVE_OUT: "Trả phòng",
  RATE_CHANGE: "Đổi giá",
  PERIODIC: "Định kỳ",
};
const display = (s: string) =>
  new Date(s).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
export default function Meters() {
  return (
    <OwnerPage>{(owner) => <Directory key={owner} owner={owner} />}</OwnerPage>
  );
}
function Directory({ owner }: { owner: string }) {
  const [property, choose] = useState(""),
    [room, select] = useState("");
  const properties = useChoices(owner, "/properties", "ACTIVE", propertyView);
  const ready = useChoices(
    owner,
    property ? "/properties/" + property + "/units" : "",
    "READY",
    unitView,
  );
  const maintenance = useChoices(
    owner,
    property ? "/properties/" + property + "/units" : "",
    "MAINTENANCE",
    unitView,
  );
  const failure = properties.error || ready.error || maintenance.error;
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Đồng hồ điện nước</h1>
      <p className="mt-2 text-sm text-stone-600">
        Quản lý chỉ số bàn giao và lịch sử từng đồng hồ theo giờ Việt Nam.
      </p>
      <div className="my-6 grid gap-4 text-sm font-semibold sm:grid-cols-2">
        <label>
          Khu trọ
          <select
            name="property"
            className={field}
            value={property}
            onChange={(e) => {
              choose(e.target.value);
              select("");
            }}
          >
            <option value="">Chọn khu trọ</option>
            {properties.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Phòng
          <select
            name="unit"
            className={field}
            value={room}
            disabled={!property}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">Chọn phòng</option>
            {[...(ready.data ?? []), ...(maintenance.data ?? [])].map((r) => (
              <option key={r.id} value={r.id}>
                {r.code} {r.status === "MAINTENANCE" ? "· Bảo trì" : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
      {failure && <p role="alert">{errorText(failure)}</p>}
      {room ? (
        <Board key={room} room={room} owner={owner} />
      ) : (
        <div className="grid justify-items-center gap-3 rounded-2xl border bg-white p-10 text-center text-stone-600">
          <Gauge size={30} />
          Chọn khu trọ và phòng để xem đồng hồ.
        </div>
      )}
    </>
  );
}
function Board({ owner, room }: { owner: string; room: string }) {
  const [task, open] = useState<Task>(),
    [notice, tell] = useState("");
  const path = "/units/" + room + "/meters";
  const query = useQuery({
    queryKey: ["meters", owner, room],
    queryFn: async ({ signal }) =>
      meterSheet.parse(await authenticated(path, { signal })),
    retry: false,
  });
  const sheet = query.data;
  if (query.error) return <p role="alert">{errorText(query.error)}</p>;
  if (!sheet) return <p>Đang tải…</p>;
  if (task)
    return (
      <RecordForm
        path={path}
        task={task}
        close={async (message) => {
          if (message) await query.refetch();
          tell(message);
          open(undefined);
        }}
      />
    );
  const c = sheet.contract;
  const old = sheet.meters.filter((m) => m.removedAt);
  return (
    <div className="grid gap-5">
      {notice && (
        <p role="status" className="text-emerald-900">
          {notice}
        </p>
      )}
      <p className="text-sm">
        {c
          ? "Hợp đồng đang thuê · " + c.code + " · Nhận phòng " + c.moveIn
          : "Chưa có hợp đồng đang thuê. Chỉ số phòng trống được ghi riêng."}
      </p>
      <div className="grid gap-5 lg:grid-cols-2">
        {(["ELECTRICITY", "WATER"] as const).map((type) => {
          const m = sheet.meters.find((r) => r.type === type && !r.removedAt);
          const electricity = type === "ELECTRICITY";
          const readings = sheet.meters
            .filter((r) => r.type === type)
            .flatMap((r) => r.readings)
            .filter((r) => r.contractId === c?.id);
          const started = readings.some((r) =>
            ["MOVE_IN", "METER_INSTALLATION"].includes(r.kind),
          );
          const closed = readings.some((r) => r.kind === "MOVE_OUT");
          const start = (action: Action) =>
            open({ action, type, meter: m, contract: c });
          return (
            <section
              key={type}
              className="grid min-w-0 content-start gap-4 rounded-2xl border bg-white p-5"
            >
              <h2 className="flex items-center gap-2 text-xl font-bold">
                {electricity ? (
                  <Zap className="text-amber-600" />
                ) : (
                  <Droplets className="text-sky-700" />
                )}
                {electricity ? "Điện" : "Nước"}
              </h2>
              {!m ? (
                <>
                  <p>Chưa lắp đồng hồ.</p>
                  <Button onClick={() => start("INSTALL")}>
                    Lắp đồng hồ {electricity ? "điện" : "nước"}
                  </Button>
                </>
              ) : (
                <>
                  <div className="rounded-xl bg-emerald-50 p-4">
                    <p className="break-all text-sm">
                      Số sê-ri · {m.serialNumber ?? "Chưa ghi"}
                    </p>
                    <strong className="my-1 block break-all text-2xl">
                      {m.readings[0]?.value ?? m.initialValue}{" "}
                      {electricity ? "kWh" : "m³"}
                    </strong>
                    <p className="text-sm">
                      Lần ghi gần nhất ·{" "}
                      {display(m.readings[0]?.at ?? m.installedAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {c?.types.includes(type) &&
                      (closed ? (
                        <p className="w-full text-sm">
                          Đã chốt chỉ số trả phòng.
                        </p>
                      ) : started ? (
                        <>
                          <button
                            className={secondary}
                            onClick={() => start("RATE_CHANGE")}
                          >
                            Chốt đổi giá
                          </button>
                          <button
                            className={secondary}
                            onClick={() => start("MOVE_OUT")}
                          >
                            Chốt trả phòng
                          </button>
                        </>
                      ) : (
                        <Button onClick={() => start("MOVE_IN")}>
                          Chốt nhận phòng
                        </Button>
                      ))}
                    <button
                      className={secondary}
                      onClick={() => start("REPLACEMENT")}
                    >
                      Thay đồng hồ
                    </button>
                    <button
                      className={secondary}
                      onClick={() => start("RESET")}
                    >
                      Đặt lại
                    </button>
                  </div>
                  <History meter={m} />
                </>
              )}
            </section>
          );
        })}
      </div>
      {!!old.length && (
        <section className="grid gap-3 rounded-2xl border bg-white p-5">
          <h2 className="text-xl font-bold">Chu kỳ đã đóng</h2>
          {old.map((m) => (
            <History key={m.id} meter={m} />
          ))}
        </section>
      )}
    </div>
  );
}
function History({ meter: m }: { meter: MeterRow }) {
  return (
    <details className="min-w-0 border-t pt-3 text-sm">
      <summary className="cursor-pointer break-words font-semibold">
        {m.removedAt
          ? (m.type === "WATER" ? "Nước" : "Điện") +
            " · " +
            (m.serialNumber ?? "Chưa ghi sê-ri") +
            " · " +
            display(m.removedAt)
          : "Lịch sử chỉ số"}
      </summary>
      <p className="mt-3">
        Lắp lúc {display(m.installedAt)} · Chỉ số đầu {m.initialValue}
      </p>
      {m.event && (
        <p className="mt-2 break-words">
          {m.event.type === "RESET" ? "Đặt lại" : "Thay đồng hồ"} ·{" "}
          {m.event.reason}
        </p>
      )}
      {m.readings.map((r, i) => (
        <div
          className="mt-3 flex flex-wrap justify-between gap-2 rounded-lg bg-stone-50 p-3"
          key={i}
        >
          <div>
            {labels[r.kind]} · {r.code ?? "Ngoài hợp đồng"}
            <p className="text-stone-500">{display(r.at)}</p>
          </div>
          <strong>{r.value}</strong>
        </div>
      ))}
    </details>
  );
}
