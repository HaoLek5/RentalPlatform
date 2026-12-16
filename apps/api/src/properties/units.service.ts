import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";
import type { Prisma } from "@rent/database";
import {
  unitCode,
  type UnitCreate,
  type UnitBatch,
  type UnitPatch,
  type UnitQuery,
} from "@rent/shared";
import { Database } from "../database";
import { checkCapacity } from "./properties.service";
import { copyOptions } from "./assets/options.service";
import {
  unitSelect,
  dto,
  log,
  nextTime,
  property,
  touch,
  unit,
  version,
  type Tx,
} from "./unit-store";

async function forCreation(tx: Tx, ownerId: string, id: string) {
  const parent = await property(tx, ownerId, id, true);
  if (parent.type === "WHOLE_HOUSE")
    throw new ConflictException("Nhà nguyên căn chỉ có một phòng WHOLE.");
  if (parent.status !== "ACTIVE")
    throw new ConflictException("Cần bật khu trọ trước khi thêm phòng.");
  return parent;
}
async function checkCodes(tx: Tx, propertyId: string, codes: string[]) {
  const parsed = codes.map((s) => unitCode.safeParse(s));
  const valid = parsed.flatMap((p) => (p.success ? [p.data] : []));
  const existing = await tx.unit.findMany({
    where: { propertyId, code: { in: valid } },
    select: { code: true },
  });
  const taken = new Set(existing.map((o) => o.code));
  return parsed.map((p, i) => {
    const code = p.success ? p.data : codes[i].trim();
    const error = !p.success
      ? p.error.issues[0].message
      : taken.has(code)
        ? "Mã đã dùng trong khu, kể cả phòng lưu trữ."
        : valid.indexOf(code) !== valid.lastIndexOf(code)
          ? "Trùng mã trong danh sách."
          : null;
    return { line: i + 1, code, error };
  });
}
@Injectable()
export class UnitsService {
  constructor(private db: Database) {}
  async list(
    ownerId: string,
    id: string,
    { q, status, occupancy, page, limit }: UnitQuery,
  ) {
    return this.db.$transaction(
      async (tx) => {
        const parent = await property(tx, ownerId, id);
        const where: Prisma.UnitWhereInput = {
          propertyId: id,
          ...(status === "ARCHIVED"
            ? { archivedAt: { not: null } }
            : status
              ? { archivedAt: null, operationalStatus: status }
              : {}),
          ...(q
            ? {
                OR: [
                  { code: { contains: q, mode: "insensitive" } },
                  { name: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
          ...(occupancy
            ? {
                contractAsUnit:
                  occupancy === "VACANT"
                    ? { none: { status: "ACTIVE" } }
                    : {
                        some: {
                          status:
                            occupancy === "OCCUPIED" ? "ACTIVE" : "SCHEDULED",
                        },
                      },
              }
            : {}),
        };
        const rows = await tx.unit.findMany({
          where,
          select: unitSelect,
          orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
          skip: (page - 1) * limit,
          take: limit,
        });
        return {
          items: rows.map((r) => dto(r, parent.type === "WHOLE_HOUSE")),
          page,
          limit,
          total: await tx.unit.count({ where }),
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  async detail(ownerId: string, id: string) {
    return this.db.$transaction(
      async (tx) => (await unit(tx, ownerId, id)).view,
      { isolationLevel: "RepeatableRead" },
    );
  }
  async create(ownerId: string, propertyId: string, input: UnitCreate) {
    return this.db.$transaction(async (tx) => {
      const parent = await forCreation(tx, ownerId, propertyId);
      const [check] = await checkCodes(tx, propertyId, [input.code]);
      if (check.error) throw new ConflictException(check.error);
      const row = await tx.unit.create({
        data: { ...input, propertyId },
        select: unitSelect,
      });
      await touch(tx, parent);
      await log(tx, ownerId, row.id, "UNIT_CREATE", { propertyId });
      return dto(row, false);
    });
  }
  async batch(
    ownerId: string,
    propertyId: string,
    { codes, template, preview, copyFrom }: UnitBatch,
  ) {
    return this.db.$transaction(async (tx) => {
      const parent = await forCreation(tx, ownerId, propertyId);
      const rows = await checkCodes(tx, propertyId, codes);
      const copied = await copyOptions(tx, propertyId, copyFrom, preview);
      if (preview) return { created: 0, rows, copied };
      const errors = rows.filter((r) => r.error);
      if (errors.length)
        throw new ConflictException({
          reason: "INVALID_BATCH",
          message: errors.map((r) => "Dòng " + r.line + " · " + r.error),
        });
      const created = await tx.unit.createManyAndReturn({
        data: rows.map(({ code }) => ({ ...template, propertyId, code })),
        select: { id: true },
      });
      if (copied.length)
        await tx.unitOption.createMany({
          data: created.flatMap((u) =>
            copied.map((o) => ({
              unitId: u.id,
              optionId: o.id,
              effect: o.effect,
            })),
          ),
        });
      await touch(tx, parent);
      await log(
        tx,
        ownerId,
        propertyId,
        "UNIT_BATCH_CREATE",
        { ids: created.map((u) => u.id) },
        "Property",
      );
      return { created: created.length, rows, copied };
    });
  }
  async update(
    ownerId: string,
    id: string,
    { updatedAt, ...values }: UnitPatch,
  ) {
    return this.db.$transaction(async (tx) => {
      const { parent, row, view } = await unit(tx, ownerId, id, true);
      version(row.updatedAt, updatedAt);
      if (row.archivedAt || parent.status === "ARCHIVED")
        throw new ConflictException("Cần khôi phục trước khi chỉnh sửa.");
      if (values.code !== undefined && values.code !== row.code) {
        if (view.codeLocked)
          throw new ConflictException(
            "Mã phòng đã cố định. Bạn có thể đổi tên hiển thị.",
          );
        const [check] = await checkCodes(tx, parent.id, [values.code]);
        if (check.error) throw new ConflictException(check.error);
      }
      if (
        values.maxOccupants !== undefined &&
        values.maxOccupants < row.maxOccupants
      )
        await checkCapacity(tx, id, values.maxOccupants);
      const saved = await tx.unit.update({
        where: { id },
        data: { ...values, updatedAt: nextTime(row.updatedAt) },
        select: unitSelect,
      });
      await touch(tx, parent);
      await log(tx, ownerId, id, "UNIT_UPDATE", {
        fields: Object.keys(values),
      });
      return dto(saved, parent.type === "WHOLE_HOUSE");
    });
  }
}
