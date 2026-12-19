import {
  Controller,
  Get,
  Query,
  Param,
  Header,
  NotFoundException,
  StreamableFile,
} from "@nestjs/common";
import { ApiTags, ApiOperation, ApiQuery } from "@nestjs/swagger";
import { Prisma } from "@rent/database";
import {
  localDay,
  marketQuery,
  marketPage,
  type MarketQuery,
} from "@rent/shared";
import { Database } from "../database";
import { parseInput } from "../parse-input";
import { names, validateAddress, wards } from "../properties/locations";
import { LocalImageStore } from "../properties/assets/image-store";
import { allowed } from "../properties/assets/options.service";

const sql = Prisma.sql;
// Every public read, including direct cover requests, checks current eligibility.
export function publicText(value: string, address: string) {
  const text =
    address.trim().length >= 4
      ? value.replaceAll(
          new RegExp(
            address.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
            "gi",
          ),
          "[ẩn địa chỉ]",
        )
      : value;
  return text.replace(/(?:\+?84|0)(?:[ .()-]*\d){9,10}/g, "[ẩn liên hệ]");
}
export function visible() {
  const today = localDay();
  return sql`FROM "Listing" l JOIN "Unit" u ON u.id=l."unitId"
 JOIN "Property" p ON p.id=u."propertyId"
 JOIN "User" owner ON owner.id=p."ownerId" AND owner.status='ACTIVE' AND owner."deletedAt" IS NULL AND owner.id=l."createdById"
 JOIN "ListingMedia" cover ON cover."listingId"=l.id AND cover."isCover"
 JOIN "MediaAsset" m ON m.id=cover."mediaId" AND m."deletedAt" IS NULL AND m."uploaderId"=owner.id
 WHERE l.status='PUBLISHED' AND l."expiresAt">NOW() AND l."publishedAt"<=NOW()
 AND p.status='ACTIVE' AND u."archivedAt" IS NULL AND u."operationalStatus"='READY'
 AND NOT EXISTS (SELECT 1 FROM "Contract" c WHERE c."unitId"=u.id AND
 (c.status='SCHEDULED' OR (c.status='ACTIVE' AND
 (COALESCE(c."confirmedMoveOutDate",c."endDate") BETWEEN ${today}::date+1 AND LEAST(l."availableFrom",${today}::date+30)) IS NOT TRUE)))
 `;
}
function filters(q: MarketQuery) {
  const parts: Prisma.Sql[] = [];
  if (q.province) parts.push(sql`p."provinceCode"=${q.province}`);
  if (q.ward) parts.push(sql`p."wardCode"=${q.ward}`);
  if (q.type) parts.push(sql`p.type::text=${q.type}`);
  if (q.minRent) parts.push(sql`l."askingRent">=${q.minRent}::numeric`);
  if (q.maxRent) parts.push(sql`l."askingRent"<=${q.maxRent}::numeric`);
  if (q.minArea) parts.push(sql`u.area>=${q.minArea}::numeric`);
  if (q.maxArea) parts.push(sql`u.area<=${q.maxArea}::numeric`);
  if (q.people) parts.push(sql`u."maxOccupants">=${q.people}`);
  if (q.by)
    parts.push(
      sql`GREATEST(l."availableFrom",${localDay()}::date)<=${q.by}::date`,
    );
  return parts.length ? sql` AND ${Prisma.join(parts, " AND ")}` : Prisma.empty;
}
type Row = {
  slug: string;
  title: string;
  type: string;
  area: string;
  maxOccupants: number;
  rent: string;
  available: Date;
  province: string;
  ward: string;
  address: string;
};
const active = { isActive: true, isHidden: false };
@ApiTags("Tìm phòng công khai")
@Controller("market")
export class MarketController {
  constructor(
    private db: Database,
    private images: LocalImageStore,
  ) {}
  @Get("options")
  @Header("Cache-Control", "no-store")
  async options() {
    return {
      data: await this.db.masterOption.findMany({
        where: active,
        select: { id: true, name: true, group: true },
        orderBy: [{ group: "asc" }, { sortOrder: "asc" }, { code: "asc" }],
      }),
    };
  }
  @Get(":slug/cover")
  @Header("Cache-Control", "no-store")
  async cover(@Param("slug") slug: string) {
    const [row] = await this.db.$queryRaw<{ key: string }[]>(
      sql`SELECT m."storageKey" AS key ${visible()} AND l.slug=${slug} LIMIT 1`,
    );
    if (!row) throw new NotFoundException("Không tìm thấy ảnh.");
    return new StreamableFile(await this.images.get(row.key), {
      type: "image/webp",
    });
  }
  @Get()
  @ApiOperation({
    summary:
      "Tìm phòng theo khu vực, giá, diện tích, sức chứa, ngày nhận và danh mục",
  })
  @ApiQuery({ name: "sort", required: false, enum: ["new", "asc", "desc"] })
  @ApiQuery({
    name: "options",
    required: false,
    description: "Các UUID cách nhau bằng dấu phẩy",
  })
  @Header("Cache-Control", "no-store")
  async search(@Query() raw: unknown) {
    const q = parseInput(marketQuery, raw);
    if (q.province) {
      if (q.ward) validateAddress(q.province, q.ward);
      else wards(q.province);
    }
    const limit = 12,
      page = q.page;
    const order =
      q.sort === "asc"
        ? sql`l."askingRent" ASC,`
        : q.sort === "desc"
          ? sql`l."askingRent" DESC,`
          : Prisma.empty;
    return this.db.$transaction(
      async (tx) => {
        let from = sql`${visible()}${filters(q)}`;
        if (q.options) {
          const ids = [...new Set(q.options)];
          const options = await tx.masterOption.findMany({
            where: { ...active, id: { in: ids } },
            select: { id: true, group: true, code: true },
          });
          if (options.length !== ids.length)
            return { data: { total: 0, items: [], limit, page } };
          for (const o of options) {
            from = sql`${from} AND EXISTS (
 SELECT 1 FROM "MasterOption" opt
 LEFT JOIN "UnitOption" local ON local."optionId"=opt.id AND local."unitId"=u.id
 LEFT JOIN "PropertyOption" inherited ON inherited."optionId"=opt.id AND inherited."propertyId"=p.id
 WHERE opt.id=${o.id}::uuid AND (local.effect='INCLUDE' OR
 (inherited."propertyId" IS NOT NULL AND (NOT ${allowed(o)} OR local.effect IS DISTINCT FROM 'EXCLUDE'))))`;
          }
        }
        const [{ total }] = await tx.$queryRaw<{ total: number }[]>(
          sql`SELECT count(*)::int AS total ${from}`,
        );
        const rows = await tx.$queryRaw<
          Row[]
        >(sql`SELECT l.slug,l.title,p."addressLine" AS address,p.type::text,p."provinceCode" AS province,p."wardCode" AS ward,
 u.area::text,u."maxOccupants",l."askingRent"::text AS rent,l."availableFrom" AS available
 ${from} ORDER BY ${order} l."publishedAt" DESC,l.id LIMIT ${limit} OFFSET ${(page - 1) * limit}`);
        const today = localDay();
        const items = rows.map(
          ({ province, ward, available, address, ...r }) => ({
            ...r,
            ...names(province, ward),
            area: Number(r.area).toString(),
            available:
              available.toISOString().slice(0, 10) < today
                ? today
                : available.toISOString().slice(0, 10),
            title: publicText(r.title, address),
          }),
        );
        return { data: marketPage.parse({ total, items, limit, page }) };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
}
