import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  PropertyCreate,
  PropertyPatch,
  PropertyQuery,
  PropertyView,
} from "@rent/shared";
import type { Prisma } from "@rent/database";
import { Database } from "../database";
import { names, validateAddress } from "./locations";

const select = {
  id: true,
  name: true,
  type: true,
  description: true,
  provinceCode: true,
  wardCode: true,
  addressLine: true,
  latitude: true,
  longitude: true,
  contactPhone: true,
  addressVisibility: true,
  defaultRentTiming: true,
  billingReminderDay: true,
  paymentDueDay: true,
  status: true,
  updatedAt: true,
  _count: { select: { unitAsProperty: { where: { archivedAt: null } } } },
  unitAsProperty: {
    where: { code: "WHOLE" },
    select: {
      id: true,
      updatedAt: true,
      area: true,
      maxOccupants: true,
      suggestedRent: true,
      suggestedDeposit: true,
    },
  },
} satisfies Prisma.PropertySelect;
type Row = Prisma.PropertyGetPayload<{ select: typeof select }>;
function view(row: Row): PropertyView {
  const { unitAsProperty, _count, updatedAt, latitude, longitude, ...fields } =
    row;
  const unit = row.type === "WHOLE_HOUSE" ? unitAsProperty[0] : undefined;
  return {
    ...fields,
    ...names(row.provinceCode, row.wardCode),
    updatedAt: updatedAt.toISOString(),
    latitude: latitude?.toFixed() ?? null,
    longitude: longitude?.toFixed() ?? null,
    unitCount: _count.unitAsProperty,
    house: unit
      ? {
          area: unit.area.toFixed(),
          maxOccupants: unit.maxOccupants,
          suggestedRent: unit.suggestedRent.toFixed(),
          suggestedDeposit: unit.suggestedDeposit?.toFixed() ?? null,
        }
      : null,
  };
}
const missing = () => new NotFoundException("Không tìm thấy khu trọ.");
async function get(db: Prisma.TransactionClient, ownerId: string, id: string) {
  const row = await db.property.findFirst({ where: { id, ownerId }, select });
  if (!row) throw missing();
  return row;
}

// Dates in the database are calendar days. Departures and arrivals on the
// same day share a boundary, so combine their deltas before counting.
export async function checkCapacity(
  tx: Prisma.TransactionClient,
  unitId: string,
  capacity: number,
) {
  const contracts = await tx.contract.findMany({
    where: { unitId, status: { in: ["ACTIVE", "SCHEDULED"] } },
    select: {
      startDate: true,
      endDate: true,
      confirmedMoveOutDate: true,
      contractMemberAsContract: {
        select: { moveInDate: true, moveOutDate: true },
      },
    },
  });
  const today = Date.parse(
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).format(
      new Date(),
    ) + "T00:00:00Z",
  );
  const changes = new Map<number, number>();
  for (const c of contracts) {
    const end = (c.confirmedMoveOutDate ?? c.endDate)?.getTime() ?? Infinity;
    for (const m of c.contractMemberAsContract) {
      const from = Math.max(
        today,
        c.startDate.getTime(),
        m.moveInDate.getTime(),
      );
      const to = Math.min(end, m.moveOutDate?.getTime() ?? Infinity);
      if (from >= to) continue;
      changes.set(from, (changes.get(from) ?? 0) + 1);
      changes.set(to, (changes.get(to) ?? 0) - 1);
    }
  }
  let count = 0;
  for (const [, delta] of [...changes].sort(([a], [b]) => a - b)) {
    count += delta;
    if (count > capacity)
      throw new ConflictException("Sức chứa thấp hơn số người đã cam kết.");
  }
}
@Injectable()
export class PropertiesService {
  constructor(private db: Database) {}
  async list(ownerId: string, { q, page, limit, type, status }: PropertyQuery) {
    const where: Prisma.PropertyWhereInput = {
      ownerId,
      type,
      status,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { addressLine: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.db.$transaction(
      [
        this.db.property.findMany({
          where,
          select,
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.db.property.count({ where }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return { items: rows.map(view), page, limit, total };
  }
  async detail(ownerId: string, id: string) {
    return this.db.$transaction(
      async (tx) => view(await get(tx, ownerId, id)),
      { isolationLevel: "RepeatableRead" },
    );
  }
  async create(ownerId: string, { house, ...input }: PropertyCreate) {
    validateAddress(input.provinceCode, input.wardCode);
    return this.db.$transaction(async (tx) => {
      const { id } = await tx.property.create({
        data: { ownerId, ...input },
        select: { id: true },
      });
      if (house)
        await tx.unit.create({
          data: { propertyId: id, code: "WHOLE", ...house },
        });
      await tx.auditLog.create({
        data: {
          actorId: ownerId,
          entityId: id,
          entityType: "Property",
          action: "PROPERTY_CREATE",
          afterData: { type: input.type },
        },
      });
      return view(await get(tx, ownerId, id));
    });
  }
  async update(
    ownerId: string,
    id: string,
    { updatedAt, house, ...input }: PropertyPatch,
  ) {
    return this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM "Property" WHERE id=${id}::uuid AND "ownerId"=${ownerId}::uuid FOR UPDATE`;
      if (!locked.length) throw missing();
      const row = await get(tx, ownerId, id);
      if (row.status === "ARCHIVED")
        throw new ConflictException("Hãy khôi phục khu trọ trước khi sửa.");
      if (row.updatedAt.getTime() !== Date.parse(updatedAt))
        throw new ConflictException({
          reason: "STALE_PROPERTY",
          message:
            "Khu trọ vừa được sửa ở nơi khác. Bản nhập của bạn vẫn được giữ.",
        });
      const whole = row.type === "WHOLE_HOUSE";
      if (
        ((input.type ?? row.type) === "WHOLE_HOUSE") !== whole ||
        (!whole && house)
      )
        throw new BadRequestException(
          "Không thể chuyển đổi giữa nhà nguyên căn và khu nhiều phòng.",
        );
      const province = input.provinceCode ?? row.provinceCode,
        ward = input.wardCode ?? row.wardCode;
      if (
        province !== row.provinceCode ||
        ward !== row.wardCode ||
        (input.addressLine !== undefined &&
          input.addressLine !== row.addressLine)
      )
        validateAddress(province, ward);
      if (house) {
        const unit = row.unitAsProperty[0];
        if (!unit)
          throw new ConflictException(
            "Thiếu phòng đại diện cho nhà nguyên căn.",
          );
        if (house.maxOccupants < unit.maxOccupants)
          await checkCapacity(tx, unit.id, house.maxOccupants);
        await tx.unit.update({
          where: { id: unit.id, propertyId: id },
          data: {
            ...house,
            updatedAt: new Date(
              Math.max(Date.now(), unit.updatedAt.getTime() + 1),
            ),
          },
        });
      }
      await tx.property.update({
        where: { id, ownerId },
        data: {
          ...input,
          updatedAt: new Date(
            Math.max(Date.now(), row.updatedAt.getTime() + 1),
          ),
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: ownerId,
          entityId: id,
          entityType: "Property",
          action: "PROPERTY_UPDATE",
          afterData: {
            fields: [...Object.keys(input), ...(house ? ["house"] : [])],
          },
        },
      });
      return view(await get(tx, ownerId, id));
    });
  }
}
