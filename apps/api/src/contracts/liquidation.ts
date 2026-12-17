import { NotFoundException } from "@nestjs/common";
import type { SettlementView } from "@rent/shared";
import { balances, ledger } from "../billing/ledger";
import type { Tx } from "../properties/unit-store";
import { book } from "./deposits.service";
const day = (d: Date) => d.toISOString().slice(0, 10);
const label = (value: unknown, key: string) => {
  const text = (value as Record<string, unknown> | null)?.[key];
  return typeof text === "string" ? text : "";
};

// Read the current ledgers, not the debt recorded when the deposit was applied.
export async function liquidation(
  tx: Tx,
  owner: string,
  id: string,
  end: Date,
  plan: SettlementView["plan"],
  blockers: string[],
) {
  const c = await tx.contract.findUniqueOrThrow({
    where: { id },
    select: {
      actualMoveInDate: true,
      landlordSnapshot: true,
      unitSnapshot: true,
      terminationReason: true,
      contractSettlementAsContract: { select: { inspectionNote: true } },
      contractMemberAsContract: {
        where: {
          role: "PRIMARY",
          moveInDate: { lt: end },
          OR: [{ moveOutDate: null }, { moveOutDate: { gte: end } }],
        },
        select: { residentSnapshot: true },
      },
    },
  });
  if (!c.actualMoveInDate)
    throw new NotFoundException("Thiếu ngày nhận phòng.");
  const invoices = await tx.invoice.findMany({
    where: { contractId: id, issueStatus: { not: "VOID" } },
    include: ledger,
  });
  const expected = new Set(plan.bills.map((b) => b.id));
  if (
    expected.size !== invoices.length ||
    invoices.some((i) => !expected.has(i.id) || i.issueStatus !== "ISSUED")
  )
    blockers.push("Danh sách hóa đơn khác với quyết toán đã ghi sổ.");
  let debt = 0n;
  for (const invoice of invoices) {
    const { remaining, claims } = balances(invoice);
    if (BigInt(remaining) < 0n)
      blockers.push("Cần đối chiếu thu thừa · " + invoice.code);
    else debt += BigInt(remaining);
    if (claims.some((c) => c.status === "PENDING"))
      blockers.push("Có báo chuyển khoản chờ duyệt · " + invoice.code);
  }
  if (debt > 0n) blockers.push("Cần thu hết công nợ trước khi thanh lý.");
  const { balance } = await book(tx, owner, id, true);
  if (balance !== "0") blockers.push("Cần xử lý hết số dư cọc.");
  return {
    landlord: label(c.landlordSnapshot, "fullName"),
    representative: label(
      c.contractMemberAsContract[0]?.residentSnapshot,
      "fullName",
    ),
    property: label(c.unitSnapshot, "propertyName"),
    room: label(c.unitSnapshot, "unitCode"),
    address: label(c.unitSnapshot, "address"),
    start: day(c.actualMoveInDate),
    end: day(end),
    inspection: c.contractSettlementAsContract?.inspectionNote ?? "",
    reason: c.terminationReason ?? "",
    debt: String(debt),
    balance,
    finalizedAt: null,
  };
}
