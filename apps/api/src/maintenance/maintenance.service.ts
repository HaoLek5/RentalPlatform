import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Prisma } from "@rent/database";
import type { RepairInput, RepairView } from "@rent/shared";
import { Database } from "../database";
import type { Tx } from "../properties/unit-store";
import { today } from "../contracts/lease-view";
import { ImageStore, encodePhoto } from "../properties/assets/image-store";

const missing = () =>
  new NotFoundException("Không tìm thấy yêu cầu hoặc hợp đồng phù hợp.");
async function scope(tx: Tx, actor: string, id: string) {
  const day = today();
  const contract = await tx.contract.findUnique({
    where: { id },
    select: {
      createdById: true,
      unit: { select: { property: { select: { ownerId: true } } } },
    },
  });
  if (!contract || contract.createdById !== contract.unit.property.ownerId)
    throw missing();
  const owner = contract.createdById;
  if (actor === owner) return { owner, where: { contractId: id } };
  const resident = await tx.contractMember.findFirst({
    where: {
      contractId: id,
      confirmedById: actor,
      confirmationStatus: "CONFIRMED",
      resident: { userId: actor, ownerId: owner },
      moveInDate: { lte: day },
      OR: [{ moveOutDate: null }, { moveOutDate: { gt: day } }],
      contract: {
        status: "ACTIVE",
        actualMoveInDate: { lte: day },
        actualMoveOutDate: null,
      },
    },
    select: { id: true },
  });
  if (!resident) throw missing();
  return { owner, where: { contractId: id, reportedById: actor } };
}
@Injectable()
export class MaintenanceService {
  constructor(
    private db: Database,
    private images: ImageStore,
  ) {}
  async list(actor: string, id: string): Promise<RepairView[]> {
    return this.db.$transaction(
      async (tx) => {
        const { where } = await scope(tx, actor, id);
        const rows = await tx.maintenanceRequest.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          select: {
            id: true,
            title: true,
            description: true,
            category: true,
            location: true,
            priority: true,
            preferredTime: true,
            status: true,
            resolutionNote: true,
            createdAt: true,
            updatedAt: true,
            maintenanceMediaAsRequest: {
              select: { mediaId: true },
              orderBy: { sortOrder: "asc" },
            },
          },
        });
        return rows.map(
          ({ maintenanceMediaAsRequest, createdAt, updatedAt, ...r }) => ({
            ...r,
            photos: maintenanceMediaAsRequest.map((m) => m.mediaId),
            createdAt: createdAt.toISOString(),
            updatedAt: updatedAt.toISOString(),
          }),
        );
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  async photo(actor: string, id: string, requestId: string, mediaId: string) {
    const key = await this.db.$transaction(
      async (tx) => {
        const { where } = await scope(tx, actor, id);
        const link = await tx.maintenanceMedia.findFirst({
          where: {
            requestId,
            mediaId,
            request: where,
            media: { visibility: "PRIVATE" },
          },
          select: { media: { select: { storageKey: true } } },
        });
        if (!link) throw missing();
        return link.media.storageKey;
      },
      { isolationLevel: "RepeatableRead" },
    );
    return this.images.get(key);
  }
  async submit(actor: string, id: string, input: RepairInput, files: Buffer[]) {
    const access = await scope(this.db, actor, id);
    if (access.owner === actor) throw missing();
    const photos: {
      storageKey: string;
      width: number;
      height: number;
      sizeBytes: bigint;
    }[] = [];
    try {
      // Decode one image at a time and keep only metadata during the transaction.
      for (const bytes of files) {
        const { data, info } = await encodePhoto(bytes);
        const storageKey = randomUUID() + ".webp";
        await this.images.put(storageKey, data);
        photos.push({
          storageKey,
          width: info.width,
          height: info.height,
          sizeBytes: BigInt(data.length),
        });
      }
      return await this.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Contract" WHERE id=${id}::uuid FOR UPDATE`;
        const { owner } = await scope(tx, actor, id);
        if (owner === actor || owner !== access.owner) throw missing();
        const request = await tx.maintenanceRequest.create({
          data: {
            ...input,
            preferredTime: input.preferredTime || null,
            contractId: id,
            reportedById: actor,
            maintenanceMediaAsRequest: {
              create: photos.map((photo, sortOrder) => ({
                sortOrder,
                media: {
                  create: {
                    ...photo,
                    uploaderId: actor,
                    mimeType: "image/webp",
                    visibility: "PRIVATE",
                  },
                },
              })),
            },
          },
          select: { id: true },
        });
        await tx.auditLog.create({
          data: {
            actorId: actor,
            entityType: "MaintenanceRequest",
            entityId: request.id,
            action: "MAINTENANCE_OPEN",
            afterData: {
              status: "OPEN",
              contractId: id,
              photoCount: photos.length,
            },
          },
        });
        await tx.notification.create({
          data: {
            userId: owner,
            type: "MAINTENANCE",
            title: "Yêu cầu bảo trì mới",
            message: input.title,
            data: { contractId: id, requestId: request.id },
            deduplicationKey: "maintenance:open:" + request.id,
          },
        });
        return request;
      });
    } catch (error) {
      await Promise.all(photos.map((p) => this.images.remove(p.storageKey)));
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw new ConflictException(
          "Yêu cầu đã được gửi. Hãy cập nhật danh sách.",
        );
      throw error;
    }
  }
}
