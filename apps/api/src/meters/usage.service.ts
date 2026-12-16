import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";
import { Prisma } from "@rent/database";
import {
  monthVN,
  type usageConfirmation,
  type UsageRow,
  type Utility,
} from "@rent/shared";
import type { z } from "zod";
import { Database } from "../database";
import { property, log, type Tx } from "../properties/unit-store";
import { shift, usageFor } from "./usage-calculation";
import { periodDate } from "./reading-sheet";

const action = "USAGE_SPIKE_CONFIRMED";
const billedPoint = { select: { readingAt: true, meterId: true } };
const midnight = (month: string) => new Date(month + "-01T00:00:00+07:00");
export async function collect(
  tx: Tx,
  owner: string,
  propertyId: string,
  period: string,
  only?: string,
  lock = false,
  excludeDraft?: string,
) {
  if (period > monthVN())
    throw new BadRequestException("Không thể tổng hợp kỳ tương lai.");
  await property(tx, owner, propertyId, lock);
  const first = periodDate(period),
    next = periodDate(shift(period, 1));
  const contracts = await tx.contract.findMany({
    where: {
      id: only,
      createdById: owner,
      unit: { propertyId },
      status: { in: ["ACTIVE", "ENDED", "TERMINATED"] },
      actualMoveInDate: { lt: next },
      OR: [{ actualMoveOutDate: null }, { actualMoveOutDate: { gt: first } }],
    },
    select: {
      id: true,
      code: true,
      unitId: true,
      actualMoveInDate: true,
      actualMoveOutDate: true,
      unit: { select: { code: true } },
      contractServiceAsContract: {
        where: {
          billingMethod: "METERED",
          category: { in: ["WATER", "ELECTRICITY"] },
        },
        select: {
          id: true,
          category: true,
          effectiveFrom: true,
          effectiveTo: true,
          unitPrice: true,
        },
      },
      meterReadingAsContract: {
        where: {
          status: { in: ["APPROVED", "PENDING"] },
          readingAt: {
            gte: midnight(shift(period, -4)),
            lt: new Date(+midnight(shift(period, 1)) + 86400000),
          },
        },
        select: {
          id: true,
          meterId: true,
          readingAt: true,
          readingType: true,
          billingPeriod: true,
          status: true,
          approvedValue: true,
          meter: { select: { type: true, unitId: true, serialNumber: true } },
          meterEventAsFinalReading: {
            select: {
              initialReadingId: true,
              oldMeterId: true,
              newMeterId: true,
            },
          },
        },
      },
      invoiceAsContract: {
        where: {
          issueStatus: { not: "VOID" },
          ...(excludeDraft ? { id: { not: excludeDraft } } : {}),
        },
        select: {
          invoiceItemAsInvoice: {
            where: { startReadingId: { not: null } },
            select: {
              startReadingId: true,
              endReadingId: true,
              startReading: billedPoint,
              endReading: billedPoint,
            },
          },
        },
      },
    },
  });
  const rows: UsageRow[] = [];
  for (const c of contracts) {
    for (const type of ["ELECTRICITY", "WATER"] as const) {
      const fees = c.contractServiceAsContract.filter(
        (f) => f.category === type,
      );
      if (
        !fees.some(
          (f) =>
            f.effectiveFrom < next && (!f.effectiveTo || f.effectiveTo > first),
        )
      )
        continue;
      const points = c.meterReadingAsContract.filter(
        (r) => r.meter.type === type,
      );
      rows.push(
        usageFor(
          {
            contractId: c.id,
            room: c.unit.code,
            code: c.code,
            unitId: c.unitId,
            moveIn: c.actualMoveInDate!,
            moveOut: c.actualMoveOutDate,
            type,
            points,
            fees,
            billed: c.invoiceAsContract.flatMap((i) => i.invoiceItemAsInvoice),
          },
          period,
        ),
      );
    }
  }
  const alerts = rows.filter((r) => r.spike);
  if (alerts.length) {
    const records = await tx.auditLog.findMany({
      where: {
        action,
        actorId: owner,
        entityType: "Contract",
        entityId: { in: alerts.map((r) => r.contractId) },
        afterData: { path: ["period"], equals: period },
      },
      select: { afterData: true },
    });
    const accepted = new Set(
      records.map((r) => (r.afterData as { revision: string }).revision),
    );
    for (const r of alerts)
      if (accepted.has(r.revision) && !r.problems.length) {
        r.confirmed = true;
        r.status = "READY";
      }
  }
  return rows.sort(
    (a, b) =>
      a.room.localeCompare(b.room, "vi", { numeric: true }) ||
      a.code.localeCompare(b.code),
  );
}
@Injectable()
export class UsageService {
  constructor(private db: Database) {}
  report(owner: string, propertyId: string, period: string) {
    return this.db.$transaction(
      async (tx) => {
        const rows = await collect(tx, owner, propertyId, period);
        const total = (type: Utility) =>
          rows
            .filter((r) => r.type === type && r.status === "READY")
            .reduce((n, r) => n.plus(r.quantity!), new Prisma.Decimal(0))
            .toFixed();
        return {
          rows,
          period,
          electricity: total("ELECTRICITY"),
          water: total("WATER"),
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  confirm(
    owner: string,
    propertyId: string,
    input: z.infer<typeof usageConfirmation>,
  ) {
    return this.db.$transaction(async (tx) => {
      const rows = await collect(
        tx,
        owner,
        propertyId,
        input.period,
        input.contractId,
        true,
      );
      const row = rows.find((r) => r.type === input.type);
      if (!row || row.status !== "REVIEW" || row.revision !== input.revision)
        throw new ConflictException(
          "Dữ liệu đã thay đổi hoặc không cần xác nhận. Hãy tải lại.",
        );
      await log(
        tx,
        owner,
        row.contractId,
        action,
        { ...input, quantity: row.quantity, average: row.average },
        "Contract",
      );
      return { confirmed: true };
    });
  }
}
