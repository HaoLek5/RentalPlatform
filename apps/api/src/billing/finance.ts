import { NotFoundException } from "@nestjs/common";
import { financeReport, localDay, type FinanceReport } from "@rent/shared";

import type { Tx } from "../properties/unit-store";
import { issuedDebts } from "./invoices";
import { canReverse, reverseFields } from "./payments";
import { closing } from "./ledger";

const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
const details = {
  code: true,
  unit: { select: { code: true, property: { select: { name: true } } } },
} as const;
function room(c: {
  code: string;
  unit: { code: string; property: { name: string } };
}) {
  return {
    contract: c.code,
    unit: c.unit.code,
    property: c.unit.property.name,
  };
}
export async function finance(
  tx: Tx,
  ownerId: string,
  { period, propertyId }: { period: string; propertyId?: string },
) {
  const asOf = localDay();
  const properties = await tx.property.findMany({
    where: { ownerId },
    select: { id: true, name: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  if (propertyId && !properties.some((p) => p.id === propertyId))
    throw new NotFoundException("Không tìm thấy khu trọ.");
  const start = new Date(period + "-01T00:00:00+07:00");
  const month = new Date(period + "-01");
  month.setUTCMonth(month.getUTCMonth() + 1);
  const range = { gte: start, lt: new Date(+month - 7 * 3600000) };
  const contract = { unit: { propertyId, property: { ownerId } } };
  const { rows, totals } = await issuedDebts(
    tx,
    ownerId,
    asOf,
    propertyId,
    new Date(period + "-01"),
  );
  const bills = rows.map((r) => ({
    code: r.code,
    unit: r.room,
    contract: r.contractCode,
    property: r.propertyName,
    total: r.totalAmount,
    remaining: r.payments.remaining,
  }));
  const payments = await tx.payment.findMany({
    where: { contract, paidAt: range },
    select: {
      ...reverseFields,
      contract: { select: { ...details, ...closing } },
      reversalOf: { select: { code: true } },
      paymentAsReversalOf: { select: { note: true } },
    },
    orderBy: [{ paidAt: "desc" }, { id: "asc" }],
  });
  let cash = 0n,
    deposits = 0n,
    returned = 0n,
    offset = 0n;
  const entries = payments.map((p) => {
    const amount = BigInt(p.amount.toFixed());
    const value =
      p.status === "REVERSED" ||
      p.type === "REVERSAL" ||
      p.method === "DEPOSIT_OFFSET"
        ? 0n
        : p.type === "REFUND"
          ? -amount
          : amount;
    cash += value;
    const kind =
      p.type === "REVERSAL"
        ? "Đảo " + p.reversalOf?.code
        : p.status === "REVERSED"
          ? "Đã đảo"
          : p.type === "REFUND"
            ? "Hoàn tiền"
            : p.method === "DEPOSIT_OFFSET"
              ? "Bù cọc"
              : p.method === "CASH"
                ? "Tiền mặt"
                : "Chuyển khoản";
    return {
      ...room(p.contract),
      amount: String(amount),
      id: p.id,
      code: p.code,
      date: day.format(p.paidAt),
      value: String(value),
      kind,
      reason: p.paymentAsReversalOf?.note ?? p.note ?? "",
      canReverse: canReverse(p),
    };
  });
  const ledger = await tx.depositTransaction.findMany({
    where: {
      contract,
      transactionDate: range,
      type: { in: ["RECEIVED", "ADDITIONAL", "REFUNDED", "DEDUCTED"] },
      depositTransactionAsReversalOf: null,
    },
    select: {
      type: true,
      transactionDate: true,
      amount: true,
      contract: { select: details },
    },
    orderBy: [{ transactionDate: "desc" }, { id: "asc" }],
  });
  const depositEntries = ledger.map((d) => {
    const amount = BigInt(d.amount.toFixed());
    if (d.type === "REFUNDED") returned += amount;
    else if (d.type === "DEDUCTED") offset += amount;
    else deposits += amount;
    return {
      ...room(d.contract),
      date: day.format(d.transactionDate),
      kind:
        d.type === "REFUNDED"
          ? "Hoàn cọc"
          : d.type === "DEDUCTED"
            ? "Khấu trừ"
            : "Thu cọc",
      value: String(amount),
    };
  });
  return financeReport.parse({
    asOf,
    period,
    properties,
    revenue: totals.total,
    remaining: totals.remaining,
    cash: String(cash),
    deposits: String(deposits),
    returned: String(returned),
    offset: String(offset),
    bills,
    entries,
    depositEntries,
  });
}

export async function spreadsheet(r: FinanceReport, propertyId?: string) {
  const { Workbook } = await import("exceljs");
  const book = new Workbook();
  const money = (s: string) => (s.replace("-", "").length > 15 ? s : Number(s));
  function sheet(name: string, headers: string[], rows: (string | number)[][]) {
    const ws = book.addWorksheet(name, {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    ws.columns = headers.map((header) => ({ header, width: 26 }));
    ws.addRows(rows);
    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).eachCell(
      (cell) =>
        (cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FF065F46" },
        }),
    );
    ws.eachRow((row) =>
      row.eachCell((cell) => {
        if (typeof cell.value === "number") cell.numFmt = "#,##0";
      }),
    );
  }
  sheet(
    "Tổng hợp",
    ["Chỉ số", "Giá trị"],
    [
      ["Tháng", r.period],
      ["Ngày đối chiếu", r.asOf],
      ["Khu", r.properties.find((p) => p.id === propertyId)?.name ?? "Tất cả"],
      ["Doanh thu kỳ", money(r.revenue)],
      ["Còn nợ kỳ", money(r.remaining)],
      ["Thực thu ròng", money(r.cash)],
      ["Thu cọc", money(r.deposits)],
      ["Hoàn cọc", money(r.returned)],
      ["Khấu trừ cọc", money(r.offset)],
    ],
  );
  const cols = ["Khu", "Phòng", "Hợp đồng"];
  sheet(
    "Hóa đơn",
    [...cols, "Mã", "Doanh thu", "Còn nợ"],
    r.bills.map((b) => [
      b.property,
      b.unit,
      b.contract,
      b.code,
      money(b.total),
      money(b.remaining),
    ]),
  );
  sheet(
    "Thanh toán",
    [...cols, "Ngày", "Phiếu", "Loại", "Số tiền", "Thực thu", "Lý do"],
    r.entries.map((e) => [
      e.property,
      e.unit,
      e.contract,
      e.date,
      e.code,
      e.kind,
      money(e.amount),
      money(e.value),
      e.reason,
    ]),
  );
  sheet(
    "Tiền cọc",
    [...cols, "Ngày", "Loại", "Số tiền"],
    r.depositEntries.map((d) => [
      d.property,
      d.unit,
      d.contract,
      d.date,
      d.kind,
      money(d.value),
    ]),
  );
  return Buffer.from(await book.xlsx.writeBuffer());
}
