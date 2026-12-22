import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  OnModuleDestroy,
} from "@nestjs/common";
import { Prisma } from "@rent/database";

import { Database } from "../database";
import { nextTime, type Tx } from "../properties/unit-store";
import { scope } from "./maintenance.service";

const waiting = ["PENDING_CONFIRMATION", "DISPUTED"] as const;
const missing = () => new NotFoundException("Không tìm thấy yêu cầu.");

const due = () =>
  ({
    status: "RESOLVED",
    resolvedAt: { lte: new Date(Date.now() - 72 * 3600000) },
    costStatus: { notIn: [...waiting] },
  }) satisfies Prisma.MaintenanceRequestWhereInput;

async function finish(tx: Tx, id: string) {
  const row = await tx.maintenanceRequest.findUniqueOrThrow({
    where: { id },
    select: {
      updatedAt: true,
      status: true,
      costStatus: true,
      contractId: true,
      reportedById: true,
      contract: { select: { createdById: true } },
    },
  });

  const time = nextTime(row.updatedAt);
  const changed = await tx.maintenanceRequest.updateMany({
    where: {
      id,
      updatedAt: row.updatedAt,
      ...due(),
    },
    data: { status: "CLOSED", updatedAt: time, closedAt: time },
  });
  if (!changed.count) {
    return;
  }

  await tx.auditLog.create({
    data: {
      actorId: null,
      entityType: "MaintenanceRequest",
      entityId: id,
      action: "MAINTENANCE_AUTO_CLOSE",
      createdAt: time,
      afterData: { status: "CLOSED" },
    },
  });
  const users = [row.contract.createdById];
  await tx.notification.createMany({
    data: users.map((userId) => ({
      userId,
      type: "MAINTENANCE" as const,
      title: "Cập nhật bảo trì",
      message: "Yêu cầu đã tự đóng sau 72 giờ.",
      data: { contractId: row.contractId, requestId: id },
      deduplicationKey:
        "repair:" + id + ":" + userId + ":" + time.toISOString(),
    })),
  });
}
@Injectable()
export class RepairClosure implements OnModuleInit, OnModuleDestroy {
  constructor(private db: Database) {}
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  onModuleInit() {
    const run = async () => {
      if (this.busy) return;
      this.busy = true;
      try {
        const rows = await this.db.maintenanceRequest.findMany({
          where: due(),
          orderBy: { resolvedAt: "asc" },
          take: 100,
          select: { id: true },
        });
        for (const row of rows)
          await this.db.$transaction((tx) => finish(tx, row.id));
      } catch {
        Logger.error(
          "Không thể tự đóng yêu cầu bảo trì. Sẽ thử lại ở lần kế tiếp.",
          "RepairClosure",
        );
      } finally {
        this.busy = false;
      }
    };
    void run();
    this.timer = setInterval(() => void run(), 60000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async history(actor: string, contractId: string, id: string) {
    return this.db.$transaction(
      async (tx) => {
        const { where } = await scope(tx, actor, contractId);
        if (
          !(await tx.maintenanceRequest.findFirst({
            where: { id, ...where },
            select: { id: true },
          }))
        )
          throw missing();
        return tx.auditLog
          .findMany({
            where: {
              entityType: "MaintenanceRequest",
              entityId: id,
              action: { startsWith: "MAINTENANCE_" },
            },
            select: {
              action: true,
              createdAt: true,
              reason: true,
              afterData: true,
            },
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          })
          .then((rows) =>
            rows.map((r) => ({
              action: r.action,
              at: r.createdAt.toISOString(),
              note:
                r.reason ??
                (r.afterData as { resolutionNote?: string } | null)
                  ?.resolutionNote ??
                null,
            })),
          );
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
}
