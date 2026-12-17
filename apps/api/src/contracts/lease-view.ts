import type { Prisma } from "@rent/database";
import {
  leaseTerms,
  localDay,
  type OwnerLease,
  type TenantLease,
} from "@rent/shared";
import { z } from "zod";
import { NotFoundException } from "@nestjs/common";
import type { Tx } from "../properties/unit-store";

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
        select: { ownerId: true, userId: true, email: true, archivedAt: true },
      },
      residentInvitationAsContractMember: {
        where: { status: "PENDING" },
        select: { expiresAt: true },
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
      const expiresAt = m.residentInvitationAsContractMember[0]?.expiresAt;
      return {
        ...stay(m),
        id: m.id,
        email: m.resident.email,
        confirmationStatus:
          expiresAt && expiresAt <= new Date()
            ? "EXPIRED"
            : m.confirmationStatus,
        expiresAt: expiresAt?.toISOString() ?? null,
      };
    }),
  };
}
export function tenantView(c: Lease, m: Member, day?: Date): TenantLease {
  return {
    ...common(c),
    ...(!day ? { checkout: null } : {}),
    self: stay(m),
    housemates:
      day && current(m, day) && m.role === "PRIMARY"
        ? c.contractMemberAsContract
            .filter((row) => row.id !== m.id && current(row, day))
            .map(stay)
        : [],
  };
}
export async function mine(tx: Tx, userId: string) {
  const day = today();
  const matches = {
    confirmedById: userId,
    confirmationStatus: "CONFIRMED",
    resident: { userId },
    moveInDate: { lte: day },
    OR: [{ moveOutDate: null }, { moveOutDate: { gt: day } }],
  } as const;
  const rows = await tx.contract.findMany({
    where: {
      status: "ACTIVE",
      actualMoveInDate: { lte: day },
      contractMemberAsContract: { some: { ...matches, OR: [...matches.OR] } },
    },
    include: {
      ...includeLease,
      unit: { select: { property: { select: { ownerId: true } } } },
    },
  });
  return rows.flatMap((c) =>
    c.contractMemberAsContract
      .filter(
        (m) =>
          m.resident.ownerId === c.unit.property.ownerId &&
          m.resident.userId === userId &&
          m.confirmedById === userId &&
          m.confirmationStatus === "CONFIRMED" &&
          current(m, day),
      )
      .map((m) => tenantView(c, m, day)),
  );
}
