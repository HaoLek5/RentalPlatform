import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@rent/database";
import type { DepositAction } from "@rent/shared";
import { Database } from "../database";
import type { Tx } from "../properties/unit-store";

const conflict = () =>
  new ConflictException(
    "Sổ cọc đã thay đổi hoặc giao dịch bị trùng. Hãy tải lại để đối chiếu.",
  );
export async function book(tx: Tx, owner: string, id: string, closed = false) {
  const c = await tx.contract.findFirst({
    where: {
      id,
      createdById: owner,
      unit: { property: { ownerId: owner } },
      status: {
        in: closed ? ["ENDED", "TERMINATED"] : ["SCHEDULED", "ACTIVE"],
      },
    },
    select: { depositRequired: true },
  });
  if (!c)
    throw new NotFoundException(
      "Không tìm thấy hợp đồng chờ bàn giao hoặc đang thuê.",
    );
  const rows = await tx.depositTransaction.findMany({
    where: { contractId: id },
    orderBy: [{ transactionDate: "desc" }, { id: "desc" }],
    select: {
      id: true,
      type: true,
      amount: true,
      transactionDate: true,
      referenceCode: true,
      reason: true,
      method: true,
      reversalOfId: true,
    },
  });
  const reversed = new Set(rows.map((r) => r.reversalOfId).filter(Boolean));
  let balance = 0n,
    received = 0n;
  for (const r of rows) {
    if (reversed.has(r.id) || r.type === "REVERSAL") continue;
    const value = BigInt(r.amount.toFixed());
    if (r.type === "RECEIVED" || r.type === "ADDITIONAL") {
      received += value;
      balance += value;
    } else if (r.type === "TRANSFER_IN") balance += value;
    else balance -= value;
  }
  const required = BigInt(c.depositRequired.toFixed());
  return {
    required: String(required),
    received: String(received),
    missing: String(balance < required ? required - balance : 0n),
    balance: String(balance),
    entries: rows.map((r) => ({
      id: r.id,
      type: r.type,
      amount: r.amount.toFixed(),
      date: r.transactionDate.toISOString(),
      method: r.method,
      reference: r.referenceCode,
      reason: r.reason,
      reversalOf: r.reversalOfId,
      reversed: reversed.has(r.id),
      canReverse:
        (r.type === "RECEIVED" || r.type === "ADDITIONAL") &&
        !reversed.has(r.id) &&
        BigInt(r.amount.toFixed()) <= balance,
    })),
  };
}

@Injectable()
export class DepositsService {
  constructor(private db: Database) {}
  get(owner: string, id: string) {
    return this.db.$transaction((tx) => book(tx, owner, id), {
      isolationLevel: "RepeatableRead",
    });
  }
  async post(owner: string, id: string, input: DepositAction) {
    try {
      return await this.db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "Contract" WHERE id=${id}::uuid AND "createdById"=${owner}::uuid FOR UPDATE`;
          const before = await book(tx, owner, id);
          const previous = before.entries.find((e) => e.id === input.key);
          if (previous) {
            const same =
              input.action === "RECEIVE"
                ? previous.type !== "REVERSAL" &&
                  previous.amount === input.amount &&
                  previous.method === input.method &&
                  previous.reference === (input.reference ?? null)
                : previous.reversalOf === input.target &&
                  previous.reason === input.reason;
            if (!same) throw conflict();
            return before;
          }
          if (input.revision !== before.entries.length) throw conflict();
          const common = {
            id: input.key,
            contractId: id,
            recordedById: owner,
            transactionDate: new Date(),
          };
          let data: Prisma.DepositTransactionUncheckedCreateInput;
          if (input.action === "RECEIVE") {
            if (BigInt(input.amount) > BigInt(before.missing))
              throw new ConflictException("Số tiền vượt phần cọc còn thiếu.");
            if (
              input.reference &&
              before.entries.some(
                (e) => !e.reversed && e.reference === input.reference,
              )
            )
              throw conflict();
            data = {
              ...common,
              type: before.received === "0" ? "RECEIVED" : "ADDITIONAL",
              amount: input.amount,
              method: input.method,
              referenceCode: input.reference,
            };
          } else {
            const target = before.entries.find((e) => e.id === input.target);
            if (!target?.canReverse)
              throw new ConflictException("Không thể đảo khoản thu này.");
            data = {
              ...common,
              type: "REVERSAL",
              amount: target.amount,
              reversalOfId: target.id,
              reason: input.reason,
            };
          }
          await tx.depositTransaction.create({ data });
          const after = await book(tx, owner, id);
          await tx.auditLog.create({
            data: {
              actorId: owner,
              action: "DEPOSIT_" + data.type,
              entityType: "DepositTransaction",
              entityId: input.key,
              reason: data.reason,
              beforeData: { contractId: id, balance: before.balance },
              afterData: {
                balance: after.balance,
                amount: String(data.amount),
                reversalOfId: data.reversalOfId ?? null,
              },
            },
          });
          return after;
        },
        { isolationLevel: "ReadCommitted" },
      );
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        ["P2002", "P2034"].includes(e.code)
      )
        throw conflict();
      throw e;
    }
  }
}
