import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Logger,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Prisma } from "@rent/database";
import { localDay, type ListingAction, type ListingUnit } from "@rent/shared";
import { closeViewings } from "../appointments/notices";
import { Database } from "../database";
import {
  log,
  nextTime,
  unit,
  version,
  type Tx,
} from "../properties/unit-store";
import { view as serviceView } from "../services/catalog";

const day = (d: Date) => d.toISOString().slice(0, 10);
const duration = 30 * 86400000;
const conflict = () =>
  new ConflictException("Tin đăng đã thay đổi. Hãy tải lại danh sách.");
const media = (owner: string) => ({
  where: { media: { uploaderId: owner, deletedAt: null } },
  orderBy: [
    { isCover: "desc" as const },
    { sortOrder: "asc" as const },
    { mediaId: "asc" as const },
  ],
  select: { mediaId: true },
});
function selection(owner: string) {
  return {
    id: true,
    propertyId: true,
    code: true,
    area: true,
    suggestedRent: true,
    suggestedDeposit: true,
    description: true,
    archivedAt: true,
    operationalStatus: true,
    property: {
      select: {
        name: true,
        status: true,
        propertyMediaAsProperty: media(owner),
      },
    },
    unitMediaAsUnit: media(owner),
    contractAsUnit: {
      where: { status: { in: ["ACTIVE", "SCHEDULED"] } },
      select: { status: true, confirmedMoveOutDate: true, endDate: true },
    },
    roomShareAsUnit: {
      where: { createdById: owner },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      select: {
        id: true,
        slug: true,
        status: true,
        title: true,
        description: true,
        askingRent: true,
        askingDeposit: true,
        availableFrom: true,
        publishedAt: true,
        updatedAt: true,
        expiresAt: true,
        closedAt: true,
        moderationReason: true,
        roomShareMediaAsRoomShare: {
          orderBy: { sortOrder: "asc" },
          select: { mediaId: true },
        },
      },
    },
  } satisfies Prisma.UnitSelect;
}
type Room = Prisma.UnitGetPayload<{ select: ReturnType<typeof selection> }>;
function availability(r: Room) {
  if (
    r.archivedAt ||
    r.operationalStatus !== "READY" ||
    r.property.status !== "ACTIVE"
  )
    return "Khu hoặc phòng chưa sẵn sàng cho thuê.";
  if (r.contractAsUnit.some((c) => c.status === "SCHEDULED"))
    return "Đã có hợp đồng chờ nhận phòng.";
  if (r.roomShareAsUnit.some((l) => l.status === "BLOCKED"))
    return "Tin của phòng đang bị khóa.";
  const active = r.contractAsUnit.find((c) => c.status === "ACTIVE");
  if (!active) return null;
  const end = active.confirmedMoveOutDate ?? active.endDate;
  if (!end) return "Chưa xác định ngày trả phòng.";
  const span = +end - Date.parse(localDay());
  if (span <= 0) return "Đang chờ khách cũ bàn giao phòng.";
  if (span > duration) return "Còn hơn 30 ngày mới đến ngày trả phòng.";
  return null;
}
function present(r: Room): ListingUnit {
  const active = r.contractAsUnit.find((c) => c.status === "ACTIVE");
  const end = active?.confirmedMoveOutDate ?? active?.endDate;
  const blocker = availability(r);
  return {
    id: r.id,
    propertyId: r.propertyId,
    property: r.property.name,
    code: r.code,
    area: r.area.toFixed(),
    rent: r.suggestedRent.toFixed(),
    deposit: r.suggestedDeposit?.toFixed() ?? null,
    description: r.description ?? "",
    blocker,
    earliest: blocker ? null : end ? day(end) : localDay(),
    photos: [
      ...r.unitMediaAsUnit.map((m) => ({
        id: m.mediaId,
        source: "units" as const,
      })),
      ...r.property.propertyMediaAsProperty.map((m) => ({
        id: m.mediaId,
        source: "properties" as const,
      })),
    ],
    listings: r.roomShareAsUnit.map(
      ({
        roomShareMediaAsRoomShare,
        askingRent,
        askingDeposit,
        availableFrom,
        updatedAt,
        publishedAt,
        expiresAt,
        closedAt,
        ...l
      }) => ({
        ...l,
        askingRent: askingRent.toFixed(),
        askingDeposit: askingDeposit?.toFixed() ?? null,
        availableFrom: day(availableFrom),
        updatedAt: updatedAt.toISOString(),
        publishedAt: publishedAt?.toISOString() ?? null,
        expiresAt: expiresAt?.toISOString() ?? null,
        closedAt: closedAt?.toISOString() ?? null,
        photos: roomShareMediaAsRoomShare.map((m) => m.mediaId),
      }),
    ),
  };
}
async function fees(tx: Tx, propertyId: string, unitId: string) {
  const rows = await tx.service.findMany({
    where: { propertyId, code: { startsWith: "DV-" }, isActive: true },
    include: { unitServiceAsService: { where: { unitId } } },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  return rows.flatMap((row) => {
    const fee = serviceView(row).effective;
    return fee ? [fee] : [];
  });
}
@Injectable()
export class ListingsService {
  constructor(private db: Database) {}
  private timer?: ReturnType<typeof setInterval>;
  onModuleInit() {
    const run = async () => {
      try {
        const now = new Date();
        await this.db.$transaction(async (tx) => {
          const expired = await tx.roomShare.updateManyAndReturn({
            select: { id: true },
            where: {
              status: { in: ["PUBLISHED", "PAUSED"] },
              expiresAt: { lte: now },
            },
            data: {
              status: "EXPIRED",
              closedAt: now,
              closureReason: "EXPIRED",
            },
          });
          await closeViewings(
            tx,
            "EXPIRED",
            expired.map((r) => r.id),
            now,
          );
        });
      } catch {
        Logger.error("Chưa cập nhật được hạn tin cho thuê.", "ListingsService");
      }
    };
    void run();
    this.timer = setInterval(() => void run(), 60000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async list(owner: string) {
    const rows = await this.db.unit.findMany({
      where: {
        property: { ownerId: owner },
        OR: [
          { archivedAt: null },
          { roomShareAsUnit: { some: { createdById: owner } } },
        ],
      },
      select: selection(owner),
      orderBy: [{ property: { name: "asc" } }, { code: "asc" }, { id: "asc" }],
    });
    return rows.map(present);
  }
  async change(owner: string, unitId: string, input: ListingAction) {
    try {
      return await this.db.$transaction(async (tx) => {
        await unit(tx, owner, unitId, true);
        const raw = await tx.unit.findFirst({
          where: { id: unitId, property: { ownerId: owner } },
          select: selection(owner),
        });
        if (!raw) throw new NotFoundException("Không tìm thấy phòng.");
        const r = present(raw);
        const ref = "current" in input ? input.current : input;
        const old = ref
          ? raw.roomShareAsUnit.find((l) => l.id === ref.id)
          : undefined;
        if (ref) {
          if (!old) throw conflict();
          version(old.updatedAt, ref.updatedAt);
        }
        const now = new Date();
        const updatedAt = old ? nextTime(old.updatedAt) : now;
        if (!("current" in input)) {
          if (
            !old ||
            !["DRAFT", "PUBLISHED", "PAUSED", "EXPIRED"].includes(old.status)
          )
            throw conflict();
          if (input.action === "PAUSE" && old.status !== "PUBLISHED")
            throw conflict();
          const data =
            input.action === "PAUSE"
              ? { status: "PAUSED" as const, updatedAt }
              : {
                  status: "CLOSED" as const,
                  closureReason: "OWNER_REQUEST" as const,
                  closedAt: now,
                  updatedAt,
                };
          await tx.roomShare.update({
            where: { id: old.id, updatedAt: old.updatedAt },
            data,
          });
          if (data.status === "CLOSED")
            await closeViewings(tx, "CLOSED", [old.id], now);
          await log(
            tx,
            owner,
            old.id,
            "LISTING_" + input.action,
            { unitId, status: data.status },
            "Listing",
          );
          return { id: old.id, status: data.status };
        }
        if (r.blocker || !r.earliest)
          throw new ConflictException(r.blocker ?? "Phòng không đủ điều kiện.");
        if (
          old &&
          !["DRAFT", "PUBLISHED", "PAUSED", "EXPIRED"].includes(old.status)
        )
          throw conflict();
        if (
          raw.roomShareAsUnit.some(
            (l) =>
              l.id !== old?.id &&
              ["DRAFT", "PUBLISHED", "PAUSED"].includes(l.status),
          )
        )
          throw conflict();
        const publish = input.action === "PUBLISH";
        if (old?.status === "PUBLISHED" && !publish) throw conflict();
        if (input.availableFrom < r.earliest)
          throw new BadRequestException(
            "Ngày nhận phòng sớm hơn ngày có thể cho thuê.",
          );
        if (publish && input.photos.length < 3)
          throw new BadRequestException(
            "Cần ít nhất 3 ảnh khác nhau để đăng tin.",
          );
        if (input.photos.some((id) => !r.photos.some((p) => p.id === id)))
          throw new BadRequestException(
            "Chỉ chọn ảnh của phòng và khu trọ này.",
          );

        const renew =
          old?.status !== "PUBLISHED" ||
          !!old.expiresAt ||
          !old.slug.startsWith("share-");
        const status = publish
          ? ("PUBLISHED" as const)
          : old?.status === "PAUSED"
            ? ("PAUSED" as const)
            : ("DRAFT" as const);
        const data = {
          title: input.title,
          description: input.description,
          askingRent: input.askingRent,
          askingDeposit: input.askingDeposit,
          availableFrom: new Date(input.availableFrom),
          status,
          updatedAt,
          ...(publish
            ? {
                feeSnapshot: await fees(tx, r.propertyId, unitId),
                publishedAt: renew ? now : (old?.publishedAt ?? now),
                expiresAt: null,
                ...(renew ? { slug: "share-" + randomUUID() } : {}),
                closedAt: null,
                closureReason: null,
              }
            : {}),
        };
        const saved = old
          ? await tx.roomShare.update({
              where: { id: old.id, updatedAt: old.updatedAt },
              data,
            })
          : await tx.roomShare.create({
              data: {
                slug: "draft-" + randomUUID(),
                ...data,
                unitId,
                createdById: owner,
              },
            });
        if (old?.expiresAt && old.expiresAt <= now)
          await closeViewings(tx, "EXPIRED", [old.id], now);
        if (old)
          await tx.roomShareMedia.deleteMany({
            where: { roomShareId: saved.id },
          });
        if (input.photos.length)
          await tx.roomShareMedia.createMany({
            data: input.photos.map((mediaId, sortOrder) => ({
              roomShareId: saved.id,
              mediaId,
              sortOrder,
              isCover: sortOrder === 0,
            })),
          });
        await log(
          tx,
          owner,
          saved.id,
          "LISTING_" + input.action,
          { unitId, status, photos: input.photos.length },
          "Listing",
        );
        return { id: saved.id, status };
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        ["P2002", "P2034", "P2025"].includes(e.code)
      )
        throw conflict();
      throw e;
    }
  }
}
