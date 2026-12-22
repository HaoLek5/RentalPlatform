import type { Prisma } from "@rent/database";
import { leaseTerms, localDay, type OwnerLease } from "@rent/shared";
import { z } from "zod";
import { NotFoundException } from "@nestjs/common";

export const includeLease = {
  contractSettlementAsContract: { select: { handoverDate: true } },
  contractRentPeriodAsContract: { orderBy: { effectiveFrom: "asc" } },
  contractServiceAsContract: {
    orderBy: [{ name: "asc" }, { effectiveFrom: "asc" }],
  },
  contractMemberAsContract: {
    orderBy: [{ moveInDate: "asc" }, { id: "asc" }],
    include: {
      resident: {
        select: { ownerId: true, email: true, archivedAt: true },
      },
    },
  },
} satisfies Prisma.ContractInclude;
type Lease = Prisma.ContractGetPayload<{ include: typeof includeLease }>;
type Member = Lease["contractMemberAsContract"][number];
const date = (d: Date) => d.toISOString().slice(0, 10);
export const today = () => new Date(localDay());
export const current = (m: Member, day: Date) =>
  m.moveInDate <= day && (!m.moveOutDate || day < m.moveOutDate);
const name = z.object({ fullName: z.string() });
function stay(m: Member) {
  return {
    ...name.parse(m.residentSnapshot),
    role: m.role,
    moveInDate: date(m.moveInDate),
    moveOutDate: m.moveOutDate && date(m.moveOutDate),
  };
}
function common(c: Lease) {
  const room = z
    .object({
      propertyName: z.string(),
      unitCode: z.string(),
      address: z.string(),
    })
    .parse(c.unitSnapshot);
  return leaseTerms.parse({
    ...room,
    landlord: name.parse(c.landlordSnapshot).fullName,
    id: c.id,
    code: c.code,
    status: c.status,
    updatedAt: c.updatedAt.toISOString(),
    startDate: date(c.startDate),
    endDate: c.endDate && date(c.endDate),
    actualMoveInDate: c.actualMoveInDate && date(c.actualMoveInDate),
    checkout: c.contractSettlementAsContract
      ? {
          date: date(c.contractSettlementAsContract.handoverDate),
          confirmed: !!c.confirmedMoveOutDate,
        }
      : null,
    terms: c.terms,
    paymentDueDay: c.paymentDueDay,
    rentTiming: c.rentTiming,
    rentProration: c.rentProration,
    depositRequired: c.depositRequired.toFixed(),
    monthlyRent: c.contractRentPeriodAsContract[0]?.monthlyRent.toFixed(),
    fees: c.contractServiceAsContract.map((f) => ({
      id: f.id,
      effectiveFrom: date(f.effectiveFrom),
      effectiveTo: f.effectiveTo && date(f.effectiveTo),
      name: f.name,
      category: f.category,
      unitLabel: f.unitLabel,
      unitPrice: f.unitPrice.toFixed(),
      quantity: f.quantity?.toFixed() ?? null,
      prorationPolicy: f.prorationPolicy,
      billingMethod: f.billingMethod,
      billingTiming: f.billingTiming,
    })),
  });
}
export function ownerView(c: Lease, ownerId: string): OwnerLease {
  return {
    ...common(c),
    previousContractId: c.previousContractId,
    members: c.contractMemberAsContract.map((m) => {
      if (m.resident.ownerId !== ownerId) throw new NotFoundException();

      return {
        ...stay(m),
        id: m.id,
        email: m.resident.email,
        confirmationStatus: m.confirmationStatus,
      };
    }),
  };
}
