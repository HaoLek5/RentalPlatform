import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@rent/database";
import type {
  ResidentInput,
  residentFilter,
  residentCheck,
  residentPatch,
  residentArchive,
} from "@rent/shared";
import type { z } from "zod";
import { Database } from "../database";
import { nextTime, version, type Tx } from "../properties/unit-store";

const card = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  archivedAt: true,
  updatedAt: true,
  userId: true,
} as const;
const detail = {
  ...card,
  dateOfBirth: true,
  emergencyContact: true,
  note: true,
} as const;
type Row = Prisma.ResidentGetPayload<{ select: typeof card }>;
function summary({ userId, ...fields }: Row) {
  return { ...fields, linked: !!userId };
}
type Full = Prisma.ResidentGetPayload<{ select: typeof detail }>;
function view({ dateOfBirth, ...row }: Full) {
  return {
    ...summary(row),
    dateOfBirth: dateOfBirth?.toISOString().slice(0, 10) ?? null,
  };
}
const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).format(
    new Date(),
  );
async function find(tx: Tx, ownerId: string, id: string) {
  const row = await tx.resident.findFirst({
    where: { id, ownerId },
    select: detail,
  });
  if (!row) throw new NotFoundException("Không tìm thấy hồ sơ cư dân.");
  return row;
}
async function matches(
  tx: Tx,
  ownerId: string,
  { phone, email, excludeId }: z.infer<typeof residentCheck>,
) {
  if (!phone && !email) return [];
  const OR: Prisma.ResidentWhereInput[] = [];
  if (phone)
    OR.push({
      phone: {
        in: phone.startsWith("0") ? [phone, "+84" + phone.slice(1)] : [phone],
      },
    });
  if (email) OR.push({ email: { equals: email, mode: "insensitive" } });
  return (
    await tx.resident.findMany({
      where: { ownerId, ...(excludeId ? { id: { not: excludeId } } : {}), OR },
      select: card,
      orderBy: { fullName: "asc" },
    })
  ).map(summary);
}
async function lock(tx: Tx, ownerId: string, id?: string) {
  // Serialize duplicate detection with writes for this landlord only.
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(601,hashtext(${ownerId}))`;
  if (id)
    await tx.$queryRaw`SELECT id FROM "Resident" WHERE id=${id}::uuid AND "ownerId"=${ownerId}::uuid FOR UPDATE`;
}
async function audit(
  tx: Tx,
  actorId: string,
  entityId: string,
  action: string,
) {
  await tx.auditLog.create({
    data: { actorId, entityId, entityType: "Resident", action },
  });
}
@Injectable()
export class ResidentsService {
  constructor(private db: Database) {}
  async list(
    ownerId: string,
    { q, status, page, limit }: z.infer<typeof residentFilter>,
  ) {
    const digits = q?.replace(/[ ().-]/g, "").replace(/^\+84/, "0");
    const where: Prisma.ResidentWhereInput = {
      ownerId,
      archivedAt:
        status === "ALL"
          ? undefined
          : status === "ACTIVE"
            ? null
            : { not: null },
      ...(q
        ? {
            OR: [
              { fullName: { contains: q, mode: "insensitive" } },
              { email: { contains: q, mode: "insensitive" } },
              ...(digits ? [{ phone: { contains: digits } }] : []),
            ],
          }
        : {}),
    };
    const [items, total] = await this.db.$transaction(
      [
        this.db.resident.findMany({
          where,
          select: card,
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.db.resident.count({ where }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return { items: items.map(summary), total, page, limit };
  }
  async get(ownerId: string, id: string) {
    return view(await find(this.db, ownerId, id));
  }
  async check(ownerId: string, input: z.infer<typeof residentCheck>) {
    if (input.excludeId) await find(this.db, ownerId, input.excludeId);
    return matches(this.db, ownerId, input);
  }
  save(
    ownerId: string,
    input: ResidentInput | z.infer<typeof residentPatch>,
    id?: string,
  ) {
    return this.db.$transaction(async (tx) => {
      await lock(tx, ownerId, id);
      const current = id ? await find(tx, ownerId, id) : null;
      const {
        acknowledged = [],
        dateOfBirth,
        updatedAt,
        ...fields
      } = input as z.infer<typeof residentPatch>;
      if (current) {
        version(current.updatedAt, updatedAt);
        if (current.archivedAt)
          throw new ConflictException("Khôi phục hồ sơ trước khi chỉnh sửa.");
      }
      if (
        dateOfBirth &&
        (dateOfBirth > today() || dateOfBirth.startsWith("0000"))
      )
        throw new BadRequestException("Ngày sinh không hợp lệ.");
      const contact = {
        email: fields.email === undefined ? current?.email : fields.email,
        phone: fields.phone === undefined ? current?.phone : fields.phone,
      };
      if (
        !current ||
        contact.email !== current.email ||
        contact.phone !== current.phone
      ) {
        const duplicates = await matches(tx, ownerId, {
          ...contact,
          excludeId: id,
        });
        if (duplicates.some((r) => !acknowledged.includes(r.id)))
          throw new ConflictException({
            reason: "DUPLICATE_RESIDENT",
            message:
              "Email hoặc số điện thoại trùng với hồ sơ khác. Hãy kiểm tra trước khi lưu.",
          });
      }
      // Restoring a previous address must never reactivate an old invitation.
      if (current && contact.email !== current.email) {
        await tx.residentInvitation.updateMany({
          where: { residentId: current.id, status: "PENDING" },
          data: { status: "REVOKED", revokedAt: new Date() },
        });
        await tx.contractMember.updateMany({
          where: { residentId: current.id, confirmationStatus: "INVITED" },
          data: { confirmationStatus: "UNCONFIRMED" },
        });
      }
      const data = {
        ...fields,
        dateOfBirth: dateOfBirth
          ? new Date(dateOfBirth)
          : dateOfBirth === null
            ? null
            : undefined,
      };
      const row = current
        ? await tx.resident.update({
            where: { id: current.id, ownerId },
            data: { ...data, updatedAt: nextTime(current.updatedAt) },
            select: detail,
          })
        : await tx.resident.create({
            data: {
              ...data,
              fullName: (input as ResidentInput).fullName,
              ownerId,
            },
            select: detail,
          });
      await audit(
        tx,
        ownerId,
        row.id,
        current ? "RESIDENT_UPDATE" : "RESIDENT_CREATE",
      );
      return view(row);
    });
  }
  archive(
    ownerId: string,
    id: string,
    { updatedAt, archived }: z.infer<typeof residentArchive>,
  ) {
    return this.db.$transaction(async (tx) => {
      await lock(tx, ownerId, id);
      const current = await find(tx, ownerId, id);
      version(current.updatedAt, updatedAt);
      if (!!current.archivedAt === archived)
        throw new ConflictException("Trạng thái này đã được áp dụng.");
      if (
        archived &&
        (await tx.contractMember.findFirst({
          where: {
            residentId: id,
            contract: { status: { in: ["ACTIVE", "SCHEDULED"] } },
            OR: [
              { moveOutDate: null },
              { moveOutDate: { gt: new Date(today()) } },
            ],
          },
          select: { id: true },
        }))
      )
        throw new ConflictException(
          "Cư dân đang ở hoặc có lịch nhận phòng. Hãy xử lý lịch cư trú trước.",
        );
      const row = await tx.resident.update({
        where: { id, ownerId },
        data: {
          archivedAt: archived ? new Date() : null,
          updatedAt: nextTime(current.updatedAt),
        },
        select: detail,
      });
      await audit(
        tx,
        ownerId,
        id,
        archived ? "RESIDENT_ARCHIVE" : "RESIDENT_RESTORE",
      );
      return view(row);
    });
  }
}
