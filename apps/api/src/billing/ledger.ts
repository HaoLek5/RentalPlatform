import { Prisma } from "@rent/database";
import { NotFoundException } from "@nestjs/common";
import type { Tx } from "../properties/unit-store";

export const closing = {
  contractSettlementAsContract: {
    select: { settlementSnapshot: true, finalizedAt: true },
  },
} as const;
export const ledger = {
  contract: { select: closing },
  paymentAllocationAsInvoice: {
    orderBy: { allocatedAt: "desc" },
    select: {
      amount: true,
      payment: {
        select: {
          id: true,
          status: true,
          type: true,
          code: true,
          method: true,
          paidAt: true,
          transactionReference: true,
        },
      },
    },
  },
  paymentClaimAsInvoice: {
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      submittedById: true,
      claimedAmount: true,
      status: true,
      rejectionReason: true,
      createdAt: true,
      proofMediaId: true,
    },
  },
} satisfies Prisma.InvoiceInclude;
type Invoice = Prisma.InvoiceGetPayload<{ include: typeof ledger }>;
export function balances(
  i: Pick<Invoice, "id" | "totalAmount" | keyof typeof ledger>,
) {
  const receipts = i.paymentAllocationAsInvoice
    .filter(
      (a) => a.payment.type === "RECEIPT" && a.payment.status === "CONFIRMED",
    )
    .map(({ amount, payment: p }) => ({
      code: p.code,
      method: p.method,
      amount: amount.toFixed(),
      reference: p.transactionReference,
      paidAt: p.paidAt.toISOString(),
    }));
  const snapshot = i.contract.contractSettlementAsContract
    ?.settlementSnapshot as {
    appliedAt?: string;
    plan?: { bills: { id: string; credit: string }[] };
  } | null;
  const credit = snapshot?.appliedAt
    ? (snapshot.plan?.bills.find((b) => b.id === i.id)?.credit ?? "0")
    : "0";
  const refunded = i.paymentAllocationAsInvoice.reduce(
    (sum, a) =>
      a.payment.type === "REFUND" && a.payment.status === "CONFIRMED"
        ? sum + BigInt(a.amount.toFixed())
        : sum,
    0n,
  );
  const paid = receipts.reduce((sum, p) => sum + BigInt(p.amount), -refunded);
  return {
    applied: !!snapshot?.appliedAt,
    paid: String(paid),
    credit,
    refunded: String(refunded),
    remaining: String(BigInt(i.totalAmount.toFixed()) - BigInt(credit) - paid),
    receipts,
    claims: i.paymentClaimAsInvoice.map((c) => ({
      id: c.id,
      status: c.status,
      amount: c.claimedAmount.toFixed(),
      reason: c.rejectionReason,
      submittedAt: c.createdAt.toISOString(),
      proof: !!c.proofMediaId,
    })),
  };
}

export async function lockInvoice(tx: Tx, id: string) {
  const found = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM "Invoice" WHERE id=${id}::uuid FOR UPDATE`;
  if (!found.length) throw new NotFoundException("Không tìm thấy hóa đơn.");
}
