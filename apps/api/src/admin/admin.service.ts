import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@rent/database";
import type { z } from "zod";
import type {
  OptionGroup,
  OptionState,
  optionCreate,
  optionPatch,
  optionOrder,
  userFilter,
  optionFilter,
  userStatusChange,
  logFilter,
} from "@rent/shared";
import { Database } from "../database";

type Paging = { page: number; limit: number };
const slice = ({ page, limit }: Paging) => ({
  skip: (page - 1) * limit,
  take: limit,
});
const publicFields = {
  id: true,
  group: true,
  code: true,
  name: true,
  description: true,
  icon: true,
  sortOrder: true,
} as const;
const userFields = {
  id: true,
  fullName: true,
  email: true,
  role: true,
  status: true,
  emailVerifiedAt: true,
  createdAt: true,
} as const;
import { adminDashboard } from "@rent/shared";
const logActions = [
  "REVIEW_REPORT_KEEP",
  "REVIEW_REPORT_HIDE",
  "ADMIN_BOOTSTRAP",
  "USER_SUSPEND",
  "USER_RESTORE",
  "OPTION_CREATE",
  "OPTION_UPDATE",
  "OPTION_ORDER",
  "LISTING_BLOCK",
  "LISTING_UNBLOCK",
];
const orderBy = [
  { group: "asc" },
  { sortOrder: "asc" },
  { code: "asc" },
] satisfies Prisma.MasterOptionOrderByWithRelationInput[];
type Option = Prisma.MasterOptionGetPayload<{}>;
function dto(o: Option) {
  const { id, group, code, name, icon, description, sortOrder, updatedAt } = o;
  const state: OptionState = o.isHidden
    ? "HIDDEN"
    : o.isActive
      ? "ACTIVE"
      : "INACTIVE";
  return {
    id,
    group,
    code,
    name,
    icon,
    description,
    sortOrder,
    state,
    updatedAt: updatedAt.toISOString(),
  };
}
const conflict = () =>
  new ConflictException("Dữ liệu đã thay đổi. Hãy tải lại trước khi lưu.");
const nextTime = (o: Option) =>
  new Date(Math.max(Date.now(), o.updatedAt.getTime() + 1));
// Serialize writes within one group, including insertion during a reorder.
async function lockGroup(tx: Prisma.TransactionClient, group: OptionGroup) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(404,hashtext(${group}))`;
}
@Injectable()
export class AdminService {
  constructor(private db: Database) {}
  dashboard() {
    return this.db.$transaction(
      async (tx) => {
        const now = new Date();
        const accounts = await tx.user.groupBy({
          by: ["status"],
          where: { deletedAt: null },
          _count: true,
        });
        const users = { total: 0, active: 0, suspended: 0, deactivated: 0 };
        for (const row of accounts) {
          users.total += row._count;
          users[
            (
              {
                ACTIVE: "active",
                SUSPENDED: "suspended",
                DEACTIVATED: "deactivated",
              } as const
            )[row.status]
          ] = row._count;
        }
        const published = await tx.listing.count({
          where: { status: "PUBLISHED", expiresAt: { gt: now } },
        });
        const blocked = await tx.listing.count({
          where: { status: "BLOCKED" },
        });
        const reportGroups = await tx.report.groupBy({
          by: ["status"],
          where: { reviewId: { not: null } },
          _count: true,
        });
        const reports = {
          pending: 0,
          investigating: 0,
          resolved: 0,
          dismissed: 0,
        };
        for (const row of reportGroups)
          reports[
            (
              {
                PENDING: "pending",
                INVESTIGATING: "investigating",
                RESOLVED: "resolved",
                DISMISSED: "dismissed",
              } as const
            )[row.status]
          ] = row._count;
        const where = { action: { in: logActions } };
        const total = await tx.auditLog.count({ where });
        const recent = await tx.auditLog.findMany({
          where,
          select: { id: true, action: true, createdAt: true },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 5,
        });
        return adminDashboard.parse({
          asOf: now.toISOString(),
          users,
          listings: { published, blocked },
          reports,
          logs: {
            total,
            recent: recent.map((r) => ({
              ...r,
              createdAt: r.createdAt.toISOString(),
            })),
          },
        });
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  publicOptions(group?: OptionGroup) {
    return this.db.masterOption.findMany({
      where: { group, isActive: true, isHidden: false },
      select: publicFields,
      orderBy,
    });
  }
  async options(input: z.infer<typeof optionFilter>) {
    const { group, state, q, page, limit } = input;
    const where: Prisma.MasterOptionWhereInput = {
      group,
      ...(state
        ? { isHidden: state === "HIDDEN", isActive: state === "ACTIVE" }
        : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { code: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.db.$transaction(
      [
        this.db.masterOption.findMany({ where, orderBy, ...slice(input) }),
        this.db.masterOption.count({ where }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return { items: rows.map(dto), total, page, limit };
  }
  async create(actorId: string, input: z.infer<typeof optionCreate>) {
    return this.db.$transaction(async (tx) => {
      await lockGroup(tx, input.group);
      const existing = await tx.masterOption.findUnique({
        where: { group_code: { group: input.group, code: input.code } },
      });
      if (existing)
        throw new ConflictException("Mã đã tồn tại trong nhóm này.");
      const last = await tx.masterOption.aggregate({
        where: { group: input.group },
        _max: { sortOrder: true },
      });
      const sortOrder =
        input.sortOrder ??
        Math.min((last._max.sortOrder ?? -1) + 1, 2147483646);
      const created = await tx.masterOption.create({
        data: { ...input, sortOrder, createdById: actorId },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: "OPTION_CREATE",
          entityType: "MasterOption",
          entityId: created.id,
          afterData: dto(created),
        },
      });
      return dto(created);
    });
  }
  async update(
    actorId: string,
    id: string,
    input: z.infer<typeof optionPatch>,
  ) {
    return this.db.$transaction(async (tx) => {
      const target = await tx.masterOption.findUnique({
        where: { id },
        select: { group: true },
      });
      if (!target) throw new NotFoundException("Không tìm thấy lựa chọn.");
      await lockGroup(tx, target.group);
      const before = await tx.masterOption.findUniqueOrThrow({ where: { id } });
      const { state, updatedAt, ...fields } = input;
      if (before.updatedAt.getTime() !== Date.parse(updatedAt))
        throw conflict();
      if (before.isHidden && state === "ACTIVE")
        throw new ConflictException("Cần gỡ ẩn trước khi bật lại.");
      const updated = await tx.masterOption.update({
        where: { id },
        data: {
          ...fields,
          updatedById: actorId,
          updatedAt: nextTime(before),
          ...(state
            ? { isActive: state === "ACTIVE", isHidden: state === "HIDDEN" }
            : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: "OPTION_UPDATE",
          entityType: "MasterOption",
          entityId: id,
          beforeData: dto(before),
          afterData: dto(updated),
        },
      });
      return dto(updated);
    });
  }
  async reorder(
    actorId: string,
    { items, group }: z.infer<typeof optionOrder>,
  ) {
    return this.db.$transaction(async (tx) => {
      await lockGroup(tx, group);
      const before = await tx.masterOption.findMany({
        where: { group },
        orderBy,
      });
      const map = new Map(before.map((o) => [o.id, o]));
      if (
        before.length !== items.length ||
        new Set(items.map((i) => i.id)).size !== items.length ||
        items.some(
          (i) => map.get(i.id)?.updatedAt.getTime() !== Date.parse(i.updatedAt),
        )
      )
        throw conflict();
      for (const [sortOrder, { id }] of items.entries()) {
        const row = map.get(id)!;
        if (row.sortOrder !== sortOrder)
          await tx.masterOption.update({
            where: { id },
            data: { sortOrder, updatedById: actorId, updatedAt: nextTime(row) },
          });
      }
      await tx.auditLog.create({
        data: {
          actorId,
          action: "OPTION_ORDER",
          entityType: "MasterOption",
          beforeData: { group, ids: before.map((o) => o.id) },
          afterData: { group, ids: items.map((i) => i.id) },
        },
      });
      return { group, count: items.length };
    });
  }
  async users(input: z.infer<typeof userFilter>) {
    const { q, status, page, limit } = input;
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      status,
      ...(q
        ? {
            OR: [
              { email: { contains: q, mode: "insensitive" } },
              { fullName: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.db.$transaction(
      [
        this.db.user.findMany({
          where,
          select: userFields,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          ...slice(input),
        }),
        this.db.user.count({ where }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return { items, total, page, limit };
  }
  async setStatus(
    actorId: string,
    id: string,
    { status, reason }: z.infer<typeof userStatusChange>,
  ) {
    if (actorId === id)
      throw new ForbiddenException("Không thể đổi trạng thái của chính bạn.");
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${id}::uuid FOR UPDATE`;
      const user = await tx.user.findUnique({
        where: { id },
        select: { role: true, status: true, deletedAt: true },
      });
      if (!user || user.deletedAt)
        throw new NotFoundException("Không tìm thấy người dùng.");
      if (user.role !== "USER")
        throw new ForbiddenException("Không thể thay đổi quản trị viên.");
      if (user.status === "DEACTIVATED" || user.status === status)
        throw conflict();
      const locked = status === "SUSPENDED",
        now = new Date();
      const result = await tx.user.update({
        where: { id },
        select: userFields,
        data: {
          status,
          lockedAt: locked ? now : null,
          lockReason: locked ? reason : null,
        },
      });
      if (locked)
        await tx.authSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: now },
        });
      await tx.auditLog.create({
        data: {
          actorId,
          action: locked ? "USER_SUSPEND" : "USER_RESTORE",
          entityType: "User",
          entityId: id,
          reason,
          beforeData: { status: user.status },
          afterData: { status },
        },
      });
      return result;
    });
  }
  async logs(input: z.infer<typeof logFilter>) {
    const where = { action: { in: logActions } };
    const [items, total] = await this.db.$transaction(
      [
        this.db.auditLog.findMany({
          where,
          select: {
            id: true,
            action: true,
            entityType: true,
            entityId: true,
            createdAt: true,
            reason: true,
            actor: { select: { fullName: true } },
          },
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          ...slice(input),
        }),
        this.db.auditLog.count({ where }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return { items, total, ...input };
  }
}
