import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@rent/database";
import type { CheckoutInput } from "@rent/shared";
import { Database } from "../database";
import { nextTime, version, type Tx } from "../properties/unit-store";
import { repairBlocker } from "../maintenance/responsibility";
import { locked } from "./lease.service";
import { today } from "./lease-view";
import { book } from "./deposits.service";

const missing = () => new NotFoundException("Không tìm thấy hợp đồng phù hợp.");
const conflict = (message: string) => new ConflictException(message);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const startVN = (date: Date) => new Date(iso(date) + "T00:00:00+07:00");

async function checkReadings(tx: Tx, contractId: string, date: Date) {
  const from = startVN(date),
    until = new Date(+from + 86400000);
  if (
    await tx.meterReading.count({
      where: {
        contractId,
        OR: [
          { status: "PENDING" },
          { status: "APPROVED", readingAt: { gte: until } },
        ],
      },
    })
  )
    throw conflict(
      "Kiểm tra chỉ số đang chờ duyệt hoặc ghi sau ngày bàn giao.",
    );
  const fees = await tx.contractService.findMany({
    where: {
      contractId,
      billingMethod: "METERED",
      effectiveFrom: { lt: date },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: date } }],
    },
    select: { category: true },
  });
  for (const type of new Set(fees.map((f) => f.category))) {
    if (type !== "WATER" && type !== "ELECTRICITY")
      throw conflict("Loại đồng hồ không hợp lệ.");
    const end = await tx.meterReading.findFirst({
      where: {
        contractId,
        readingType: "MOVE_OUT",
        status: "APPROVED",
        approvedValue: { not: null },
        meter: { type },
        readingAt: { gte: from, lt: until },
      },
    });
    if (!end)
      throw conflict(
        "Cần chốt chỉ số trả phòng đúng ngày cho " +
          (type === "WATER" ? "nước." : "điện."),
      );
  }
}

@Injectable()
export class CheckoutService {
  constructor(private db: Database) {}
  async list(owner: string) {
    const rows = await this.db.contractSettlement.findMany({
      where: {
        handedOverAt: { not: null },
        contract: {
          createdById: owner,
          unit: { property: { ownerId: owner } },
        },
      },
      include: {
        contract: {
          select: {
            code: true,
            terminationReason: true,
            unit: {
              select: { code: true, property: { select: { name: true } } },
            },
          },
        },
      },
      orderBy: { handedOverAt: "desc" },
    });
    return rows.map((r) => ({
      id: r.contractId,
      code: r.contract.code,
      property: r.contract.unit.property.name,
      room: r.contract.unit.code,
      date: iso(r.handoverDate),
      reason: r.contract.terminationReason,
      inspection: r.inspectionNote,
      status: r.status,
      finalizedAt: r.finalizedAt?.toISOString() ?? null,
      deposit:
        (r.settlementSnapshot as { deposit?: string } | null)?.deposit ?? "0",
    }));
  }
  async change(actor: string, id: string, input: CheckoutInput) {
    try {
      return await this.db.$transaction(async (tx) => {
        const day = today();
        const link = await tx.contract.findFirst({
          where: { id, status: "ACTIVE", actualMoveOutDate: null },
          select: { createdById: true },
        });
        if (!link) throw missing();
        const owner = link.createdById;
        const isOwner = actor === owner;
        const { c } = await locked(tx, owner, id);
        if (c.status !== "ACTIVE" || !c.actualMoveInDate || c.actualMoveOutDate)
          throw missing();
        const representative = await tx.contractMember.findFirst({
          where: {
            contractId: id,
            role: "PRIMARY",
            confirmationStatus: "CONFIRMED",
            moveInDate: { lte: day },
            OR: [{ moveOutDate: null }, { moveOutDate: { gt: day } }],
            resident: { ownerId: owner },
          },
          select: {
            confirmedById: true,
            resident: { select: { userId: true } },
          },
        });
        const tenant =
          representative?.confirmedById === representative?.resident.userId
            ? representative?.confirmedById
            : null;
        if (!isOwner && actor !== tenant) throw missing();
        if (
          input.action === "REQUEST"
            ? isOwner
            : !isOwner && input.action !== "CANCEL"
        )
          throw missing();
        version(c.updatedAt, input.updatedAt);
        const draft = await tx.contractSettlement.findUnique({
          where: { contractId: id },
        });
        if (
          draft &&
          (draft.status !== "DRAFT" ||
            draft.handedOverAt ||
            draft.finalInvoiceId)
        )
          throw conflict("Hồ sơ đã chuyển sang quyết toán.");
        const updatedAt = nextTime(c.updatedAt);
        const data: Prisma.ContractUpdateInput = { updatedAt };
        const date =
          "date" in input ? new Date(input.date) : draft?.handoverDate;
        if (!date) throw conflict("Chưa có lịch trả phòng.");
        const at = startVN(date);
        const end = c.endDate;
        if (date <= c.actualMoveInDate || (end && date > end))
          throw conflict(
            "Ngày trả phải sau ngày nhận và không vượt ngày kết thúc hợp đồng.",
          );
        if (input.action === "REQUEST" && date < day)
          throw conflict("Không thể đề nghị ngày đã qua.");
        const reason = "reason" in input ? input.reason : undefined;
        if (
          input.action !== "CANCEL" &&
          (await tx.contract.count({
            where: {
              previousContractId: id,
              status: { notIn: ["DRAFT", "CANCELLED"] },
            },
          }))
        )
          throw conflict(
            "Đã xác lập hợp đồng gia hạn. Hãy dùng luồng chuyển tiếp.",
          );
        if (input.action === "HANDOVER") {
          if (
            !draft ||
            !c.confirmedMoveOutDate ||
            +date !== +c.confirmedMoveOutDate ||
            date > day
          )
            throw conflict("Cần lịch đã xác nhận và đã đến ngày bàn giao.");
          const blocker = await repairBlocker(tx, id);
          if (blocker) throw conflict(blocker);
          await checkReadings(tx, id, date);
          const { balance } = await book(tx, owner, id);
          await tx.contractSettlement.update({
            where: { contractId: id },
            data: {
              inspectionNote: input.inspection,
              handedOverAt: new Date(),
              settlementSnapshot: { deposit: balance, handedOverBy: owner },
            },
          });
          data.status = end && +date === +end ? "ENDED" : "TERMINATED";
          data.actualMoveOutDate = date;
          data.terminationReason = input.reason;
        } else if (input.action === "CANCEL") {
          if (
            !draft ||
            (!isOwner &&
              (c.confirmedMoveOutDate || draft.createdById !== actor))
          )
            throw conflict("Không thể rút lịch đã xác nhận.");
          if (c.confirmedMoveOutDate) {
            if (
              await tx.meterReading.count({
                where: {
                  contractId: id,
                  status: "APPROVED",
                  readingType: "MOVE_OUT",
                },
              })
            )
              throw conflict("Đã chốt chỉ số trả phòng, không thể hủy lịch.");
            if (
              await tx.contract.count({
                where: {
                  unitId: c.unitId,
                  status: "SCHEDULED",
                  ...(end ? { startDate: { lt: end } } : {}),
                },
              })
            )
              throw conflict("Hủy lịch sẽ trùng với hợp đồng đã xác lập.");
          }
          await tx.contractSettlement.delete({ where: { contractId: id } });
          data.confirmedMoveOutDate = null;
          if (c.confirmedMoveOutDate) {
            const paused = await tx.listing.updateMany({
              where: {
                unitId: c.unitId,
                status: "PUBLISHED",
                ...(end ? { availableFrom: { lt: end } } : {}),
              },
              data: { status: "PAUSED" },
            });
            if (paused.count)
              await tx.auditLog.create({
                data: {
                  actorId: actor,
                  entityId: c.unitId,
                  entityType: "Unit",
                  action: "LISTING_PAUSE_CHECKOUT_CANCEL",
                  afterData: { contractId: c.id },
                },
              });
          }
        } else {
          if (c.confirmedMoveOutDate)
            throw conflict("Cần hủy lịch cũ trước khi đổi ngày.");
          if (
            draft &&
            (input.action === "REQUEST" || +draft.handoverDate !== +date)
          )
            throw conflict("Hãy rút hoặc từ chối đề nghị trước khi đổi ngày.");
          if (input.action === "CONFIRM") {
            if (
              await tx.meterReading.count({
                where: {
                  contractId: id,
                  status: "APPROVED",
                  readingType: "MOVE_OUT",
                  OR: [
                    { readingAt: { lt: at } },
                    { readingAt: { gte: new Date(+at + 86400000) } },
                  ],
                },
              })
            )
              throw conflict("Ngày đề nghị khác mốc đồng hồ trả phòng.");
            data.confirmedMoveOutDate = date;
          }
          if (!draft)
            await tx.contractSettlement.create({
              data: { contractId: id, handoverDate: date, createdById: actor },
            });
        }
        await tx.contract.update({ where: { id }, data });
        await tx.auditLog.create({
          data: {
            entityType: "Contract",
            entityId: id,
            actorId: actor,
            action: "MOVE_OUT_" + input.action,
            reason,
            afterData: { date: iso(date), status: data.status ?? c.status },
          },
        });
        const recipient = isOwner ? tenant : owner;
        if (recipient)
          await tx.notification.create({
            data: {
              userId: recipient,
              type: "MOVE_OUT",
              title: {
                REQUEST: "Đề nghị trả phòng",
                CONFIRM: "Đã xác nhận lịch trả phòng",
                CANCEL: "Đã hủy lịch trả phòng",
                HANDOVER: "Đã bàn giao trả phòng",
              }[input.action],
              message:
                c.code +
                " · " +
                iso(date) +
                (input.action === "CANCEL" ? " · " + reason : ""),
              data: { contractId: id },
              deduplicationKey:
                "checkout:" + id + ":" + updatedAt.toISOString(),
            },
          });
        return { id, updatedAt: updatedAt.toISOString() };
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        ["P2002", "P2004", "P2034"].includes(e.code)
      )
        throw conflict("Lịch thuê đã thay đổi. Vui lòng tải lại.");
      throw e;
    }
  }
}
