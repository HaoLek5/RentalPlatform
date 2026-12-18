import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  Injectable,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@rent/database";
import {
  validateFees,
  type DraftFee,
  type ServiceView,
  type serviceInput,
  type roomSetting,
} from "@rent/shared";
import type { z } from "zod";
import { Database } from "../database";
import {
  property,
  unit,
  version,
  log,
  nextTime,
  type Tx,
} from "../properties/unit-store";

type Row = Prisma.ServiceGetPayload<{
  include: { unitServiceAsService: true };
}>;
export function view(s: Row): ServiceView {
  const r = s.unitServiceAsService[0];
  const base = {
    name: s.name,
    category: s.category,
    unitLabel: s.unitLabel,
    billingMethod: s.billingMethod,
    unitPrice: s.unitPrice.toFixed(),
    quantity: s.defaultQuantity?.toFixed() ?? null,
    prorationPolicy: s.prorationPolicy,
    billingTiming: s.billingTiming,
  };
  return {
    ...base,
    id: s.id,
    code: s.code,
    isActive: s.isActive,
    updatedAt: s.updatedAt.toISOString(),
    mode: !r ? "INHERIT" : r.isEnabled ? "CUSTOM" : "OFF",
    effective:
      !s.isActive || r?.isEnabled === false
        ? null
        : {
            ...base,
            unitPrice: r?.unitPriceOverride?.toFixed() ?? base.unitPrice,
            quantity: r?.quantityOverride?.toFixed() ?? base.quantity,
            billingTiming: r?.billingTimingOverride ?? base.billingTiming,
            prorationPolicy: r?.prorationOverride ?? base.prorationPolicy,
            billingMethod: r?.billingMethodOverride ?? base.billingMethod,
          },
  };
}
const catalog = { code: { startsWith: "DV-" } };
export async function checkLinks(
  tx: Tx,
  propertyId: string,
  unitId: string,
  fees: DraftFee[],
) {
  const ids = fees.flatMap((f) => (f.serviceId ? [f.serviceId] : []));
  if (!ids.length) return;
  const rows = await tx.service.findMany({
    where: { propertyId, ...catalog, id: { in: ids } },
    include: { unitServiceAsService: { where: { unitId } } },
  });
  for (const f of fees) {
    if (!f.serviceId) continue;
    const s = rows.find((s) => s.id === f.serviceId);
    const match = s && view(s).effective;
    if (
      !match ||
      match.category !== f.category ||
      match.billingMethod !== f.billingMethod ||
      match.unitLabel !== f.unitLabel
    )
      throw new ConflictException(
        "Dịch vụ không còn phù hợp với phòng. Hãy bỏ phí và chọn lại.",
      );
  }
}
async function checkRoom(
  tx: Tx,
  ownerId: string,
  propertyId: string,
  id: string,
  lock = false,
) {
  const room = await unit(tx, ownerId, id, lock);
  if (room.parent.id !== propertyId || room.view.status === "ARCHIVED")
    throw new NotFoundException("Không tìm thấy phòng trong khu trọ.");
}
function valid(f: DraftFee) {
  const error = validateFees([f]);
  if (error) throw new BadRequestException(error);
}
@Injectable()
export class Catalog {
  constructor(private db: Database) {}
  list(ownerId: string, propertyId: string, unitId?: string) {
    return this.db.$transaction(
      async (tx) => {
        await property(tx, ownerId, propertyId);
        if (unitId) await checkRoom(tx, ownerId, propertyId, unitId);
        const rows = await tx.service.findMany({
          where: { propertyId, ...catalog },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
          include: {
            unitServiceAsService: {
              where: unitId ? { unitId } : { unitId: { in: [] } },
            },
          },
        });
        return rows.map(view);
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  save(
    ownerId: string,
    propertyId: string,
    input: z.infer<typeof serviceInput>,
    edit?: { id: string; updatedAt: string },
  ) {
    return this.db.$transaction(async (tx) => {
      const p = await property(tx, ownerId, propertyId, true);
      if (p.status === "ARCHIVED")
        throw new ConflictException("Khu trọ đã lưu trữ.");
      valid(input);
      const { quantity, ...rest } = input;
      const data = { ...rest, defaultQuantity: quantity };
      const existing = await tx.service.findMany({
        where: { propertyId, ...catalog },
        select: { name: true, id: true },
      });
      const key = (v: string) =>
        v.normalize("NFC").toLowerCase().replace(/\s+/g, " ");
      if (
        existing.some(
          (s) => s.id !== edit?.id && key(s.name) === key(input.name),
        )
      )
        throw new ConflictException("Tên dịch vụ đã tồn tại trong khu trọ.");
      let id;
      if (edit) {
        const current = await tx.service.findFirst({
          where: { propertyId, ...catalog, id: edit.id },
        });
        if (!current) throw new NotFoundException();
        version(current.updatedAt, edit.updatedAt);
        if (
          current.billingMethod !== input.billingMethod ||
          current.category !== input.category ||
          current.unitLabel !== input.unitLabel
        )
          throw new ConflictException(
            "Hãy tạo dịch vụ mới khi đổi nhóm, cách tính hoặc đơn vị.",
          );
        id = current.id;
        await tx.service.update({
          where: { id },
          data: { ...data, updatedAt: nextTime(current.updatedAt) },
        });
      } else {
        const created = await tx.service.create({
          data: { ...data, propertyId, code: "DV-" + randomUUID() },
        });
        id = created.id;
      }
      await log(
        tx,
        ownerId,
        id,
        edit ? "SERVICE_EDIT" : "SERVICE_CREATE",
        { propertyId, ...input },
        "Service",
      );
      return { id };
    });
  }
  configure(
    ownerId: string,
    propertyId: string,
    id: string,
    unitId: string,
    input: z.infer<typeof roomSetting>,
  ) {
    return this.db.$transaction(async (tx) => {
      const p = await property(tx, ownerId, propertyId, true);
      if (p.status === "ARCHIVED")
        throw new ConflictException("Khu trọ đã lưu trữ.");
      await checkRoom(tx, ownerId, propertyId, unitId, true);
      const s = await tx.service.findFirst({
        where: { id, propertyId, ...catalog },
      });
      if (!s) throw new NotFoundException();
      version(s.updatedAt, input.updatedAt);
      const v = input.settings;
      if (v) valid({ ...view({ ...s, unitServiceAsService: [] }), ...v });
      const where = { unitId_serviceId: { serviceId: id, unitId } };
      if (input.mode === "INHERIT")
        await tx.unitService.deleteMany({ where: { unitId, serviceId: id } });
      else {
        const data = {
          isEnabled: input.mode === "CUSTOM",
          unitPriceOverride: v?.unitPrice ?? null,
          quantityOverride: v?.quantity ?? null,
          billingTimingOverride: v?.billingTiming ?? null,
          prorationOverride: v?.prorationPolicy ?? null,
        };
        await tx.unitService.upsert({
          where,
          create: { unitId, serviceId: id, ...data },
          update: data,
        });
      }
      await tx.service.update({
        where: { id },
        data: { updatedAt: nextTime(s.updatedAt) },
      });
      await log(
        tx,
        ownerId,
        id,
        "SERVICE_ROOM",
        { unitId, mode: input.mode, settings: v },
        "Service",
      );
      return { id };
    });
  }
}
