import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  OnModuleDestroy,
} from "@nestjs/common";
import { Prisma } from "@rent/database";
import type { RepairResponse } from "@rent/shared";
import { Database } from "../database";
import { nextTime, version, type Tx } from "../properties/unit-store";
import { scope } from "./maintenance.service";

const waiting = ["PENDING_CONFIRMATION", "DISPUTED"] as const;
const missing = () => new NotFoundException("Không tìm thấy yêu cầu.");
const conflict = () =>
  new ConflictException("Hãy kiểm tra trạng thái, chi phí và tải lại yêu cầu.");
const due = () =>
  ({
    status: "RESOLVED",
    resolvedAt: { lte: new Date(Date.now() - 72 * 3600000) },
    costStatus: { notIn: [...waiting] },
  }) satisfies Prisma.MaintenanceRequestWhereInput;

async function finish(
  tx: Tx,
  id: string,
  actor: string | null,
  reply?: RepairResponse,
) {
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
  if (reply) version(row.updatedAt, reply.updatedAt);
  const reopen = reply?.action === "REOPEN";
  const time = nextTime(row.updatedAt);
  const changed = await tx.maintenanceRequest.updateMany({
    where: {
      id,
      updatedAt: row.updatedAt,
      ...(!reply
        ? due()
        : {
            status: "RESOLVED",
            ...(!reopen ? { costStatus: { notIn: [...waiting] } } : {}),
          }),
    },
    data: reopen
      ? {
          status: "REOPENED",
          updatedAt: time,
          resolvedAt: null,
          resolutionNote: reply.reason,
        }
      : { status: "CLOSED", updatedAt: time, closedAt: time },
  });
  if (!changed.count) {
    if (reply) throw conflict();
    return;
  }
  const action = reply?.action ?? "AUTO_CLOSE";
  await tx.auditLog.create({
    data: {
      actorId: actor,
      entityType: "MaintenanceRequest",
      entityId: id,
      action: "MAINTENANCE_" + action,
      reason: reopen ? reply.reason : null,
      createdAt: time,
      afterData: { status: reopen ? "REOPENED" : "CLOSED" },
    },
  });
  const users = actor
    ? [row.contract.createdById]
    : [row.contract.createdById, row.reportedById];
  await tx.notification.createMany({
    data: users.map((userId) => ({
      userId,
      type: "MAINTENANCE" as const,
      title: "Cập nhật bảo trì",
      message: reopen
        ? "Cư dân yêu cầu xử lý lại."
        : reply
          ? "Cư dân đã xác nhận kết quả."
          : "Yêu cầu đã tự đóng sau 72 giờ.",
      data: { contractId: row.contractId, requestId: id },
      deduplicationKey:
        "repair:" + id + ":" + userId + ":" + time.toISOString(),
    })),
  });
  return { id, status: reopen ? "REOPENED" : "CLOSED" };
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
          await this.db.$transaction((tx) => finish(tx, row.id, null));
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
  async reply(
    actor: string,
    contractId: string,
    id: string,
    input: RepairResponse,
  ) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Contract" WHERE id=${contractId}::uuid FOR UPDATE`;
      const { owner, where } = await scope(tx, actor, contractId);
      if (
        owner === actor ||
        !(await tx.maintenanceRequest.findFirst({
          where: { id, ...where },
          select: { id: true },
        }))
      )
        throw missing();
      return finish(tx, id, actor, input);
    });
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
