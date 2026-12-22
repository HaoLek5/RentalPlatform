import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { Gallery, GalleryEdit } from "@rent/shared";
import { Database } from "../../database";
import { type Tx } from "../unit-store";
import { changed, resolveTarget, type Target, type Asset } from "./target";
import { encodePhoto, ImageStore } from "./image-store";

const missing = () =>
  new NotFoundException("Không tìm thấy ảnh của tài sản này.");
const orderBy = [{ sortOrder: "asc" as const }, { mediaId: "asc" as const }];
const selection = {
  isCover: true,
  mediaId: true,
  sortOrder: true,
  media: { select: { width: true, height: true } },
};
async function links(tx: Tx, a: Asset) {
  const media = { uploaderId: a.ownerId, deletedAt: null };
  return a.child
    ? tx.unitMedia.findMany({
        where: { unitId: a.id, media },
        select: selection,
        orderBy,
      })
    : tx.propertyMedia.findMany({
        where: { propertyId: a.id, media },
        select: selection,
        orderBy,
      });
}
async function gallery(tx: Tx, target: Target): Promise<Gallery> {
  const a = await resolveTarget(tx, target);
  return {
    updatedAt: a.updatedAt.toISOString(),
    items: (await links(tx, a)).map((v) => ({
      id: v.mediaId,
      isCover: v.isCover,
      ...v.media,
    })),
  };
}
async function setOrder(tx: Tx, a: Asset, ids: string[], coverId: string) {
  // Release the partial unique index before assigning the next cover.
  if (a.child)
    await tx.unitMedia.updateMany({
      where: { unitId: a.id, isCover: true },
      data: { isCover: false },
    });
  else
    await tx.propertyMedia.updateMany({
      where: { propertyId: a.id, isCover: true },
      data: { isCover: false },
    });
  for (const [sortOrder, mediaId] of ids.entries()) {
    const data = { sortOrder, isCover: mediaId === coverId };
    if (a.child)
      await tx.unitMedia.update({
        where: { unitId_mediaId: { unitId: a.id, mediaId } },
        data,
      });
    else
      await tx.propertyMedia.update({
        where: { propertyId_mediaId: { propertyId: a.id, mediaId } },
        data,
      });
  }
}
@Injectable()
export class MediaService {
  constructor(
    private db: Database,
    private files: ImageStore,
  ) {}
  list(target: Target) {
    return this.db.$transaction((tx) => gallery(tx, target), {
      isolationLevel: "RepeatableRead",
    });
  }
  async read(target: Target, mediaId: string) {
    const media = { uploaderId: target.ownerId, deletedAt: null };
    const select = { media: { select: { storageKey: true } } };
    const ownerId = target.ownerId;
    const link =
      target.kind === "units"
        ? await this.db.unitMedia.findFirst({
            where: {
              unitId: target.id,
              mediaId,
              media,
              unit: { property: { ownerId } },
            },
            select,
          })
        : await this.db.propertyMedia.findFirst({
            where: {
              propertyId: target.id,
              mediaId,
              media,
              property: { ownerId },
            },
            select,
          });
    if (!link) throw missing();
    return this.files.get(link.media.storageKey);
  }
  private async cleanup(key: string) {
    try {
      await this.files.remove(key);
    } catch {
      Logger.warn("Không thể dọn tệp ảnh riêng tư.", "MediaService");
    }
  }
  async upload(target: Target, updatedAt: string, buffer?: Buffer) {
    if (!buffer?.length) throw new BadRequestException("Hãy chọn tệp ảnh.");
    await resolveTarget(this.db, target);
    const { data, info } = await encodePhoto(buffer);
    const storageKey = randomUUID() + ".webp";
    await this.files.put(storageKey, data);
    try {
      return await this.db.$transaction(async (tx) => {
        const a = await resolveTarget(tx, target, updatedAt);
        const current = await links(tx, a);
        const asset = await tx.mediaAsset.create({
          data: {
            storageKey,
            uploaderId: a.ownerId,
            mimeType: "image/webp",
            sizeBytes: BigInt(data.length),
            width: info.width,
            height: info.height,
            visibility: "PRIVATE",
          },
        });
        const link = {
          mediaId: asset.id,
          sortOrder: (current.at(-1)?.sortOrder ?? -1) + 1,
          isCover: !current.length,
        };
        if (a.child)
          await tx.unitMedia.create({ data: { unitId: a.id, ...link } });
        else
          await tx.propertyMedia.create({
            data: { propertyId: a.id, ...link },
          });
        await changed(tx, a, "MEDIA_UPLOAD", [asset.id]);
        return gallery(tx, target);
      });
    } catch (error) {
      // On an ambiguous commit, only discard a file when the database confirms it is unreferenced.
      const existing = await this.db.mediaAsset
        .findUnique({ where: { storageKey }, select: { id: true } })
        .catch(() => undefined);
      if (existing === null) await this.cleanup(storageKey);
      throw error;
    }
  }
  edit(target: Target, { updatedAt, ids, coverId }: GalleryEdit) {
    return this.db.$transaction(async (tx) => {
      const a = await resolveTarget(tx, target, updatedAt);
      const current = new Set((await links(tx, a)).map((r) => r.mediaId));
      if (current.size !== ids.length || ids.some((id) => !current.has(id)))
        throw new ConflictException("Danh sách ảnh không khớp với tài sản.");
      await setOrder(tx, a, ids, coverId);
      await changed(tx, a, "MEDIA_ORDER", ids);
      return gallery(tx, target);
    });
  }
  async detach(target: Target, mediaId: string, updatedAt: string) {
    const result = await this.db.$transaction(async (tx) => {
      const a = await resolveTarget(tx, target, updatedAt);
      const current = await links(tx, a);
      const link = current.find((v) => v.mediaId === mediaId);
      if (!link) throw missing();
      await tx.$queryRaw`SELECT id FROM "MediaAsset" WHERE id=${mediaId}::uuid FOR UPDATE`;
      if (
        await tx.roomShareMedia.findFirst({
          where: { mediaId, roomShare: { status: "PUBLISHED" } },
          select: { roomShareId: true },
        })
      )
        throw new ConflictException(
          "Ảnh đang dùng trên trang phòng. Hãy đổi ảnh hoặc thu hồi liên kết trước khi gỡ.",
        );
      if (a.child)
        await tx.unitMedia.delete({
          where: { unitId_mediaId: { unitId: a.id, mediaId } },
        });
      else
        await tx.propertyMedia.delete({
          where: { propertyId_mediaId: { propertyId: a.id, mediaId } },
        });
      const ids = current.map((r) => r.mediaId).filter((id) => id !== mediaId);
      if (link.isCover && ids.length) await setOrder(tx, a, ids, ids[0]);
      const file = await tx.mediaAsset.findUniqueOrThrow({
        where: { id: mediaId },
        select: { storageKey: true, _count: true },
      });
      const orphan = Object.values(file._count).every((n) => n === 0);
      if (orphan)
        await tx.mediaAsset.update({
          where: { id: mediaId },
          data: { deletedAt: new Date() },
        });
      await changed(tx, a, "MEDIA_DETACH", [mediaId]);
      return {
        data: await gallery(tx, target),
        cleanup: orphan ? file.storageKey : null,
      };
    });
    if (result.cleanup) await this.cleanup(result.cleanup);
    return result.data;
  }
}
