import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Prisma } from "@rent/database";
import {
  draftInput,
  validateDraft,
  type DraftInput,
  type DraftView,
} from "@rent/shared";
import { Database } from "../database";
import { checkLinks } from "../services/catalog";
import {
  unit,
  nextTime,
  version,
  log,
  type Tx,
} from "../properties/unit-store";

const day = (v: Date) => v.toISOString().slice(0, 10);
const missing = () => new NotFoundException("Không tìm thấy hợp đồng nháp.");
const select = {
  id: true,
  code: true,
  startDate: true,
  endDate: true,
  updatedAt: true,
  unit: {
    select: {
      code: true,
      propertyId: true,
      property: { select: { name: true } },
    },
  },
} as const;
function card(c: Prisma.ContractGetPayload<{ select: typeof select }>) {
  return {
    id: c.id,
    code: c.code,
    unitCode: c.unit.code,
    propertyName: c.unit.property.name,
    startDate: day(c.startDate),
    endDate: c.endDate && day(c.endDate),
    updatedAt: c.updatedAt.toISOString(),
  };
}
function scope(ownerId: string) {
  return {
    status: "DRAFT",
    unit: { property: { ownerId } },
    createdById: ownerId,
  } as const;
}
export async function read(
  tx: Tx,
  ownerId: string,
  id: string,
): Promise<DraftView> {
  const c = await tx.contract.findFirst({
    where: { id, ...scope(ownerId) },
    select: {
      ...select,
      unitId: true,
      terms: true,
      depositRequired: true,
      paymentDueDay: true,
      rentTiming: true,
      rentProration: true,
      contractMemberAsContract: {
        orderBy: [{ moveInDate: "asc" }, { id: "asc" }],
        select: {
          residentId: true,
          role: true,
          moveInDate: true,
          moveOutDate: true,
          resident: { select: { fullName: true, ownerId: true } },
        },
      },
      contractRentPeriodAsContract: { select: { monthlyRent: true } },
      contractServiceAsContract: { orderBy: { name: "asc" } },
    },
  });
  if (
    !c ||
    c.contractMemberAsContract.some((m) => m.resident.ownerId !== ownerId)
  )
    throw missing();
  if (
    c.contractRentPeriodAsContract.length !== 1 ||
    c.rentProration === "NOT_APPLICABLE"
  )
    throw new ConflictException("Kiểm tra lại kỳ giá của bản nháp.");
  return {
    ...card(c),
    unitId: c.unitId,
    propertyId: c.unit.propertyId,
    terms: c.terms,
    depositRequired: c.depositRequired.toFixed(),
    paymentDueDay: c.paymentDueDay,
    rentTiming: c.rentTiming,
    rentProration: c.rentProration,
    monthlyRent: c.contractRentPeriodAsContract[0]!.monthlyRent.toFixed(),
    residentNames: Object.fromEntries(
      c.contractMemberAsContract.map((m) => [
        m.residentId,
        m.resident.fullName,
      ]),
    ),
    members: c.contractMemberAsContract.map((m) => ({
      residentId: m.residentId,
      role: m.role,
      moveInDate: day(m.moveInDate),
      moveOutDate: m.moveOutDate && day(m.moveOutDate),
    })),
    fees: c.contractServiceAsContract.map((f) => ({
      ...(f.serviceId ? { serviceId: f.serviceId } : {}),
      name: f.name,
      category: f.category,
      billingMethod: f.billingMethod,
      unitPrice: f.unitPrice.toFixed(),
      unitLabel: f.unitLabel,
      quantity: f.quantity?.toFixed() ?? null,
      prorationPolicy: f.prorationPolicy,
      billingTiming: f.billingTiming,
    })),
  };
}
@Injectable()
export class ContractsService {
  constructor(private db: Database) {}
  async list(
    ownerId: string,
    { page, limit }: { page: number; limit: number },
  ) {
    const where = scope(ownerId);
    const [rows, total] = await this.db.$transaction(
      [
        this.db.contract.findMany({
          where,
          select,
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.db.contract.count({ where }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return { items: rows.map(card), total, page, limit };
  }
  detail(ownerId: string, id: string) {
    return this.db.$transaction((tx) => read(tx, ownerId, id), {
      isolationLevel: "RepeatableRead",
    });
  }
  save(
    ownerId: string,
    source:
      | DraftInput
      | { previousId: string; updatedAt: string; endDate: string | null },
    edit?: { id: string; updatedAt: string },
  ) {
    return this.db.$transaction(async (tx) => {
      const previousContractId =
        "previousId" in source ? source.previousId : undefined;
      const input =
        "previousId" in source
          ? await renewalDraft(tx, ownerId, source)
          : source;
      const {
        unitId,
        startDate,
        endDate,
        members,
        fees,
        monthlyRent,
        ...terms
      } = input;
      const { parent, view } = await unit(tx, ownerId, unitId, true);
      if (parent.status !== "ACTIVE" || view.status !== "READY")
        throw new ConflictException("Cần khu trọ hoạt động và phòng sẵn sàng.");
      const problem = validateDraft(input, view.maxOccupants);
      if (problem) throw new BadRequestException(problem);
      await checkLinks(tx, parent.id, unitId, fees);
      const ids = [...new Set(members.map((m) => m.residentId))];
      const residents = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM "Resident" WHERE "ownerId"=${ownerId}::uuid AND "archivedAt" IS NULL AND id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`;
      if (residents.length !== ids.length)
        throw new BadRequestException(
          "Có cư dân không khả dụng hoặc đã lưu trữ.",
        );
      const data = {
        ...terms,
        startDate: new Date(startDate),
        endDate: endDate ? new Date(endDate) : null,
      };
      let contractId: string;
      if (edit) {
        const row = await tx.contract.findFirst({
          where: { ...scope(ownerId), unitId, id: edit.id },
          select: {
            updatedAt: true,
            previousContractId: true,
            startDate: true,
          },
        });
        if (!row) throw missing();
        if (row.previousContractId && day(row.startDate) !== startDate)
          throw new ConflictException(
            "Kỳ gia hạn phải nối tiếp hợp đồng trước.",
          );
        version(row.updatedAt, edit.updatedAt);
        contractId = edit.id;
        const changed = await tx.contract.updateMany({
          where: { id: contractId, status: "DRAFT", updatedAt: row.updatedAt },
          data: { ...data, updatedAt: nextTime(row.updatedAt) },
        });
        if (!changed.count)
          throw new ConflictException("Bản nháp đã thay đổi.");
        await tx.contractMember.deleteMany({ where: { contractId } });
        await tx.contractRentPeriod.deleteMany({ where: { contractId } });
        await tx.contractService.deleteMany({ where: { contractId } });
      } else {
        const created = await tx.contract.create({
          data: {
            previousContractId,
            ...data,
            unitId,
            createdById: ownerId,
            code:
              "HD-" +
              randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase(),
          },
        });
        contractId = created.id;
      }
      const period = {
        contractId,
        effectiveFrom: data.startDate,
        effectiveTo: data.endDate,
      };
      await tx.contractRentPeriod.create({ data: { ...period, monthlyRent } });
      await tx.contractMember.createMany({
        data: members.map((m) => ({
          ...m,
          contractId,
          moveInDate: new Date(m.moveInDate),
          moveOutDate: m.moveOutDate ? new Date(m.moveOutDate) : data.endDate,
        })),
      });
      if (fees.length)
        await tx.contractService.createMany({
          data: fees.map((f) => ({ ...period, ...f })),
        });
      await log(
        tx,
        ownerId,
        contractId,
        edit ? "DRAFT_UPDATED" : "DRAFT_CREATED",
        { unitId, memberCount: members.length, feeCount: fees.length },
        "Contract",
      );
      return read(tx, ownerId, contractId);
    });
  }
}

async function renewalDraft(
  tx: Tx,
  owner: string,
  request: { previousId: string; updatedAt: string; endDate: string | null },
) {
  const id = request.previousId;
  const where = {
    id,
    createdById: owner,
    unit: { property: { ownerId: owner } },
  };
  const link = await tx.contract.findFirst({ where, select: { unitId: true } });
  if (!link) throw missing();
  await unit(tx, owner, link.unitId, true);
  await tx.$queryRaw`SELECT id FROM "Contract" WHERE id=${id}::uuid FOR UPDATE`;
  const old = await tx.contract.findFirstOrThrow({
    where,
    include: {
      contractMemberAsContract: true,
      contractServiceAsContract: true,
      contractRentPeriodAsContract: true,
    },
  });
  version(old.updatedAt, request.updatedAt);
  if (
    old.status !== "ACTIVE" ||
    !old.endDate ||
    old.confirmedMoveOutDate ||
    old.actualMoveOutDate ||
    (await tx.contractSettlement.count({ where: { contractId: id } }))
  )
    throw new ConflictException(
      "Cần hợp đồng đang thuê có ngày kết thúc và chưa chốt trả phòng.",
    );
  if (
    await tx.contract.count({
      where: { previousContractId: id, status: { not: "CANCELLED" } },
    })
  )
    throw new ConflictException(
      "Đã có hợp đồng kế tiếp. Hãy mở lại bản hiện có.",
    );
  const until = old.endDate,
    startDate = day(until),
    endDate = request.endDate;
  const last = (r: { effectiveFrom: Date; effectiveTo: Date | null }) =>
    r.effectiveFrom < until && (!r.effectiveTo || r.effectiveTo >= until);
  const rent = old.contractRentPeriodAsContract.find(last);
  const parsed = draftInput.safeParse({
    unitId: old.unitId,
    startDate,
    endDate,
    monthlyRent: rent?.monthlyRent.toFixed(),
    depositRequired: old.depositRequired.toFixed(),
    rentTiming: old.rentTiming,
    rentProration: old.rentProration,
    paymentDueDay: old.paymentDueDay,
    terms: old.terms,
    members: old.contractMemberAsContract
      .filter(
        (m) =>
          m.moveInDate < until && (!m.moveOutDate || m.moveOutDate >= until),
      )
      .map((m) => ({
        residentId: m.residentId,
        role: m.role,
        moveInDate: startDate,
        moveOutDate: endDate,
      })),
    fees: old.contractServiceAsContract.filter(last).map((f) => ({
      serviceId: f.serviceId ?? undefined,
      name: f.name,
      category: f.category,
      billingMethod: f.billingMethod,
      unitPrice: f.unitPrice.toFixed(),
      quantity: f.quantity?.toFixed() ?? null,
      unitLabel: f.unitLabel,
      prorationPolicy: f.prorationPolicy,
      billingTiming: f.billingTiming,
    })),
  });
  if (!parsed.success)
    throw new ConflictException(
      "Kiểm tra lại giá, thành viên và phí cuối kỳ trước khi gia hạn.",
    );
  return parsed.data;
}
