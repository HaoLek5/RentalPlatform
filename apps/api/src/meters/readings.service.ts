import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Prisma } from "@rent/database";
import {
  monthVN,
  type readingBatch,
  type tenantEntry,
  type reviewEntry,
  type ReadingRow,
} from "@rent/shared";
import type { z } from "zod";
import { Database } from "../database";
import {
  property,
  version,
  nextTime,
  log,
  type Tx,
} from "../properties/unit-store";
import { encodePhoto, ImageStore } from "../properties/assets/image-store";
import {
  residentScope,
  missing,
  periodDate,
  sheet,
  vnDate,
} from "./reading-sheet";

function validate(
  row: ReadingRow,
  item: z.infer<typeof tenantEntry>["value"],
  at: Date,
) {
  const fail = (message: string) => {
    throw new ConflictException(
      row.room +
        " · " +
        (row.type === "WATER" ? "Nước" : "Điện") +
        " · " +
        message,
    );
  };
  if (row.blocked) fail(row.blocked);
  if (row.entry && row.entry.status !== "REJECTED")
    fail("Kỳ này đã có chỉ số.");
  if (!row.previousAt || +at <= Date.parse(row.previousAt))
    fail("Thời điểm phải sau mốc đã duyệt.");
  if (row.previous === null || new Prisma.Decimal(item).lt(row.previous))
    fail("Chỉ số phải từ " + row.previous + " trở lên.");
}
async function save(
  tx: Tx,
  actor: string,
  row: ReadingRow,
  value: string,
  at: Date,
  period: string,
  photoId?: string,
) {
  validate(row, value, at);
  const r = await tx.meterReading.create({
    data: {
      meterId: row.meterId,
      contractId: row.contractId,
      readingAt: at,
      billingPeriod: periodDate(period),
      readingType: "PERIODIC",
      submittedValue: value,
      submittedById: actor,
      ...(photoId
        ? { photoId, source: "TENANT", status: "PENDING" }
        : {
            approvedValue: value,
            approvedById: actor,
            approvedAt: new Date(),
            source: "LANDLORD",
            status: "APPROVED",
          }),
    },
  });
  await tx.meter.update({
    where: { id: row.meterId },
    data: { updatedAt: nextTime(new Date(row.updatedAt)) },
  });
  await log(
    tx,
    actor,
    r.id,
    photoId ? "READING_SUBMIT" : "READING_DIRECT",
    { meterId: row.meterId, period },
    "MeterReading",
  );
  return { id: r.id };
}
@Injectable()
export class Readings {
  constructor(
    private db: Database,
    private images: ImageStore,
  ) {}
  list(owner: string, propertyId: string, period: string) {
    return this.db.$transaction((tx) => sheet(tx, owner, propertyId, period), {
      isolationLevel: "RepeatableRead",
    });
  }
  tenant(userId: string, id: string) {
    return this.db.$transaction(
      async (tx) => {
        const { owner, propertyId } = await residentScope(tx, userId, id);
        const period = monthVN();
        return {
          period,
          rows: await sheet(tx, owner, propertyId, period, { id, userId }),
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  batch(
    owner: string,
    propertyId: string,
    input: z.infer<typeof readingBatch>,
  ) {
    const at = new Date(input.at);
    if (+at > Date.now() || vnDate(at).slice(0, 7) !== input.period)
      throw new BadRequestException(
        "Ngày giờ ghi phải trong tháng đã chọn và không ở tương lai.",
      );
    return this.db.$transaction(
      async (tx) => {
        const rows = await sheet(
          tx,
          owner,
          propertyId,
          input.period,
          undefined,
          true,
          at,
        );
        const available = new Map(rows.map((r) => [r.meterId, r]));
        for (const item of input.items) {
          const row = available.get(item.meterId);
          if (!row || row.contractId !== item.contractId)
            throw new ConflictException(
              "Phòng đã đổi hợp đồng hoặc bị nhập trùng. Hãy tải lại bảng.",
            );
          available.delete(item.meterId);
          version(new Date(row.updatedAt), item.updatedAt);
          await save(tx, owner, row, item.value, at, input.period);
        }
        return { count: input.items.length };
      },
      { timeout: 15000 },
    );
  }
  async submit(
    userId: string,
    input: z.infer<typeof tenantEntry>,
    file?: Buffer,
  ) {
    if (!file?.length) throw new BadRequestException("Cần ảnh chụp đồng hồ.");
    if (input.period !== monthVN())
      throw new BadRequestException(
        "Bạn chỉ có thể gửi chỉ số tháng hiện tại.",
      );
    const id = input.contractId;
    const { owner, propertyId } = await residentScope(this.db, userId, id);
    const { data, info } = await encodePhoto(file);
    const key = randomUUID() + ".webp";
    await this.images.put(key, data);
    try {
      return await this.db.$transaction(async (tx) => {
        const rows = await sheet(
          tx,
          owner,
          propertyId,
          input.period,
          { id, userId },
          true,
          new Date(),
        );
        const row = rows.find((r) => r.meterId === input.meterId);
        if (!row) throw missing();
        version(new Date(row.updatedAt), input.updatedAt);
        const asset = await tx.mediaAsset.create({
          data: {
            storageKey: key,
            uploaderId: userId,
            mimeType: "image/webp",
            sizeBytes: BigInt(data.length),
            width: info.width,
            height: info.height,
            visibility: "PRIVATE",
          },
        });
        const at = new Date();
        if (vnDate(at).slice(0, 7) !== input.period)
          throw new ConflictException("Kỳ ghi đã thay đổi.");
        return save(tx, userId, row, input.value, at, input.period, asset.id);
      });
    } catch (e) {
      await this.images.remove(key);
      throw e;
    }
  }
  async photo(actor: string, id: string) {
    const r = await this.db.meterReading.findFirst({
      where: {
        id,
        readingType: "PERIODIC",
        photo: { deletedAt: null, visibility: "PRIVATE" },
      },
      select: {
        contractId: true,
        submittedById: true,
        photo: { select: { storageKey: true, uploaderId: true } },
        meter: {
          select: {
            unitId: true,
            unit: { select: { property: { select: { ownerId: true } } } },
          },
        },
        contract: { select: { unitId: true } },
      },
    });
    if (
      !r?.photo ||
      !r.contractId ||
      r.contract?.unitId !== r.meter.unitId ||
      r.photo.uploaderId !== r.submittedById
    )
      throw missing();
    if (r.meter.unit.property.ownerId !== actor) {
      if (actor !== r.submittedById) throw missing();
      await residentScope(this.db, actor, r.contractId);
    }
    return this.images.get(r.photo.storageKey);
  }
  decide(owner: string, id: string, input: z.infer<typeof reviewEntry>) {
    return this.db.$transaction(async (tx) => {
      const ref = await tx.meterReading.findFirst({
        where: {
          id,
          readingType: "PERIODIC",
          meter: { unit: { property: { ownerId: owner } } },
        },
        select: {
          meter: { select: { unit: { select: { propertyId: true } } } },
        },
      });
      if (!ref) throw missing();
      await property(tx, owner, ref.meter.unit.propertyId, true);
      const r = await tx.meterReading.findUniqueOrThrow({
        where: { id },
        include: {
          meter: true,
          contract: { select: { unitId: true, status: true } },
        },
      });
      if (
        !r.contract ||
        r.contract.unitId !== r.meter.unitId ||
        r.contract.status !== "ACTIVE"
      )
        throw missing();
      version(r.updatedAt, input.updatedAt);
      const correct = input.action === "CORRECT",
        reject = input.action === "REJECT";
      if (r.status !== (correct ? "APPROVED" : "PENDING"))
        throw new ConflictException("Chỉ số đã được xử lý.");
      const value = input.value;
      const changed = value !== undefined && !r.submittedValue.equals(value);
      if ((correct || reject || changed) && !input.reason)
        throw new BadRequestException("Cần ghi lý do.");
      if (!reject && !value) throw new BadRequestException("Cần chỉ số duyệt.");
      const now = new Date();
      let result = id;
      if (reject) {
        await tx.meterReading.update({
          where: { id },
          data: {
            status: "REJECTED",
            rejectionReason: input.reason,
            updatedAt: nextTime(r.updatedAt),
          },
        });
      } else {
        const bounds = {
          meterId: r.meterId,
          id: { not: id },
          status: "APPROVED",
        } as const;
        const inconsistent = await tx.meterReading.count({
          where: {
            ...bounds,
            OR: [
              { readingAt: { lte: r.readingAt }, approvedValue: { gt: value } },
              { readingAt: { gte: r.readingAt }, approvedValue: { lt: value } },
            ],
          },
        });
        if (inconsistent || r.meter.initialValue.gt(value!))
          throw new ConflictException(
            "Chỉ số phải nằm giữa các mốc đã duyệt trong cùng chu kỳ.",
          );
        const approval = {
          approvedValue: value!,
          approvedById: owner,
          approvedAt: now,
          adjustmentReason: input.reason || null,
          status: "APPROVED",
        } as const;
        if (correct) {
          if (r.approvedValue?.equals(value!))
            throw new BadRequestException(
              "Giá trị điều chỉnh cần khác số đã duyệt.",
            );
          if (
            await tx.invoiceItem.count({
              where: { OR: [{ startReadingId: id }, { endReadingId: id }] },
            })
          )
            throw new ConflictException("Chỉ số đã dùng trong hóa đơn.");
          await tx.meterReading.update({
            where: { id },
            data: { status: "SUPERSEDED" },
          });
          const replacement = await tx.meterReading.create({
            data: {
              ...approval,
              meterId: r.meterId,
              contractId: r.contractId,
              readingType: "PERIODIC",
              readingAt: r.readingAt,
              billingPeriod: r.billingPeriod,
              submittedValue: r.submittedValue,
              submittedById: r.submittedById,
              source: r.source,
              photoId: r.photoId,
              supersedesId: id,
            },
          });
          result = replacement.id;
        } else
          await tx.meterReading.update({
            where: { id },
            data: { ...approval, updatedAt: nextTime(r.updatedAt) },
          });
      }
      await tx.meter.update({
        where: { id: r.meterId },
        data: { updatedAt: nextTime(r.meter.updatedAt) },
      });
      await log(
        tx,
        owner,
        result,
        "READING_" + input.action,
        { originalId: id, meterId: r.meterId },
        "MeterReading",
      );
      return { id: result };
    });
  }
}
