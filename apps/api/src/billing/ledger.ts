import { Prisma } from "@rent/database";
import { NotFoundException } from "@nestjs/common";
import { today } from "../contracts/lease-view";
import type { Tx } from "../properties/unit-store";

export const ledger = {
  paymentAllocationAsInvoice: {
    orderBy: { allocatedAt: "desc" },
    select: {
      amount: true,
      payment: {
        select: {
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
  i: Pick<Invoice, "totalAmount" | keyof typeof ledger>,
  tenant?: string,
) {
  const receipts = i.paymentAllocationAsInvoice
    .filter(
      (a) => a.payment.type === "RECEIPT" && a.payment.status === "CONFIRMED",
    )
    .map(({ amount, payment: p }) => ({
      code: p.code,
      method: p.method,
      amount: amount.toFixed(),
      reference: tenant ? null : p.transactionReference,
      paidAt: p.paidAt.toISOString(),
    }));
  const paid = receipts.reduce((sum, p) => sum + BigInt(p.amount), 0n);
  return {
    paid: String(paid),
    remaining: String(BigInt(i.totalAmount.toFixed()) - paid),
    receipts,
    claims: i.paymentClaimAsInvoice
      .filter((c) => !tenant || c.submittedById === tenant)
      .map((c) => ({
        id: c.id,
        status: c.status,
        amount: c.claimedAmount.toFixed(),
        reason: c.rejectionReason,
        submittedAt: c.createdAt.toISOString(),
        proof: !!c.proofMediaId,
      })),
  };
}
export async function tenantScope(tx: Tx, user: string, contractId: string) {
  const day = today();
  const member = await tx.contractMember.findFirst({
    where: {
      contractId,
      role: "PRIMARY",
      confirmedById: user,
      confirmationStatus: "CONFIRMED",
      resident: { userId: user },
      moveInDate: { lte: day },
      OR: [{ moveOutDate: null }, { moveOutDate: { gt: day } }],
      contract: { status: "ACTIVE", actualMoveInDate: { lte: day } },
    },
    select: {
      residentId: true,
      resident: { select: { ownerId: true } },
      contract: {
        select: {
          createdById: true,
          unit: { select: { property: { select: { ownerId: true } } } },
        },
      },
    },
  });
  if (
    !member ||
    member.resident.ownerId !== member.contract.unit.property.ownerId ||
    member.resident.ownerId !== member.contract.createdById ||
    user === member.contract.createdById
  )
    return null;
  return {
    contractId,
    createdById: member.resident.ownerId,
    issueStatus: "ISSUED",
    type: "PERIODIC",
    payerSnapshot: { path: ["id"], equals: member.residentId },
  } satisfies Prisma.InvoiceWhereInput;
}
export async function lockInvoice(tx: Tx, id: string) {
  const found = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM "Invoice" WHERE id=${id}::uuid FOR UPDATE`;
  if (!found.length) throw new NotFoundException("Không tìm thấy hóa đơn.");
}
