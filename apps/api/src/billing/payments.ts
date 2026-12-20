import { randomUUID } from "node:crypto";
import {
  Injectable,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import { Prisma } from "@rent/database";
import type { DecisionInput, ReceiptInput } from "@rent/shared";
import { Database } from "../database";
import { ImageStore, encodePhoto } from "../properties/assets/image-store";
import type { Tx } from "../properties/unit-store";
import { closing, balances, ledger, lockInvoice, tenantScope } from "./ledger";

export const reverseFields = {
  id: true,
  code: true,
  paidAt: true,
  note: true,
  amount: true,
  type: true,
  status: true,
  method: true,
  paymentClaimId: true,
  depositTransactionId: true,
  paymentAsRefundOf: { select: { id: true }, take: 1 },
  paymentAllocationAsPayment: {
    select: {
      invoiceId: true,
      amount: true,
      invoice: { select: { issueStatus: true, type: true } },
    },
  },
} as const;
type Candidate = Prisma.PaymentGetPayload<{
  select: typeof reverseFields & { contract: { select: typeof closing } };
}>;
export function canReverse(p: Candidate) {
  const settlement = p.contract.contractSettlementAsContract;
  const allocation = p.paymentAllocationAsPayment[0];
  return (
    !settlement?.finalizedAt &&
    !(settlement?.settlementSnapshot as { appliedAt?: string } | null)
      ?.appliedAt &&
    p.status === "CONFIRMED" &&
    p.type === "RECEIPT" &&
    p.method !== "DEPOSIT_OFFSET" &&
    !p.paymentClaimId &&
    !p.depositTransactionId &&
    !p.paymentAsRefundOf.length &&
    p.paymentAllocationAsPayment.length === 1 &&
    !!allocation &&
    allocation.invoice.type === "PERIODIC" &&
    allocation.invoice.issueStatus === "ISSUED" &&
    allocation.amount.equals(p.amount)
  );
}
const missing = () =>
  new NotFoundException("Không tìm thấy hóa đơn hoặc yêu cầu phù hợp.");
const duplicate = () =>
  new ConflictException(
    "Giao dịch đã tồn tại hoặc dữ liệu đã thay đổi. Hãy tải lại để kiểm tra.",
  );
async function invoice(tx: Tx, id: string, actor: string, tenant = false) {
  await lockInvoice(tx, id);
  const row = await tx.invoice.findFirst({
    where: {
      id,
      type: "PERIODIC",
      issueStatus: "ISSUED",
      ...(!tenant
        ? {
            createdById: actor,
            contract: { unit: { property: { ownerId: actor } } },
          }
        : {}),
    },
    include: ledger,
  });
  if (!row) throw missing();
  if (row.contract.contractSettlementAsContract?.finalizedAt)
    throw new ConflictException("Hợp đồng đã thanh lý.");
  if (tenant) {
    const scope = await tenantScope(tx, actor, row.contractId);
    if (
      !scope ||
      !(await tx.invoice.findFirst({
        where: { id, ...scope },
        select: { id: true },
      }))
    )
      throw missing();
  }
  return row;
}
type Bill = Awaited<ReturnType<typeof invoice>>;
function check(i: Bill, amount: string) {
  if (BigInt(amount) > BigInt(balances(i).remaining))
    throw new ConflictException("Số tiền vượt số còn phải thu.");
}
async function audit(
  tx: Tx,
  actorId: string,
  invoiceId: string,
  action: string,
  entityId: string,
  reason?: string,
) {
  await tx.invoice.update({
    where: { id: invoiceId },
    data: { updatedAt: new Date() },
  });
  await tx.auditLog.create({
    data: {
      actorId,
      entityType: action.startsWith("CLAIM") ? "PaymentClaim" : "Payment",
      action,
      entityId,
      reason,
      afterData: { invoiceId },
    },
  });
}
async function record(
  tx: Tx,
  i: Bill,
  owner: string,
  input: ReceiptInput,
  claim?: { id: string; submittedById: string },
) {
  const key = claim
    ? "claim:" + claim.id
    : "receipt:" + owner + ":" + input.key;
  const ref = input.method === "BANK_TRANSFER" ? input.reference : null;
  const previous = await tx.payment.findUnique({
    where: { idempotencyKey: key },
    include: { paymentAllocationAsPayment: true },
  });
  if (previous) {
    if (
      previous.paymentAllocationAsPayment[0]?.invoiceId !== i.id ||
      previous.amount.toFixed() !== input.amount ||
      previous.method !== input.method ||
      previous.transactionReference !== ref ||
      previous.note !== (input.reason ?? null) ||
      previous.status !== "CONFIRMED"
    )
      throw duplicate();
    return { code: previous.code };
  }
  if (balances(i).applied && !input.reason)
    throw new ConflictException("Cần lý do thu bổ sung sau quyết toán.");
  check(i, input.amount);
  if (ref && !i.bankAccountId)
    throw new ConflictException("Hóa đơn chưa có tài khoản nhận tiền.");
  if (!claim && i.paymentClaimAsInvoice.some((c) => c.status === "PENDING"))
    throw new ConflictException(
      "Cần xử lý báo chuyển khoản đang chờ trước khi thu trực tiếp.",
    );
  const now = new Date();
  const payment = await tx.payment.create({
    data: {
      code: "PT-" + randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase(),
      contractId: i.contractId,
      confirmedById: owner,
      idempotencyKey: key,
      paidAt: now,
      type: "RECEIPT",
      amount: input.amount,
      method: input.method,
      bankAccountId: ref ? i.bankAccountId : null,
      transactionReference: ref,
      paymentClaimId: claim?.id,
      note: input.reason,
      paidByUserId: claim?.submittedById,
      paymentAllocationAsPayment: {
        create: {
          amount: input.amount,
          invoiceId: i.id,
          allocatedAt: now,
          allocatedById: owner,
        },
      },
    },
  });
  await audit(tx, owner, i.id, "PAYMENT_CONFIRMED", payment.id, input.reason);
  return { code: payment.code };
}
@Injectable()
export class Payments {
  constructor(
    private db: Database,
    private images: ImageStore,
  ) {}
  private async run<T>(work: (tx: Tx) => Promise<T>) {
    try {
      return await this.db.$transaction(work, {
        isolationLevel: "ReadCommitted",
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        ["P2002", "P2034"].includes(e.code)
      )
        throw duplicate();
      throw e;
    }
  }
  reverse(owner: string, id: string, reason: string) {
    return this.run(async (tx) => {
      const where = {
        id,
        contract: { unit: { property: { ownerId: owner } } },
      };
      const first = await tx.payment.findFirst({
        where,
        select: {
          paymentAllocationAsPayment: { select: { invoiceId: true }, take: 1 },
        },
      });
      const invoiceId = first?.paymentAllocationAsPayment[0]?.invoiceId;
      if (!invoiceId) throw missing();
      const i = await invoice(tx, invoiceId, owner);
      const p = await tx.payment.findFirst({
        where,
        select: { ...reverseFields, contract: { select: closing } },
      });
      if (
        !p ||
        !canReverse(p) ||
        p.paymentAllocationAsPayment[0]?.invoiceId !== i.id
      )
        throw new ConflictException(
          "Phiếu đã đảo, đã hoàn, thuộc quyết toán hoặc không phải khoản thu trực tiếp.",
        );
      const now = new Date();
      await tx.payment.update({
        where: { id, status: "CONFIRMED" },
        data: { status: "REVERSED" },
      });
      const reversal = await tx.payment.create({
        data: {
          type: "REVERSAL",
          code: "DT-" + randomUUID().slice(0, 18).toUpperCase(),
          reversalOfId: id,
          amount: p.amount,
          method: p.method,
          contractId: i.contractId,
          confirmedById: owner,
          paidAt: now,
          note: reason,
          idempotencyKey: "reverse:" + id,
          paymentAllocationAsPayment: {
            create: {
              invoiceId,
              amount: p.amount,
              allocatedAt: now,
              allocatedById: owner,
            },
          },
        },
      });
      await audit(tx, owner, i.id, "PAYMENT_REVERSED", reversal.id, reason);
      return { code: reversal.code };
    });
  }
  receive(owner: string, id: string, input: ReceiptInput) {
    return this.run(async (tx) =>
      record(tx, await invoice(tx, id, owner), owner, input),
    );
  }
  async submit(user: string, id: string, amount: string, file?: Buffer) {
    const photo = file ? await encodePhoto(file) : null;
    const key = randomUUID() + ".webp";
    if (photo) await this.images.put(key, photo.data);
    try {
      return await this.run(async (tx) => {
        const i = await invoice(tx, id, user, true);
        if (
          !i.bankAccountId ||
          i.paymentClaimAsInvoice.some((c) => c.status === "PENDING")
        )
          throw new ConflictException(
            "Thiếu tài khoản nhận hoặc đã có báo chuyển khoản chờ duyệt.",
          );
        check(i, amount);
        const asset = photo
          ? await tx.mediaAsset.create({
              data: {
                storageKey: key,
                uploaderId: user,
                mimeType: "image/webp",
                sizeBytes: BigInt(photo.data.length),
                width: photo.info.width,
                height: photo.info.height,
                visibility: "PRIVATE",
              },
            })
          : null;
        const claim = await tx.paymentClaim.create({
          data: {
            invoiceId: id,
            submittedById: user,
            claimedAmount: amount,
            proofMediaId: asset?.id,
          },
        });
        await audit(tx, user, id, "CLAIM_SUBMIT", claim.id);
        return { id: claim.id };
      });
    } catch (e) {
      if (photo) await this.images.remove(key);
      throw e;
    }
  }
  review(owner: string, id: string, claimId: string, input: DecisionInput) {
    return this.run(async (tx) => {
      const i = await invoice(tx, id, owner);
      await tx.$queryRaw`SELECT id FROM "PaymentClaim" WHERE id=${claimId}::uuid AND "invoiceId"=${id}::uuid FOR UPDATE`;
      const c = i.paymentClaimAsInvoice.find((c) => c.id === claimId);
      if (!c) throw missing();
      if (c.status !== "PENDING") throw duplicate();
      const approved = input.action === "APPROVE";
      const reason = input.action === "REJECT" ? input.reason : undefined;
      await tx.paymentClaim.update({
        where: { id: c.id, status: "PENDING" },
        data: {
          status: approved ? "APPROVED" : "REJECTED",
          reviewedAt: new Date(),
          reviewedById: owner,
          rejectionReason: reason,
        },
      });
      await audit(
        tx,
        owner,
        id,
        approved ? "CLAIM_APPROVED" : "CLAIM_REJECTED",
        c.id,
        reason,
      );
      if (input.action === "APPROVE")
        return record(
          tx,
          i,
          owner,
          {
            method: "BANK_TRANSFER",
            amount: c.claimedAmount.toFixed(),
            reference: input.reference,
            reason: input.reason,
            key: c.id,
          },
          c,
        );
      return { id: c.id };
    });
  }
  async proof(user: string, id: string) {
    const claim = await this.db.paymentClaim.findFirst({
      where: {
        id,
        invoice: {
          issueStatus: "ISSUED",
          createdById: user,
          contract: { unit: { property: { ownerId: user } } },
        },
        proofMedia: { deletedAt: null, visibility: "PRIVATE" },
      },
      select: {
        submittedById: true,
        proofMedia: { select: { storageKey: true, uploaderId: true } },
      },
    });
    if (
      !claim?.proofMedia ||
      claim.submittedById !== claim.proofMedia.uploaderId
    )
      throw missing();
    return this.images.get(claim.proofMedia.storageKey);
  }
}
