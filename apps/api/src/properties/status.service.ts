import { ConflictException, Injectable } from "@nestjs/common";
import type { PropertyTransition, UnitTransition } from "@rent/shared";
import { Database } from "../database";
import {
  dto,
  log,
  nextTime,
  property,
  touch,
  unit,
  unitSelect,
  version,
  type Tx,
} from "./unit-store";

function transition(from: string, to: string) {
  if (from === to)
    throw new ConflictException("Trạng thái này đã được áp dụng.");
  if (from === "ARCHIVED" && to !== "INACTIVE")
    throw new ConflictException("Khôi phục về tạm ngưng trước khi bật lại.");
}
async function blockers(
  tx: Tx,
  propertyId: string,
  id?: string,
  maintenance = false,
) {
  if (
    await tx.roomShare.findFirst({
      where: { status: "PUBLISHED", unit: { propertyId, id } },
      select: { id: true },
    })
  )
    throw new ConflictException(
      "Hãy thu hồi liên kết hoặc đóng tin cũ trước khi đổi trạng thái.",
    );
  if (
    !maintenance &&
    (await tx.contract.findFirst({
      where: {
        status: { in: ["ACTIVE", "SCHEDULED"] },
        unit: { propertyId, id },
      },
      select: { id: true },
    }))
  )
    throw new ConflictException("Còn hợp đồng đang thuê hoặc sắp nhận phòng.");
}
@Injectable()
export class StatusService {
  constructor(private db: Database) {}
  async changeProperty(
    ownerId: string,
    id: string,
    { status, updatedAt }: PropertyTransition,
  ) {
    return this.db.$transaction(async (tx) => {
      const p = await property(tx, ownerId, id, true);
      version(p.updatedAt, updatedAt);
      transition(p.status, status);
      const whole = p.type === "WHOLE_HOUSE";
      if (status !== "ACTIVE") await blockers(tx, id);
      const archivedAt = status === "ARCHIVED" ? new Date() : null;
      if (whole && (archivedAt || p.status === "ARCHIVED")) {
        const u = await tx.unit.findUnique({
          where: { propertyId_code: { propertyId: id, code: "WHOLE" } },
          select: { id: true, updatedAt: true },
        });
        if (!u) throw new ConflictException("Không tìm thấy phòng WHOLE.");
        await tx.unit.update({
          where: { id: u.id },
          data: {
            archivedAt,
            operationalStatus: "INACTIVE",
            updatedAt: nextTime(u.updatedAt),
          },
        });
        await log(tx, ownerId, u.id, "UNIT_STATUS", { status, propertyId: id });
      }
      if (
        archivedAt &&
        (await tx.unit.count({ where: { propertyId: id, archivedAt: null } }))
      )
        throw new ConflictException(
          "Hãy lưu trữ tất cả phòng trước khi lưu trữ khu.",
        );
      const saved = await tx.property.update({
        where: { id },
        data: { status, archivedAt, updatedAt: nextTime(p.updatedAt) },
        select: { id: true, status: true, updatedAt: true },
      });
      await log(
        tx,
        ownerId,
        id,
        "PROPERTY_STATUS",
        { from: p.status, status },
        "Property",
      );
      return saved;
    });
  }
  async changeUnit(
    ownerId: string,
    id: string,
    { status, updatedAt }: UnitTransition,
  ) {
    return this.db.$transaction(async (tx) => {
      const { parent, row, view } = await unit(tx, ownerId, id, true);
      version(row.updatedAt, updatedAt);
      transition(view.status, status);
      const whole = parent.type === "WHOLE_HOUSE";
      if (whole && (row.archivedAt || status === "ARCHIVED"))
        throw new ConflictException(
          "Lưu trữ hoặc khôi phục nhà nguyên căn ở cấp khu.",
        );
      if (parent.status === "ARCHIVED")
        throw new ConflictException("Hãy khôi phục khu trọ trước.");
      if (parent.status !== "ACTIVE" && status === "READY")
        throw new ConflictException("Hãy bật lại khu trước khi mở phòng.");
      if (status !== "READY")
        await blockers(tx, parent.id, id, status === "MAINTENANCE");
      const saved = await tx.unit.update({
        where: { id },
        data: {
          operationalStatus: status === "ARCHIVED" ? "INACTIVE" : status,
          archivedAt: status === "ARCHIVED" ? new Date() : null,
          updatedAt: nextTime(row.updatedAt),
        },
        select: unitSelect,
      });
      await touch(tx, parent);
      await log(tx, ownerId, id, "UNIT_STATUS", { from: view.status, status });
      return dto(saved, whole);
    });
  }
}
