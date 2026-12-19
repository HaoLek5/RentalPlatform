import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";
import { Prisma } from "@rent/database";
import type {
  OptionGroup,
  OptionsChange,
  OptionsView,
  UnitBatch,
} from "@rent/shared";
import { Database } from "../../database";
import { missing, version, type Tx } from "../unit-store";
import { resolveTarget, changed, type Target, type Asset } from "./target";

const exceptions = new Set(
  (process.env.OVERRIDABLE_RULE_CODES ?? "")
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean),
);
const groups = (child: boolean): OptionGroup[] =>
  child ? ["SPACE", "FURNITURE", "RULE"] : ["BUILDING_AMENITY", "RULE"];
export const allowed = (o: { group: string; code: string }) =>
  o.group === "RULE" && exceptions.has(o.code);
// Lock referenced catalog rows until commit, including when an admin disables a choice concurrently.
async function lockChoices(tx: Tx, ids: string[]) {
  if (ids.length)
    await tx.$queryRaw`SELECT id FROM "MasterOption" WHERE id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR SHARE`;
}
async function options(tx: Tx, a: Asset): Promise<OptionsView> {
  const parent = await tx.propertyOption.findMany({
    where: { propertyId: a.parent.id },
    select: { optionId: true },
  });
  const room = a.child
    ? await tx.unitOption.findMany({
        where: { unitId: a.id },
        select: { optionId: true, effect: true },
      })
    : [];
  const common = new Set(parent.map((p) => p.optionId));
  const local = new Map(room.map((o) => [o.optionId, o.effect]));
  const linked = [...common, ...local.keys()];
  const choices = await tx.masterOption.findMany({
    where: {
      OR: [
        { group: { in: groups(a.child) }, isActive: true, isHidden: false },
        { id: { in: linked } },
      ],
    },
    orderBy: [{ group: "asc" }, { sortOrder: "asc" }, { code: "asc" }],
  });
  return {
    updatedAt: a.updatedAt.toISOString(),
    propertyUpdatedAt: a.parent.updatedAt.toISOString(),
    items: choices.map((o) => {
      const inherited = a.child && common.has(o.id);
      const effect = a.child
        ? (local.get(o.id) ?? null)
        : common.has(o.id)
          ? "INCLUDE"
          : null;
      const canExclude = inherited && allowed(o);
      return {
        id: o.id,
        name: o.name,
        description: o.description,
        group: o.group,
        state: o.isHidden ? "HIDDEN" : o.isActive ? "ACTIVE" : "INACTIVE",
        local: effect,
        inherited,
        canExclude,
        effective:
          !o.isHidden &&
          (effect === "INCLUDE" ||
            (inherited && !(canExclude && effect === "EXCLUDE"))),
      };
    }),
  };
}

@Injectable()
export class OptionsService {
  constructor(private db: Database) {}
  read(target: Target) {
    return this.db.$transaction(
      async (tx) => options(tx, await resolveTarget(tx, target)),
      { isolationLevel: "RepeatableRead" },
    );
  }
  save(target: Target, input: OptionsChange) {
    return this.db.$transaction(async (tx) => {
      const a = await resolveTarget(tx, target, input.updatedAt);
      version(a.parent.updatedAt, input.propertyUpdatedAt);
      const { add, remove } = input;
      await lockChoices(
        tx,
        add.map((v) => v.id),
      );
      const catalog = await options(tx, a);
      const index = new Map(catalog.items.map((o) => [o.id, o]));
      for (const id of remove)
        if (!index.get(id)?.local)
          throw new BadRequestException(
            "Chỉ được gỡ lựa chọn đã gán trực tiếp.",
          );
      for (const { id, effect } of add) {
        const o = index.get(id);
        if (!o || o.state !== "ACTIVE" || !groups(a.child).includes(o.group))
          throw new ConflictException(
            "Mục đã tắt, ẩn hoặc không thuộc nhóm được phép.",
          );
        if (o.local) throw new ConflictException("Lựa chọn đã được gán.");
        if (effect === "EXCLUDE" ? !o.canExclude : o.inherited)
          throw new BadRequestException(
            "Không được ghi đè quy định hoặc tiện ích này.",
          );
      }
      if (a.child) {
        if (remove.length)
          await tx.unitOption.deleteMany({
            where: { unitId: a.id, optionId: { in: remove } },
          });
        if (add.length)
          await tx.unitOption.createMany({
            data: add.map((v) => ({
              unitId: a.id,
              optionId: v.id,
              effect: v.effect,
            })),
          });
      } else {
        if (remove.length) {
          // Deleting a rule must also retire its room exceptions, never unrelated local choices.
          const where = {
            unit: { propertyId: a.id },
            effect: "EXCLUDE" as const,
            optionId: { in: remove },
          };
          const affected = await tx.unitOption.findMany({
            where,
            select: { unitId: true },
            distinct: ["unitId"],
          });
          if (affected.length) {
            await tx.unitOption.deleteMany({ where });
            const ids = affected.map((v) => v.unitId);
            await tx.$executeRaw`UPDATE "Unit" SET "updatedAt"=GREATEST(clock_timestamp(),"updatedAt"+interval '1 millisecond') WHERE "propertyId"=${a.id}::uuid AND id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})`;
          }
          await tx.propertyOption.deleteMany({
            where: { propertyId: a.id, optionId: { in: remove } },
          });
        }
        if (add.length)
          await tx.propertyOption.createMany({
            data: add.map((v) => ({ propertyId: a.id, optionId: v.id })),
          });
      }
      await changed(tx, a, "OPTIONS_UPDATE", [
        ...remove,
        ...add.map((v) => v.id),
      ]);
      return options(tx, await resolveTarget(tx, target));
    });
  }
}

export async function copyOptions(
  tx: Tx,
  propertyId: string,
  source: UnitBatch["copyFrom"],
  preview: boolean,
) {
  if (!source) return [];
  const row = await tx.unit.findFirst({
    where: { id: source.id, propertyId },
    select: {
      updatedAt: true,
      unitOptionAsUnit: { select: { optionId: true, effect: true } },
    },
  });
  if (!row) throw missing();
  version(row.updatedAt, source.updatedAt);
  const direct = new Map(
    row.unitOptionAsUnit.map((v) => [v.optionId, v.effect]),
  );
  const ids = [...direct.keys()];
  await lockChoices(tx, ids);
  const choices = await tx.masterOption.findMany({
    where: {
      id: { in: ids },
      group: { in: groups(true) },
      isActive: true,
      isHidden: false,
    },
    orderBy: { id: "asc" },
  });
  const inherited = await tx.propertyOption.findMany({
    where: { propertyId },
    select: { optionId: true },
  });
  const common = new Set(inherited.map((v) => v.optionId));
  const copied = choices
    .filter((o) =>
      direct.get(o.id) === "INCLUDE"
        ? !common.has(o.id)
        : allowed(o) && common.has(o.id),
    )
    .map((o) => ({ id: o.id, name: o.name, effect: direct.get(o.id)! }));
  if (
    !preview &&
    source.optionIds?.join(",") !== copied.map((v) => v.id).join(",")
  )
    throw new ConflictException({
      reason: "INVALID_BATCH",
      message: "Danh mục đã thay đổi. Hãy xem trước lại.",
    });
  return copied;
}
