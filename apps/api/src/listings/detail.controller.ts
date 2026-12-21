import {
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  StreamableFile,
  UseGuards,
  ParseIntPipe,
  Query,
} from "@nestjs/common";
import { z } from "zod";
import { parseInput } from "../parse-input";
import { publicReviews } from "../reviews/public-reviews";
import {
  ApiBearerAuth,
  ApiTags,
  ApiOperation,
  ApiQuery,
} from "@nestjs/swagger";
import { listingDetail, listingFee, localDay } from "@rent/shared";
import { Database } from "../database";
import { AccessGuard } from "../auth/access.guard";
import { LocalImageStore } from "../properties/assets/image-store";
import { allowed } from "../properties/assets/options.service";
import { names } from "../properties/locations";
import { visible } from "./visibility";
import {
  publicText,
  coordinates,
  point,
  type Coords,
} from "./market.controller";
const missing = () => new NotFoundException("Tin không còn hiển thị.");
@ApiTags("Chi tiết tin cho thuê")
@Controller("market")
export class DetailController {
  constructor(
    private db: Database,
    private images: LocalImageStore,
  ) {}
  @Get(":slug/reviews")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Đánh giá công khai của khu trọ theo tin đang hiển thị",
  })
  @ApiQuery({ name: "page", required: false, type: Number })
  async reviews(@Param("slug") slug: string, @Query() query: unknown) {
    const { page } = parseInput(
      z.strictObject({
        page: z.coerce.number().int().min(1).max(1000000).default(1),
      }),
      query,
    );
    return {
      data: await this.db.$transaction((tx) => publicReviews(tx, slug, page), {
        isolationLevel: "RepeatableRead",
      }),
    };
  }
  @Get(":slug/contact")
  @ApiOperation({ summary: "Xem số điện thoại liên hệ sau khi đăng nhập" })
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "private, no-store")
  async contact(@Param("slug") slug: string) {
    const [contact] = await this.db.$queryRaw<
      { phone: string | null }[]
    >`SELECT owner.phone ${visible()} AND l.slug=${slug}`;
    if (!contact) throw missing();
    return { data: contact };
  }
  @Get(":slug/photos/:position")
  @ApiOperation({ summary: "Tải ảnh tin đăng theo vị trí trong bộ ảnh" })
  @Header("Cache-Control", "no-store")
  async photo(
    @Param("slug") slug: string,
    @Param("position", ParseIntPipe) position: number,
  ) {
    if (position < 0 || position > 2147483647) throw missing();
    const [row] = await this.db.$queryRaw<
      { key: string }[]
    >`SELECT photo."storageKey" AS key FROM (
 SELECT l.id,owner.id AS uploader ${visible()} AND l.slug=${slug}
 ) current_listing JOIN "ListingMedia" lm ON lm."listingId"=current_listing.id
 JOIN "MediaAsset" photo ON photo.id=lm."mediaId" AND photo."uploaderId"=current_listing.uploader
 WHERE lm."sortOrder"=${position} AND photo."deletedAt" IS NULL`;
    if (!row) throw missing();
    return new StreamableFile(await this.images.get(row.key), {
      type: "image/webp",
    });
  }
  @Get(":slug")
  @ApiOperation({ summary: "Xem chi tiết tin cho thuê công khai" })
  @Header("Cache-Control", "no-store")
  async detail(@Param("slug") slug: string) {
    return this.db.$transaction(
      async (tx) => {
        const [key] = await tx.$queryRaw<
          (Coords & { id: string; ownerId: string })[]
        >`SELECT ${coordinates},l.id,p."ownerId" ${visible()} AND l.slug=${slug}`;
        if (!key) throw missing();
        const l = await tx.listing.findUniqueOrThrow({
          where: { id: key.id },
          include: {
            listingMediaAsListing: {
              where: { media: { deletedAt: null, uploaderId: key.ownerId } },
              orderBy: { sortOrder: "asc" },
              select: { sortOrder: true },
            },
            unit: {
              include: {
                unitOptionAsUnit: { select: { effect: true, optionId: true } },
                property: {
                  select: {
                    type: true,
                    addressLine: true,
                    provinceCode: true,
                    wardCode: true,
                    propertyOptionAsProperty: { select: { optionId: true } },
                  },
                },
              },
            },
          },
        });
        const u = l.unit,
          p = u.property;
        const common = new Set(
            p.propertyOptionAsProperty.map((x) => x.optionId),
          ),
          local = new Map(
            u.unitOptionAsUnit.map((x) => [x.optionId, x.effect]),
          );
        const choices = await tx.masterOption.findMany({
          where: { id: { in: [...common, ...local.keys()] }, isHidden: false },
          orderBy: [{ group: "asc" }, { sortOrder: "asc" }, { code: "asc" }],
          select: { id: true, name: true, group: true, code: true },
        });
        const options = choices.filter(
          (o) =>
            local.get(o.id) === "INCLUDE" ||
            (common.has(o.id) &&
              !(local.get(o.id) === "EXCLUDE" && allowed(o))),
        );
        const fees = listingFee.array().safeParse(l.feeSnapshot);
        const date = l.availableFrom.toISOString().slice(0, 10);
        const clean = (value: string) => publicText(value, p.addressLine);
        const reviews = await tx.review.aggregate({
          where: {
            propertyId: u.propertyId,
            status: "PUBLISHED",
            removedAt: null,
          },
          _avg: { overallRating: true },
          _count: { _all: true },
        });
        return {
          data: listingDetail.parse({
            slug,
            rating: reviews._count._all
              ? {
                  count: reviews._count._all,
                  overall: reviews._avg.overallRating,
                }
              : null,
            title: clean(l.title),
            description: clean(l.description),
            type: p.type,
            area: u.area.toFixed(),
            maxOccupants: u.maxOccupants,
            rent: l.askingRent.toFixed(),
            deposit: l.askingDeposit?.toFixed() ?? null,
            available: date < localDay() ? localDay() : date,
            ...names(p.provinceCode, p.wardCode),
            point: point(key),
            photos: l.listingMediaAsListing.map((x) => x.sortOrder),
            fees: fees.success
              ? fees.data.map((f) => ({
                  ...f,
                  name: clean(f.name),
                  unitLabel: clean(f.unitLabel),
                }))
              : null,
            options,
            version: l.updatedAt.toISOString(),
          }),
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
}
