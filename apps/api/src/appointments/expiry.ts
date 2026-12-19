import { Injectable, Logger } from "@nestjs/common";
import { Database } from "../database";
import { responseWindow } from "@rent/shared";
import type { Tx } from "../properties/unit-store";
export async function expireProposals(tx: Tx, id: string, now: Date) {
  const result = await tx.appointmentReschedule.updateMany({
    where: { appointmentId: id, status: "PENDING" },
    data: { status: "EXPIRED", respondedAt: now },
  });
  if (result.count)
    await tx.auditLog.create({
      data: {
        entityId: id,
        entityType: "Appointment",
        action: "APPOINTMENT_CHANGE_EXPIRE",
      },
    });
}
export async function expireViewings(db: Database) {
  const now = new Date(),
    cutoff = new Date(+now - responseWindow);
  const due = {
    OR: [
      { createdAt: { lte: cutoff } },
      { originalStartAt: { lte: now } },
      { proposedStartAt: { lte: now } },
    ],
  };
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string; expired: boolean }[]>`
 SELECT a.id, (a.status='PENDING' AND (a."startAt"<=${now} OR a."createdAt"<=${cutoff})) AS expired
 FROM "Appointment" a WHERE
 (a.status='PENDING' AND (a."startAt"<=${now} OR a."createdAt"<=${cutoff}))
 OR EXISTS (SELECT 1 FROM "AppointmentReschedule" r WHERE r."appointmentId"=a.id AND r.status='PENDING' AND
 (r."createdAt"<=${cutoff} OR r."originalStartAt"<=${now} OR r."proposedStartAt"<=${now}))
 ORDER BY a.id LIMIT 100 FOR UPDATE OF a SKIP LOCKED`;
    if (!rows.length) return 0;
    const expired = rows.filter((r) => r.expired).map((r) => r.id);
    const ids = rows.map((r) => r.id);
    const proposals = await tx.appointmentReschedule.findMany({
      where: {
        appointmentId: { in: ids },
        status: "PENDING",
        OR: [{ appointmentId: { in: expired } }, due],
      },
      select: { id: true, appointmentId: true },
    });
    await tx.appointmentReschedule.updateMany({
      where: { id: { in: proposals.map((r) => r.id) }, status: "PENDING" },
      data: { status: "EXPIRED", respondedAt: now },
    });
    await tx.appointment.updateMany({
      where: { id: { in: expired }, status: "PENDING" },
      data: { status: "EXPIRED" },
    });
    await tx.auditLog.createMany({
      data: [
        ...expired.map((entityId) => ({
          entityId,
          entityType: "Appointment",
          action: "APPOINTMENT_EXPIRE",
        })),
        ...proposals.map((p) => ({
          entityId: p.appointmentId,
          entityType: "Appointment",
          action: "APPOINTMENT_CHANGE_EXPIRE",
          afterData: { proposalId: p.id },
        })),
      ],
    });
    return rows.length;
  });
}
@Injectable()
export class ExpiryWorker {
  constructor(private db: Database) {}
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  onModuleInit() {
    const run = async () => {
      if (this.running) return;
      this.running = true;
      try {
        while ((await expireViewings(this.db)) === 100) {
          /* continue with the next batch */
        }
      } catch {
        Logger.error(
          "Không thể cập nhật lịch xem phòng quá hạn.",
          "ExpiryWorker",
        );
      } finally {
        this.running = false;
      }
    };
    void run();
    this.timer = setInterval(() => void run(), 60000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
}
