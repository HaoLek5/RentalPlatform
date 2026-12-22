import type { DraftView, LeaseTerms, OwnerLease } from "@rent/shared";
import { vnd, timing } from "@/app/(landlord)/properties/labels";
import { methods, proration } from "@/app/(landlord)/contracts/fees";

export function period(from: string, to: string | null) {
  return (
    from.split("-").reverse().join("/") +
    " – " +
    (to ? to.split("-").reverse().join("/") : "Không thời hạn")
  );
}
export function Stay({
  person,
}: {
  person: Pick<
    OwnerLease["members"][number],
    "fullName" | "role" | "moveInDate" | "moveOutDate"
  >;
}) {
  return (
    <div className="break-words">
      <strong>{person.fullName}</strong> ·{" "}
      {person.role === "PRIMARY" ? "Đại diện" : "Ở ghép"}
      <div className="text-sm text-stone-600">
        {period(person.moveInDate, person.moveOutDate)}
      </div>
    </div>
  );
}
export function Summary({ lease: c }: { lease: LeaseTerms | DraftView }) {
  return (
    <div className="grid gap-3 break-words text-sm">
      <div>
        <h3 className="text-lg font-bold">
          {c.propertyName} · {c.unitCode}
        </h3>
        {"address" in c && (
          <p>
            {c.address} · Chủ trọ {c.landlord}
          </p>
        )}
        <p className="text-stone-600">
          {c.code} · {period(c.startDate, c.endDate)}
        </p>
      </div>
      <div className="grid gap-3 rounded-xl bg-emerald-50 p-4 sm:grid-cols-2">
        <p>
          Tiền thuê mỗi tháng
          <strong className="block text-lg">{vnd(c.monthlyRent)}</strong>
        </p>
        <p>
          Cọc yêu cầu
          <strong className="block text-lg">{vnd(c.depositRequired)}</strong>
        </p>
        <p className="sm:col-span-2">
          {timing[c.rentTiming]} · Hạn ngày {c.paymentDueDay} ·{" "}
          {proration[c.rentProration]}
        </p>
      </div>
      {c.fees.map((f) => (
        <p key={"id" in f ? f.id : f.name}>
          <strong>{f.name}</strong> · {methods[f.billingMethod]} ·{" "}
          {f.quantity && f.quantity + " × "}
          {f.unitPrice} ₫/{f.unitLabel} · {timing[f.billingTiming]}
          {f.prorationPolicy !== "NOT_APPLICABLE" &&
            " · " + proration[f.prorationPolicy]}
          {"effectiveFrom" in f && (
            <span className="block text-xs text-stone-600">
              Hiệu lực {period(f.effectiveFrom, f.effectiveTo)}
            </span>
          )}
        </p>
      ))}
      {c.terms && <p className="whitespace-pre-wrap">{c.terms}</p>}
    </div>
  );
}
