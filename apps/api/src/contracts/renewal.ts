import { ConflictException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { CarryInput } from "@rent/shared";
import type { Tx } from "../properties/unit-store";
import { repairBlocker } from "../maintenance/responsibility";
import { book } from "./deposits.service";

type Link = {
  id: string;
  previousContractId: string | null;
  unitId: string;
  startDate: Date;
};
export async function previous(tx: Tx, owner: string, c: Link) {
  const id = c.previousContractId;
  if (!id) throw new ConflictException("Không phải hợp đồng gia hạn.");
  await tx.$queryRaw`SELECT id FROM "Contract" WHERE id=${id}::uuid FOR UPDATE`;
  const old = await tx.contract.findFirst({
    where: {
      id,
      createdById: owner,
      unitId: c.unitId,
      status: "ACTIVE",
      endDate: c.startDate,
      confirmedMoveOutDate: null,
      contractSettlementAsContract: null,
      actualMoveOutDate: null,
      actualMoveInDate: { lt: c.startDate },
    },
    select: { id: true, code: true },
  });
  if (!old)
    throw new ConflictException(
      "Hợp đồng trước không còn đủ điều kiện chuyển tiếp.",
    );
  const primary = await tx.contractMember.findFirst({
    where: {
      contractId: id,
      role: "PRIMARY",
      moveInDate: { lt: c.startDate },
      OR: [{ moveOutDate: null }, { moveOutDate: { gte: c.startDate } }],
    },
  });
  if (
    !primary ||
    !(await tx.contractMember.count({
      where: {
        contractId: c.id,
        role: "PRIMARY",
        residentId: primary.residentId,
        moveInDate: c.startDate,
      },
    }))
  )
    throw new ConflictException(
      "Gia hạn kèm cọc cần giữ đại diện cuối kỳ trước tại ngày chuyển tiếp.",
    );
  return old;
}

export async function carryForward(
  tx: Tx,
  owner: string,
  c: Link,
  input?: CarryInput,
) {
  const old = await previous(tx, owner, c);
  const blocker = await repairBlocker(tx, old.id);
  if (blocker) throw new ConflictException(blocker);
  const metered = await tx.contractService.findMany({
    where: {
      contractId: old.id,
      billingMethod: "METERED",
      effectiveFrom: { lt: c.startDate },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: c.startDate } }],
    },
    select: { category: true },
  });
  const boundary = new Date(
    c.startDate.toISOString().slice(0, 10) + "T00:00:00+07:00",
  );
  for (const type of new Set(metered.map((f) => f.category))) {
    if (type !== "WATER" && type !== "ELECTRICITY")
      throw new ConflictException("Loại đồng hồ không hợp lệ.");
    const closing = await tx.meterReading.findFirst({
      where: {
        contractId: old.id,
        status: "APPROVED",
        readingType: "MOVE_OUT",
        meter: { unitId: c.unitId, type },
        readingAt: { gte: boundary, lt: new Date(+boundary + 86400000) },
      },
    });
    if (!closing?.approvedValue)
      throw new ConflictException(
        "Chốt chỉ số trả phòng đúng ngày chuyển tiếp cho " +
          (type === "WATER" ? "nước." : "điện."),
      );
    if (
      await tx.contractService.count({
        where: {
          contractId: c.id,
          category: type,
          billingMethod: "METERED",
          effectiveFrom: c.startDate,
        },
      })
    ) {
      await tx.meterReading.create({
        data: {
          contractId: c.id,
          meterId: closing.meterId,
          readingType: "MOVE_IN",
          readingAt: closing.readingAt,
          submittedValue: closing.approvedValue,
          approvedValue: closing.approvedValue,
          submittedById: owner,
          approvedById: owner,
          status: "APPROVED",
          source: "LANDLORD",
          approvedAt: new Date(),
        },
      });
    }
  }
  const { balance } = await book(tx, owner, old.id);
  const { missing } = await book(tx, owner, c.id);
  if (!input || input.balance !== balance || input.missing !== missing)
    throw new ConflictException("Cần đối chiếu lại số dư cọc hai hợp đồng.");
  const excess = BigInt(balance) - BigInt(missing);
  if (excess > 0n && (!input.surplus || !input.agreement))
    throw new ConflictException(
      "Chọn cách xử lý cọc dư và ghi rõ thỏa thuận hoặc xác nhận hoàn.",
    );
  if (excess <= 0n && input.surplus)
    throw new ConflictException("Không có tiền cọc dư.");
  const common = {
    recordedById: owner,
    transactionDate: new Date(),
    reason: input.agreement ?? "Chuyển cọc khi gia hạn",
  };
  const refund = excess > 0n && input.surplus !== "KEEP" ? excess : 0n;
  const amount = BigInt(balance) - refund;
  if (refund > 0n)
    await tx.depositTransaction.create({
      data: {
        ...common,
        type: "REFUNDED",
        amount: String(refund),
        contractId: old.id,
        method: input.surplus === "BANK_TRANSFER" ? "BANK_TRANSFER" : "CASH",
      },
    });
  const transferKey = randomUUID();
  if (amount > 0n) {
    const pair = { ...common, transferKey, amount: String(amount) };
    await tx.depositTransaction.createMany({
      data: [
        {
          ...pair,
          type: "TRANSFER_OUT",
          contractId: old.id,
          relatedContractId: c.id,
        },
        {
          ...pair,
          type: "TRANSFER_IN",
          contractId: c.id,
          relatedContractId: old.id,
        },
      ],
    });
  }
  await tx.contract.update({
    where: { id: old.id, status: "ACTIVE" },
    data: { status: "ENDED", actualMoveOutDate: c.startDate },
  });
  await tx.auditLog.create({
    data: {
      actorId: owner,
      entityType: "Contract",
      entityId: old.id,
      action: "CONTRACT_RENEWED",
      reason: common.reason,
      afterData: {
        nextId: c.id,
        transferKey: amount > 0n ? transferKey : null,
        transferred: String(amount),
        refunded: String(refund),
      },
    },
  });
}
