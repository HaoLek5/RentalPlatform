import { randomUUID } from "node:crypto";
import { ConflictException } from "@nestjs/common";
import type { SettlementInput } from "@rent/shared";
import type { Tx } from "../properties/unit-store";
import type { planFor } from "./settlement-plan";
import { markRepair } from "../maintenance/collection";

export async function postSettlement(
  tx: Tx,
  contractId: string,
  owner: string,
  { plan, invoices }: Awaited<ReturnType<typeof planFor>>,
  refund: Extract<SettlementInput, { action: "APPLY" }>["refund"],
) {
  if ((plan.refund !== "0") !== !!refund)
    throw new ConflictException("Cần xác nhận đúng khoản đã hoàn thực tế.");
  const now = new Date();
  const base = { contractId, recordedById: owner, transactionDate: now };
  for (const b of plan.bills) {
    const payment = (amount: string) => ({
      contractId,
      confirmedById: owner,
      paidAt: now,
      amount,
      code: "QT-" + randomUUID().slice(0, 16),
      paymentAllocationAsPayment: {
        create: {
          amount,
          invoiceId: b.id,
          allocatedAt: now,
          allocatedById: owner,
        },
      },
    });
    if (b.offset !== "0") {
      const entry = await tx.depositTransaction.create({
        data: {
          ...base,
          type: "DEDUCTED",
          method: "DEPOSIT_OFFSET",
          amount: b.offset,
          relatedInvoiceId: b.id,
          reason: "Bù trừ " + b.code,
        },
      });
      await tx.payment.create({
        data: {
          ...payment(b.offset),
          type: "RECEIPT",
          method: "DEPOSIT_OFFSET",
          depositTransactionId: entry.id,
          idempotencyKey: "offset:" + b.id,
        },
      });
    }
    if (b.refund !== "0" && refund) {
      let left = BigInt(b.refund);
      const source = invoices.find((i) => i.id === b.id)!;
      for (const a of source.paymentAllocationAsInvoice) {
        if (!left) break;
        if (
          a.payment.status !== "CONFIRMED" ||
          a.payment.type !== "RECEIPT" ||
          a.payment.method === "DEPOSIT_OFFSET"
        )
          continue;
        const available = BigInt(a.amount.toFixed()),
          part = left < available ? left : available;
        await tx.payment.create({
          data: {
            ...payment(String(part)),
            type: "REFUND",
            method: refund.method,
            refundOfId: a.payment.id,
            idempotencyKey: "refund:" + b.id + ":" + a.payment.id,
          },
        });
        left -= part;
      }
      if (left)
        throw new ConflictException("Không thể đối chiếu phiếu thu gốc.");
    }
  }
  for (const repair of plan.repairs ?? []) {
    await markRepair(
      tx,
      owner,
      contractId,
      repair.id,
      repair.amount,
      "DEDUCTED_FROM_DEPOSIT",
    );
    await tx.depositTransaction.create({
      data: {
        ...base,
        type: "DEDUCTED",
        amount: repair.amount,
        reason: repair.name,
        maintenanceRequestId: repair.id,
      },
    });
  }
  if (plan.cost)
    await tx.depositTransaction.create({
      data: {
        ...base,
        type: "DEDUCTED",
        amount: plan.cost.amount,
        reason: plan.cost.reason,
        referenceCode: plan.cost.evidence,
      },
    });
  if (refund && plan.returnDeposit !== "0")
    await tx.depositTransaction.create({
      data: {
        ...base,
        type: "REFUNDED",
        amount: plan.returnDeposit,
        reason: "Hoàn cọc khi trả phòng",
        method: refund.method,
        referenceCode: refund.reference,
      },
    });
}
