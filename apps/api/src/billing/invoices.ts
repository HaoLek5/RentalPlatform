import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  Injectable,
  NotFoundException,
  ConflictException,
  HttpException,
} from "@nestjs/common";
import { Prisma } from "@rent/database";
import {
  billLine,
  previewInput,
  type DraftBatch,
  type BillLine,
} from "@rent/shared";
import { Database } from "../database";
import { property, type Tx } from "../properties/unit-store";
import { preview } from "./billing.service";
import { markRepair } from "../maintenance/collection";
import { recipient } from "./banks";
import { debtTotals, debtStatus, localDay } from "@rent/shared";
import { closing, ledger, balances, tenantScope, lockInvoice } from "./ledger";

const include = {
  ...ledger,
  invoiceItemAsInvoice: { orderBy: { sortOrder: "asc" } },
  contract: {
    select: { ...closing, code: true, unit: { select: { code: true } } },
  },
} satisfies Prisma.InvoiceInclude;
type Stored = Prisma.InvoiceGetPayload<{ include: typeof include }>;
const day = (date: Date) => date.toISOString().slice(0, 10);
function linesOf(i: Stored) {
  return i.invoiceItemAsInvoice.map((l) =>
    billLine.parse({
      ...l,
      quantity: l.quantity.toFixed(),
      unitPrice: l.unitPrice.toFixed(),
      amount: l.amount.toFixed(),
      periodStart: day(l.periodStart!),
      periodEnd: day(l.periodEnd!),
      maintenanceRequestId: l.maintenanceRequestId ?? undefined,
      rentPeriodId: l.rentPeriodId ?? undefined,
      contractServiceId: l.contractServiceId ?? undefined,
      startReadingId: l.startReadingId ?? undefined,
      endReadingId: l.endReadingId ?? undefined,
    }),
  );
}
function restore(period: string, lines: BillLine[]) {
  return previewInput.parse({
    period,
    repairIds: lines.flatMap((l) =>
      l.maintenanceRequestId ? [l.maintenanceRequestId] : [],
    ),
    manual: lines
      .filter((l) => l.calculationSnapshot.basis === "MANUAL")
      .map((l) => ({ feeId: l.contractServiceId, amount: l.unitPrice })),
    extras: lines
      .filter((l) => l.type === "SURCHARGE" || l.type === "DISCOUNT")
      .map((l) => ({ name: l.name, type: l.type, amount: l.unitPrice })),
  });
}
const scope = (owner: string) => ({
  createdById: owner,
  type: "PERIODIC" as const,
  contract: { unit: { property: { ownerId: owner } } },
});
async function audit(
  tx: Tx,
  actorId: string,
  entityId: string,
  status: string,
  reason?: string,
) {
  await tx.auditLog.create({
    data: {
      actorId,
      entityId,
      entityType: "Invoice",
      action: "INVOICE_" + status,
      afterData: { status },
      reason,
    },
  });
}
function conflict(e: unknown) {
  if (
    e instanceof Prisma.PrismaClientKnownRequestError &&
    (["P2002", "P2034"].includes(e.code) ||
      (e.code === "P2010" && ["40001", "40P01"].includes(String(e.meta?.code))))
  )
    return new ConflictException(
      "Kỳ đã có hóa đơn hoặc dữ liệu vừa thay đổi. Hãy tải lại.",
    );
  return e;
}
@Injectable()
export class Invoices {
  constructor(private db: Database) {}
  async debts(owner: string) {
    return this.db.$transaction(
      async (tx) => {
        const asOf = localDay();
        const invoices = await tx.invoice.findMany({
          where: { ...scope(owner), issueStatus: "ISSUED" },
          select: {
            ...ledger,
            id: true,
            code: true,
            totalAmount: true,
            billingPeriod: true,
            dueDate: true,
            payerSnapshot: true,
            contractId: true,
            contract: {
              select: {
                ...closing,
                code: true,
                unit: {
                  select: {
                    id: true,
                    code: true,
                    property: { select: { id: true, name: true } },
                  },
                },
              },
            },
          },
          orderBy: [{ dueDate: "asc" }, { code: "asc" }],
        });
        const rows = invoices.map((i) => {
          const { unit } = i.contract;
          const payments = balances(i);
          const pending = payments.claims.reduce(
            (sum, c) => (c.status === "PENDING" ? sum + BigInt(c.amount) : sum),
            0n,
          );
          return {
            id: i.id,
            code: i.code,
            period: day(i.billingPeriod).slice(0, 7),
            dueDate: day(i.dueDate),
            totalAmount: String(
              BigInt(i.totalAmount.toFixed()) - BigInt(payments.credit),
            ),
            propertyId: unit.property.id,
            propertyName: unit.property.name,
            unitId: unit.id,
            room: unit.code,
            contractId: i.contractId,
            contractCode: i.contract.code,
            payer:
              (i.payerSnapshot as { fullName?: string } | null)?.fullName ??
              null,
            payments,
            status: debtStatus(payments.remaining, day(i.dueDate), asOf),
            pending: String(pending),
          };
        });
        return { asOf, rows, totals: debtTotals(rows) };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  async history(user: string) {
    return this.db.$transaction(
      async (tx) => {
        const members = await tx.contractMember.findMany({
          where: {
            role: "PRIMARY",
            confirmationStatus: "CONFIRMED",
            confirmedById: user,
            resident: { userId: user },
            contract: {
              status: { in: ["ENDED", "TERMINATED"] },
              actualMoveInDate: { not: null },
            },
          },
          select: {
            contractId: true,
            residentId: true,
            resident: { select: { ownerId: true } },
          },
        });
        if (!members.length) return [];
        const rows = await tx.invoice.findMany({
          where: {
            issueStatus: "ISSUED",
            OR: members.map((m) => ({
              ...scope(m.resident.ownerId),
              contractId: m.contractId,
              payerSnapshot: { path: ["id"], equals: m.residentId },
            })),
          },
          include,
          orderBy: { billingPeriod: "desc" },
        });
        return this.views(rows, user).map((row) => ({
          ...row,
          bank: null,
          paymentReference: null,
        }));
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  async list(owner: string, propertyId: string, period: string) {
    await property(this.db, owner, propertyId);
    const rows = await this.db.invoice.findMany({
      where: {
        ...scope(owner),
        billingPeriod: new Date(period + "-01"),
        contract: { unit: { propertyId, property: { ownerId: owner } } },
      },
      include,
      orderBy: { createdAt: "desc" },
    });
    return this.views(rows);
  }
  async tenant(user: string, contractId: string) {
    return this.db.$transaction(
      async (tx) => {
        const where = await tenantScope(tx, user, contractId);
        if (!where) return [];
        const rows = await tx.invoice.findMany({
          where,
          include,
          orderBy: { billingPeriod: "desc" },
        });
        return this.views(rows, user);
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  private views(rows: Stored[], tenant?: string) {
    return rows.map((i) => {
      const place = i.propertySnapshot as {
        room?: string;
        contractCode?: string;
        name?: string;
        addressLine?: string;
      } | null;
      return {
        id: i.id,
        period: day(i.billingPeriod).slice(0, 7),
        code: i.code,
        status: i.issueStatus,
        payments: balances(i, tenant),
        room: place?.room ?? i.contract.unit.code,
        contractCode: place?.contractCode ?? i.contract.code,
        propertyName: place?.name ?? null,
        address: place?.addressLine ?? null,
        issuedAt: i.issuedAt?.toISOString() ?? null,
        paymentReference:
          i.issueStatus === "ISSUED" ? i.paymentReference : null,
        bank: i.issueStatus === "ISSUED" ? i.bankSnapshot : null,
        dueDate: day(i.dueDate),
        totalAmount: i.totalAmount.toFixed(),
        lines: linesOf(i),
        voidReason: i.voidReason,
        payer:
          (i.payerSnapshot as { fullName?: string } | null)?.fullName ?? null,
      };
    });
  }
  async drafts(
    owner: string,
    propertyId: string,
    { period, rows }: DraftBatch,
  ) {
    await property(this.db, owner, propertyId);
    const results = [];
    for (const { contractId, ...input } of rows) {
      try {
        const code = await this.db.$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT id FROM "ContractSettlement" WHERE "contractId"=${contractId}::uuid FOR UPDATE`;
            const found = await tx.contract.findFirst({
              where: {
                id: contractId,
                createdById: owner,
                unit: { propertyId },
              },
              select: { id: true, ...closing },
            });
            if (
              (
                found?.contractSettlementAsContract?.settlementSnapshot as {
                  appliedAt?: string;
                } | null
              )?.appliedAt
            )
              throw new ConflictException("Đã quyết toán hợp đồng.");
            if (!found)
              throw new NotFoundException("Hợp đồng không thuộc khu đã chọn.");
            const bill = await preview(tx, owner, contractId, {
              period,
              ...input,
            });
            if (bill.totalAmount === null)
              throw new ConflictException(bill.problems.join(" "));
            const invoice = await tx.invoice.create({
              data: {
                contractId,
                createdById: owner,
                type: "PERIODIC",
                code:
                  "HD-" +
                  period.replace("-", "") +
                  "-" +
                  randomUUID().slice(0, 12).replace("-", "").toUpperCase(),
                billingPeriod: new Date(period + "-01"),
                dueDate: new Date(bill.dueDate),
                subtotal: bill.subtotal,
                discountTotal: bill.discountTotal,
                totalAmount: bill.totalAmount,
                invoiceItemAsInvoice: {
                  create: bill.lines.map((l, sortOrder) => ({
                    ...l,
                    periodStart: new Date(l.periodStart),
                    periodEnd: new Date(l.periodEnd),
                    sortOrder,
                    calculationSnapshot: JSON.parse(
                      JSON.stringify(l.calculationSnapshot),
                    ),
                  })),
                },
              },
            });
            await audit(tx, owner, invoice.id, "DRAFT");
            return invoice.code;
          },
          { isolationLevel: "Serializable" },
        );
        results.push({ contractId, code });
      } catch (err) {
        const e = conflict(err);
        if (!(e instanceof HttpException)) throw e;
        results.push({ contractId, error: e.message });
      }
    }
    return results;
  }
  async change(
    owner: string,
    id: string,
    reason?: string,
    expected: string | null = null,
  ) {
    return this.db
      .$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "ContractSettlement" WHERE "contractId"=(SELECT "contractId" FROM "Invoice" WHERE id=${id}::uuid) FOR UPDATE`;
          if (reason) await lockInvoice(tx, id);
          const i = await tx.invoice.findFirst({
            where: { id, ...scope(owner) },
            include: {
              ...include,
              _count: {
                select: {
                  paymentAllocationAsInvoice: true,
                  paymentClaimAsInvoice: true,
                  invoiceAsAdjustmentOf: true,
                  depositTransactionAsRelatedInvoice: true,
                },
              },
            },
          });
          if (!i) throw new NotFoundException("Không tìm thấy hóa đơn.");
          if (
            (
              i.contract.contractSettlementAsContract?.settlementSnapshot as {
                appliedAt?: string;
              } | null
            )?.appliedAt ||
            i.issueStatus === "VOID" ||
            (!reason && i.issueStatus !== "DRAFT")
          )
            throw new ConflictException("Trạng thái hóa đơn đã thay đổi.");
          if (Object.values(i._count).some(Boolean))
            throw new ConflictException(
              "Hóa đơn đã có giao dịch, yêu cầu thanh toán hoặc điều chỉnh.",
            );
          let data: Prisma.InvoiceUpdateInput;
          if (reason)
            data = {
              issueStatus: "VOID",
              voidReason: reason,
              voidedAt: new Date(),
            };
          else {
            const lines = linesOf(i);
            const bill = await preview(
              tx,
              owner,
              i.contractId,
              restore(day(i.billingPeriod).slice(0, 7), lines),
              id,
            );
            const clean = (v: unknown) => JSON.parse(JSON.stringify(v));
            if (
              bill.totalAmount !== i.totalAmount.toFixed() ||
              bill.subtotal !== i.subtotal.toFixed() ||
              bill.discountTotal !== i.discountTotal.toFixed() ||
              bill.dueDate !== day(i.dueDate) ||
              !isDeepStrictEqual(clean(lines), clean(bill.lines))
            )
              throw new ConflictException(
                "Dữ liệu đã thay đổi. Kiểm tra lại, hủy nháp và tạo lại trước khi phát hành.",
              );
            const contract = await tx.contract.findUniqueOrThrow({
              where: { id: i.contractId },
              select: {
                unit: {
                  select: {
                    code: true,
                    property: {
                      select: {
                        id: true,
                        name: true,
                        addressLine: true,
                        provinceCode: true,
                        wardCode: true,
                      },
                    },
                  },
                },
                contractMemberAsContract: {
                  where: {
                    role: "PRIMARY",
                    moveInDate: {
                      lte: new Date(
                        Date.UTC(
                          i.billingPeriod.getUTCFullYear(),
                          i.billingPeriod.getUTCMonth() + 1,
                          0,
                        ),
                      ),
                    },
                  },
                  orderBy: { moveInDate: "desc" },
                  take: 1,
                  select: {
                    resident: { select: { id: true, fullName: true } },
                  },
                },
              },
            });
            const payer = contract.contractMemberAsContract[0]?.resident;
            if (!payer)
              throw new ConflictException("Thiếu người đại diện hợp đồng.");
            data = {
              issueStatus: "ISSUED",
              ...(await recipient(
                tx,
                owner,
                contract.unit.property.id,
                expected,
                i.code,
              )),
              issuedAt: new Date(),
              payerSnapshot: payer,
              propertySnapshot: {
                ...contract.unit.property,
                room: contract.unit.code,
                contractCode: i.contract.code,
              },
            };
          }
          if (!reason || i.issueStatus === "ISSUED") {
            for (const line of i.invoiceItemAsInvoice) {
              if (line.maintenanceRequestId)
                await markRepair(
                  tx,
                  owner,
                  i.contractId,
                  line.maintenanceRequestId,
                  line.amount.toFixed(),
                  reason ? "CONFIRMED" : "BILLED",
                );
            }
          }
          const updated = await tx.invoice.update({
            where: { id, issueStatus: i.issueStatus },
            data,
            select: { id: true, issueStatus: true },
          });
          await audit(tx, owner, id, updated.issueStatus, reason);
          return updated;
        },
        { isolationLevel: "Serializable" },
      )
      .catch((e) => {
        throw conflict(e);
      });
  }
}
