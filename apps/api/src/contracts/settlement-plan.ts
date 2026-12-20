import { ConflictException } from "@nestjs/common";
import type { SettlementView } from "@rent/shared";
import { select } from "../billing/billing.service";
import { compute, overlap, windowFor } from "../billing/calculate";
import { ledger, balances } from "../billing/ledger";
import { shift } from "../meters/usage-calculation";
import type { Tx } from "../properties/unit-store";
import { book } from "./deposits.service";
import { repairBlocker } from "../maintenance/responsibility";
import { availableRepairs } from "../maintenance/collection";
type Plan = SettlementView["plan"];
const month = (date: Date) => date.toISOString().slice(0, 7);
const positive = (n: bigint) => (n > 0n ? n : 0n);

export function withCost(plan: Plan, cost?: Plan["cost"]): Plan {
  const before = BigInt(plan.cost?.amount ?? 0);
  const delta = BigInt(cost?.amount ?? 0) - before;
  if (delta > BigInt(plan.returnDeposit))
    throw new ConflictException(
      "Chi phí vượt cọc còn lại. Ghi khoản phát sinh trên hóa đơn trước khi quyết toán.",
    );
  return {
    ...plan,
    cost,
    returnDeposit: String(BigInt(plan.returnDeposit) - delta),
    refund: String(BigInt(plan.refund) - delta),
  };
}

export async function planFor(tx: Tx, owner: string, id: string) {
  const rental = await tx.contract.findUniqueOrThrow({
    where: { id },
    select: { ...select, invoiceAsContract: false },
  });
  const c = { ...rental, invoiceAsContract: [] };
  const first = c.actualMoveInDate!,
    end = c.actualMoveOutDate!;
  const invoices = await tx.invoice.findMany({
    where: { contractId: id, issueStatus: { not: "VOID" } },
    include: { ...ledger, invoiceItemAsInvoice: true },
    orderBy: [{ billingPeriod: "asc" }, { id: "asc" }],
  });
  const blockers: string[] = [];
  const maintenance = await repairBlocker(tx, id);
  if (maintenance) blockers.push(maintenance);
  const deposit = (await book(tx, owner, id, true)).balance;
  let held = BigInt(deposit),
    outstanding = 0n,
    refund = 0n;
  const bills: Plan["bills"] = [];
  const periods = new Set(invoices.map((i) => month(i.billingPeriod)));
  // A postpaid service is collected one month after use, even after handover.
  for (
    let m = month(first);
    m < month(end) || (m === month(end) && end.getUTCDate() > 1);
    m = shift(m, 1)
  ) {
    const stay = overlap(windowFor(m), { start: +first, end: +end })!;
    const timings = new Set([c.rentTiming]);
    for (const f of c.contractServiceAsContract) {
      if (
        f.billingMethod !== "INCLUDED" &&
        overlap(stay, {
          start: +f.effectiveFrom,
          end: f.effectiveTo?.getTime() ?? Infinity,
        })
      )
        timings.add(f.billingTiming);
    }
    for (const timing of timings) {
      const due = timing === "PREPAID" ? m : shift(m, 1);
      if (!periods.has(due))
        blockers.push("Cần phát hành hóa đơn tháng " + due);
    }
  }
  for (const i of invoices) {
    const period = month(i.billingPeriod);
    const balance = balances(i);
    if (i.issueStatus !== "ISSUED" || i.type !== "PERIODIC")
      blockers.push("Kiểm tra hóa đơn " + i.code);
    if (balance.claims.some((a) => a.status === "PENDING"))
      blockers.push("Còn báo chuyển khoản chờ duyệt · " + i.code);
    // Reprice automatic lines only. Keep manual charges, extras and discounts intact.
    const auto = c.contractServiceAsContract.filter(
      (f) => !["METERED", "MANUAL"].includes(f.billingMethod),
    );
    const original = i.invoiceItemAsInvoice.filter(
      (l) => l.rentPeriodId || auto.some((f) => f.id === l.contractServiceId),
    );
    let credit = 0n;
    if (original.some((l) => l.periodEnd && l.periodEnd > end)) {
      const adjusted = compute(
        { ...c, invoiceAsContract: [], contractServiceAsContract: auto },
        { period, manual: [], extras: [] },
        new Map(),
      );
      if (
        adjusted.problems.some((p) => p !== "Không có khoản thu thuộc kỳ này.")
      )
        blockers.push(...adjusted.problems);
      credit =
        original.reduce((sum, l) => sum + BigInt(l.amount.toFixed()), 0n) -
        adjusted.lines.reduce((sum, l) => sum + BigInt(l.amount), 0n);
      if (credit < 0n) blockers.push("Cần đối chiếu bổ sung · " + i.code);
      credit = positive(credit);
      if (credit > BigInt(i.totalAmount.toFixed()))
        credit = BigInt(i.totalAmount.toFixed());
    }
    const net = BigInt(balance.remaining) - credit;
    const debt = positive(net),
      overpaid = positive(-net),
      offset = held < debt ? held : debt;
    held -= offset;
    outstanding += debt - offset;
    refund += overpaid;
    bills.push({
      id: i.id,
      code: i.code,
      period,
      credit: String(credit),
      debt: String(debt),
      offset: String(offset),
      refund: String(overpaid),
    });
  }
  const repairs = await availableRepairs(tx, id);
  const due = repairs.reduce((sum, r) => sum + BigInt(r.amount), 0n);
  if (due > held)
    blockers.push(
      "Cọc sau bù nợ không đủ trả bảo trì. Đưa khoản đã xác nhận vào hóa đơn trước khi quyết toán.",
    );
  else held -= due;
  const plan: Plan = {
    ...(repairs.length ? { repairs } : {}),
    bills,
    deposit,
    returnDeposit: String(held),
    refund: String(held + refund),
    outstanding: String(outstanding),
  };
  return { plan, blockers: [...new Set(blockers)], invoices };
}
