import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { localDay, type rateChange } from "@rent/shared";
import type { z } from "zod";
import { Database } from "../database";
import { locked } from "../contracts/lease.service";
import { version, nextTime, log } from "../properties/unit-store";

@Injectable()
export class Rates {
  constructor(private db: Database) {}
  change(
    ownerId: string,
    id: string,
    feeId: string,
    input: z.infer<typeof rateChange>,
  ) {
    return this.db.$transaction(async (tx) => {
      const { c, parent } = await locked(tx, ownerId, id);
      version(c.updatedAt, input.updatedAt);
      if (!["SCHEDULED", "ACTIVE"].includes(c.status))
        throw new ConflictException(
          "Chỉ đổi giá trên hợp đồng đang thuê hoặc chờ bàn giao.",
        );
      const f = await tx.contractService.findFirst({
        where: {
          id: feeId,
          contractId: id,
          service: { propertyId: parent.id },
        },
      });
      if (!f || !f.serviceId)
        throw new NotFoundException("Không tìm thấy khoản phí.");
      const from = new Date(input.effectiveFrom);
      const end = c.confirmedMoveOutDate ?? c.endDate;
      if (
        input.effectiveFrom < localDay() ||
        from <= f.effectiveFrom ||
        (end && from >= end) ||
        f.effectiveTo?.getTime() !== c.endDate?.getTime()
      )
        throw new ConflictException(
          "Chọn ngày từ hôm nay, sau phiên bản cuối và trước ngày kết thúc thuê.",
        );
      if (
        ["INCLUDED", "MANUAL"].includes(f.billingMethod) ||
        f.unitPrice.equals(input.unitPrice)
      )
        throw new ConflictException(
          "Khoản phí không áp dụng thay đổi giá này.",
        );
      if (
        await tx.invoiceItem.count({
          where: {
            contractServiceId: f.id,
            OR: [{ periodEnd: null }, { periodEnd: { gt: from } }],
          },
        })
      )
        throw new ConflictException("Đã có dòng hóa đơn trong khoảng đổi giá.");
      let readingId: string | null = null;
      if (
        f.billingMethod === "METERED" &&
        !input.effectiveFrom.endsWith("-01")
      ) {
        if (f.category !== "WATER" && f.category !== "ELECTRICITY")
          throw new ConflictException("Loại đồng hồ không hợp lệ.");
        const start = new Date(input.effectiveFrom + "T00:00:00+07:00");
        const readings = await tx.meterReading.findMany({
          where: {
            contractId: id,
            meter: { unitId: c.unitId, type: f.category, status: "ACTIVE" },
            readingAt: {
              gte: start,
              lt: new Date(+start + 86400000),
              lte: new Date(),
            },
            readingType: "RATE_CHANGE",
            status: "APPROVED",
            approvedValue: { not: null },
          },
          select: { id: true },
          take: 2,
        });
        if (readings.length !== 1)
          throw new ConflictException(
            "Đổi giá giữa tháng cần đúng một chỉ số đổi giá đã duyệt trong ngày hiệu lực của phòng và hợp đồng này.",
          );
        readingId = readings[0]!.id;
      }
      await tx.contractService.update({
        where: { id: f.id },
        data: { effectiveTo: from },
      });
      const row = await tx.contractService.create({
        data: {
          contractId: id,
          serviceId: f.serviceId,
          name: f.name,
          category: f.category,
          billingMethod: f.billingMethod,
          unitLabel: f.unitLabel,
          quantity: f.quantity,
          prorationPolicy: f.prorationPolicy,
          billingTiming: f.billingTiming,
          unitPrice: input.unitPrice,
          effectiveFrom: from,
          effectiveTo: f.effectiveTo,
          note: input.reason,
        },
      });
      await tx.contract.update({
        where: { id },
        data: { updatedAt: nextTime(c.updatedAt) },
      });
      await log(
        tx,
        ownerId,
        row.id,
        "SERVICE_RATE_CHANGE",
        {
          contractId: id,
          previousId: f.id,
          previousPrice: f.unitPrice.toFixed(),
          readingId,
          ...input,
        },
        "ContractService",
      );
      return { id: row.id };
    });
  }
}
