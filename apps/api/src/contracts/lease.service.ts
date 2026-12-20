import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@rent/database";
import { validateDraft, type CarryInput } from "@rent/shared";
import { previous, carryForward } from "./renewal";
import { book } from "./deposits.service";
import { closeViewings } from "../appointments/notices";
import { Database } from "../database";
import {
  unit,
  version,
  log,
  nextTime,
  type Tx,
} from "../properties/unit-store";
import { read } from "./contracts.service";
import { checkLinks } from "../services/catalog";
import { includeLease, ownerView, today, mine } from "./lease-view";

export async function locked(tx: Tx, ownerId: string, id: string) {
  const where = { id, createdById: ownerId, unit: { property: { ownerId } } };
  const link = await tx.contract.findFirst({ where, select: { unitId: true } });
  if (!link) throw new NotFoundException("Không tìm thấy hợp đồng.");
  const room = await unit(tx, ownerId, link.unitId, true);
  await tx.$queryRaw`SELECT id FROM "Contract" WHERE id=${id}::uuid FOR UPDATE`;
  const c = await tx.contract.findFirstOrThrow({ where });
  return { ...room, c };
}
@Injectable()
export class LeaseService {
  constructor(private db: Database) {}
  list(ownerId: string) {
    return this.db.$transaction(
      async (tx) => {
        const rows = await tx.contract.findMany({
          where: {
            createdById: ownerId,
            unit: { property: { ownerId } },
            status: { in: ["SCHEDULED", "ACTIVE"] },
          },
          include: includeLease,
          orderBy: { updatedAt: "desc" },
        });
        return rows.map((c) => ownerView(c, ownerId));
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  tenancy(userId: string) {
    return this.db.$transaction((tx) => mine(tx, userId), {
      isolationLevel: "RepeatableRead",
    });
  }
  carryPreview(owner: string, id: string) {
    return this.db.$transaction(async (tx) => {
      const { c } = await locked(tx, owner, id);
      if (c.status !== "SCHEDULED")
        throw new ConflictException("Hợp đồng không ở trạng thái chờ.");
      const old = await previous(tx, owner, c);
      const { balance } = await book(tx, owner, old.id);
      const { missing } = await book(tx, owner, id);
      return { balance, missing, code: old.code };
    });
  }
  transition(
    ownerId: string,
    id: string,
    updatedAt: string,
    moveIn?: string,
    carry?: CarryInput,
  ) {
    return this.db.$transaction(
      async (tx) => {
        const { parent, view, c } = await locked(tx, ownerId, id);
        version(c.updatedAt, updatedAt);
        if (parent.status !== "ACTIVE" || view.status !== "READY")
          throw new ConflictException("Khu trọ hoặc phòng không sẵn sàng.");
        const day = today(),
          now = new Date(),
          actual = moveIn ? new Date(moveIn) : null;
        if (c.status !== (actual ? "SCHEDULED" : "DRAFT"))
          throw new ConflictException("Trạng thái hợp đồng đã thay đổi.");
        if (c.endDate && c.endDate <= day)
          throw new ConflictException("Kỳ thuê đã kết thúc.");
        if (actual && (actual < c.startDate || actual > day))
          throw new ConflictException(
            "Ngày nhận phải từ ngày bắt đầu thuê đến hôm nay.",
          );
        if (c.previousContractId) {
          if (actual) {
            if (+actual !== +c.startDate)
              throw new ConflictException(
                "Ngày chuyển tiếp phải đúng ngày kết thúc kỳ trước.",
              );
            await carryForward(tx, ownerId, c, carry);
          } else await previous(tx, ownerId, c);
        } else if (carry)
          throw new ConflictException("Không có hợp đồng trước để chuyển cọc.");
        const history = await tx.contract.findMany({
          where: {
            unitId: c.unitId,
            id: { not: id },
            status: { in: ["ACTIVE", "SCHEDULED", "ENDED", "TERMINATED"] },
          },
          select: {
            startDate: true,
            endDate: true,
            actualMoveInDate: true,
            actualMoveOutDate: true,
            confirmedMoveOutDate: true,
            status: true,
          },
        });
        for (const h of history) {
          if (actual && h.status === "ACTIVE")
            throw new ConflictException("Khách cũ chưa bàn giao lại phòng.");
          const past = h.status === "ENDED" || h.status === "TERMINATED";
          const start = past
            ? (h.actualMoveInDate ?? h.startDate)
            : h.startDate;
          const end =
            h.actualMoveOutDate ?? h.confirmedMoveOutDate ?? h.endDate;
          if ((!c.endDate || start < c.endDate) && (!end || c.startDate < end))
            throw new ConflictException(
              "Kỳ thuê trùng lịch hoặc lịch sử bàn giao của phòng.",
            );
        }
        const members = await tx.contractMember.findMany({
          where: { contractId: id },
        });
        const ids = [...new Set(members.map((m) => m.residentId))];
        if (!ids.length) throw new ConflictException("Thiếu thành viên.");
        const profiles = await tx.$queryRaw<
          {
            id: string;
            fullName: string;
            email: string | null;
            phone: string | null;
          }[]
        >`SELECT id,"fullName",email,phone FROM "Resident" WHERE "ownerId"=${ownerId}::uuid AND "archivedAt" IS NULL AND id IN (${Prisma.join(ids.map((v) => Prisma.sql`${v}::uuid`))}) ORDER BY id FOR UPDATE`;
        if (profiles.length !== ids.length)
          throw new ConflictException(
            "Có hồ sơ đã lưu trữ hoặc không khả dụng.",
          );
        if (actual) {
          const active = members.filter(
            (m) =>
              m.moveInDate <= actual &&
              (!m.moveOutDate || m.moveOutDate > actual),
          );
          if (
            active.filter((m) => m.role === "PRIMARY").length !== 1 ||
            active.length > view.maxOccupants
          )
            throw new ConflictException(
              "Kiểm tra đại diện và sức chứa khi bàn giao.",
            );
          await tx.contract.update({
            where: { id },
            data: {
              status: "ACTIVE",
              actualMoveInDate: actual,
              updatedAt: nextTime(c.updatedAt),
            },
          });
        } else {
          const draft = await read(tx, ownerId, id);
          await checkLinks(tx, parent.id, c.unitId, draft.fees);
          const error = validateDraft(draft, view.maxOccupants);
          if (error) throw new ConflictException(error);
          const property = await tx.property.findUniqueOrThrow({
            where: { id: parent.id },
            select: {
              name: true,
              addressLine: true,
              provinceCode: true,
              wardCode: true,
            },
          });
          const owner = await tx.user.findUniqueOrThrow({
            where: { id: ownerId },
            select: { fullName: true, email: true, phone: true },
          });
          const period = await tx.contractRentPeriod.updateMany({
            where: {
              contractId: id,
              effectiveFrom: c.startDate,
              effectiveTo: c.endDate,
            },
            data: { confirmedAt: now },
          });
          if (period.count !== 1)
            throw new ConflictException("Giá thuê phải phủ kín kỳ thuê.");
          for (const m of members) {
            const profile = profiles.find((r) => r.id === m.residentId)!;
            await tx.contractMember.update({
              where: { id: m.id },
              data: { residentSnapshot: { ...profile } },
            });
          }
          const fees = await tx.contractService.findMany({
            where: { contractId: id },
          });
          for (const f of fees) {
            if (
              +f.effectiveFrom !== +c.startDate ||
              f.effectiveTo?.getTime() !== c.endDate?.getTime()
            )
              throw new ConflictException("Kiểm tra kỳ áp dụng phí.");
            if (f.serviceId) continue;
            const service = await tx.service.create({
              data: {
                propertyId: parent.id,
                code: "HD-" + f.id,
                name: f.name,
                category: f.category,
                billingMethod: f.billingMethod,
                unitPrice: f.unitPrice,
                unitLabel: f.unitLabel,
                defaultQuantity: f.quantity,
                prorationPolicy: f.prorationPolicy,
                billingTiming: f.billingTiming,
              },
            });
            await tx.contractService.update({
              where: { id: f.id },
              data: { serviceId: service.id },
            });
          }
          await tx.contract.update({
            where: { id },
            data: {
              status: "SCHEDULED",
              establishedAt: now,
              updatedAt: nextTime(c.updatedAt),
              landlordSnapshot: { ...owner },
              unitSnapshot: {
                propertyName: property.name,
                unitCode: view.code,
                address: property.addressLine,
                provinceCode: property.provinceCode,
                wardCode: property.wardCode,
                area: view.area,
                maxOccupants: view.maxOccupants,
              },
            },
          });
          await tx.listing.updateMany({
            where: {
              unitId: c.unitId,
              status: { in: ["PUBLISHED", "PAUSED"] },
            },
            data: { status: "RENTED", closedAt: now, closureReason: "RENTED" },
          });
          await closeViewings(tx, "RENTED", [c.unitId], now);
        }
        await log(
          tx,
          ownerId,
          id,
          actual ? "CONTRACT_MOVE_IN" : "CONTRACT_ESTABLISH",
          { unitId: c.unitId },
          "Contract",
        );
        return ownerView(
          await tx.contract.findUniqueOrThrow({
            where: { id },
            include: includeLease,
          }),
          ownerId,
        );
      },
      { timeout: 15000 },
    );
  }
}
