import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@rent/database";
import { monthVN, type PreviewInput, type UsageRow } from "@rent/shared";
import { Database } from "../database";
import { property, type Tx } from "../properties/unit-store";
import { collect } from "../meters/usage.service";
import { shift } from "../meters/usage-calculation";
import { compute, windowFor, overlap } from "./calculate";
import { availableRepairs, selectedRepairs } from "../maintenance/collection";

export const select = {
  id: true,
  code: true,
  actualMoveInDate: true,
  actualMoveOutDate: true,
  confirmedMoveOutDate: true,
  endDate: true,
  status: true,
  rentTiming: true,
  paymentDueDay: true,
  rentProration: true,
  unit: { select: { code: true, propertyId: true } },
  contractRentPeriodAsContract: { orderBy: { effectiveFrom: "asc" } },
  contractMemberAsContract: {
    select: { residentId: true, moveInDate: true, moveOutDate: true },
  },
  contractServiceAsContract: {
    orderBy: [{ name: "asc" }, { effectiveFrom: "asc" }, { id: "asc" }],
  },
  invoiceAsContract: {
    where: { issueStatus: { not: "VOID" } },
    select: {
      type: true,
      billingPeriod: true,
      invoiceItemAsInvoice: {
        select: {
          type: true,
          contractServiceId: true,
          rentPeriodId: true,
          periodStart: true,
          periodEnd: true,
        },
      },
    },
  },
} satisfies Prisma.ContractSelect;
export type Rental = Prisma.ContractGetPayload<{ select: typeof select }>;
function eligible(owner: string, month: string) {
  const w = windowFor(month);
  return {
    createdById: owner,
    status: { in: ["ACTIVE", "ENDED", "TERMINATED"] },
    actualMoveInDate: { lt: new Date(w.end) },
    OR: [
      { actualMoveOutDate: null },
      { actualMoveOutDate: { gt: new Date(shift(month, -1) + "-01") } },
    ],
  } satisfies Prisma.ContractWhereInput;
}

export async function preview(
  tx: Tx,
  owner: string,
  id: string,
  input: PreviewInput,
  excludeDraft?: string,
) {
  if (new Set(input.manual.map((f) => f.feeId)).size !== input.manual.length)
    throw new BadRequestException("Trùng phí nhập tay.");
  const c = await tx.contract.findFirst({
    where: {
      ...eligible(owner, input.period),
      id,
      unit: { property: { ownerId: owner } },
    },
    select: {
      ...select,
      invoiceAsContract: {
        ...select.invoiceAsContract,
        where: {
          ...select.invoiceAsContract.where,
          ...(excludeDraft ? { id: { not: excludeDraft } } : {}),
        },
      },
    },
  });
  if (!c)
    throw new NotFoundException(
      "Không tìm thấy hợp đồng đã nhận phòng trong kỳ này.",
    );
  const usage = new Map<string, UsageRow[]>();
  for (const fee of c.contractServiceAsContract) {
    if (fee.billingMethod !== "METERED") continue;
    const month =
      fee.billingTiming === "PREPAID" ? input.period : shift(input.period, -1);
    if (
      usage.has(month) ||
      month > monthVN() ||
      !overlap(windowFor(month), {
        start: +fee.effectiveFrom,
        end: fee.effectiveTo?.getTime() ?? Infinity,
      })
    )
      continue;
    usage.set(
      month,
      await collect(
        tx,
        owner,
        c.unit.propertyId,
        month,
        c.id,
        false,
        excludeDraft,
      ),
    );
  }
  const repairs = await availableRepairs(tx, id, excludeDraft);
  return {
    ...compute(
      c,
      input,
      usage,
      selectedRepairs(repairs, input.repairIds ?? []),
    ),
    repairs,
  };
}

@Injectable()
export class BillingService {
  constructor(private db: Database) {}
  targets(owner: string, propertyId: string, month: string) {
    return this.db.$transaction(
      async (tx) => {
        await property(tx, owner, propertyId);
        const rows = await tx.contract.findMany({
          where: { ...eligible(owner, month), unit: { propertyId } },
          select: { id: true, code: true, unit: { select: { code: true } } },
          orderBy: [{ unit: { code: "asc" } }, { startDate: "asc" }],
        });
        return rows.map((c) => ({ id: c.id, code: c.code, room: c.unit.code }));
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  run(owner: string, id: string, input: PreviewInput) {
    return this.db.$transaction((tx) => preview(tx, owner, id, input), {
      isolationLevel: "RepeatableRead",
    });
  }
}
