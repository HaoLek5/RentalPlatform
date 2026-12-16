import { ConflictException } from "@nestjs/common";
import {
  unit,
  property,
  nextTime,
  touch,
  version,
  log,
  type Tx,
} from "../unit-store";
export type Target = {
  kind: "properties" | "units";
  ownerId: string;
  id: string;
};
export async function resolveTarget(tx: Tx, target: Target, expected?: string) {
  const { ownerId, id, kind } = target;
  const write = expected !== undefined;
  const child = kind === "units" ? await unit(tx, ownerId, id, write) : null;
  const parent = child?.parent ?? (await property(tx, ownerId, id, write));
  const row = child?.row ?? parent;
  if (write) {
    if (parent.status === "ARCHIVED" || child?.row.archivedAt)
      throw new ConflictException("Hãy khôi phục tài sản trước khi chỉnh sửa.");
    version(row.updatedAt, expected);
  }
  return { ...target, parent, child: !!child, updatedAt: row.updatedAt };
}
export type Asset = Awaited<ReturnType<typeof resolveTarget>>;
export async function changed(tx: Tx, a: Asset, action: string, ids: string[]) {
  const updatedAt = nextTime(a.updatedAt);
  if (a.child) {
    await tx.unit.update({ where: { id: a.id }, data: { updatedAt } });
    await touch(tx, a.parent);
  } else await tx.property.update({ where: { id: a.id }, data: { updatedAt } });
  await log(
    tx,
    a.ownerId,
    a.id,
    action,
    { ids },
    a.child ? "Unit" : "Property",
  );
}
