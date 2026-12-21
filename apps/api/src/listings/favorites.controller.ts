import {
  Controller,
  Get,
  Put,
  Delete,
  Header,
  NotFoundException,
  Param,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags, ApiOperation } from "@nestjs/swagger";
import { favoritesFilter } from "@rent/shared";
import { Database } from "../database";
import { AccessGuard } from "../auth/access.guard";
import { parseInput } from "../parse-input";
import { visible } from "./visibility";
import { publicText } from "./market.controller";

type Actor = { user: { id: string } };
@ApiTags("Tin yêu thích")
@ApiBearerAuth()
@Controller("favorites")
@UseGuards(AccessGuard)
export class FavoritesController {
  constructor(private db: Database) {}
  @Get()
  @ApiOperation({ summary: "Tin đã lưu của tài khoản hiện tại" })
  @Header("Cache-Control", "private, no-store")
  async list(@Req() { user }: Actor, @Query() query: unknown) {
    const { page } = parseInput(favoritesFilter, query);
    const limit = 12;
    return this.db.$transaction(
      async (tx) => {
        const total = await tx.favorite.count({ where: { userId: user.id } });
        const rows = await tx.$queryRaw<
          {
            slug: string;
            title: string | null;
            address: string | null;
            rent: string | null;
          }[]
        >`
 SELECT saved.slug,live.title,live.address,live.rent FROM "Favorite" f
 JOIN "Listing" saved ON saved.id=f."listingId"
 LEFT JOIN (SELECT l.id,l.title,p."addressLine" AS address,l."askingRent"::text AS rent ${visible()}) live ON live.id=saved.id
 WHERE f."userId"=${user.id}::uuid ORDER BY f."createdAt" DESC,f."listingId" LIMIT ${limit} OFFSET ${(page - 1) * limit}`;
        return {
          data: {
            page,
            limit,
            total,
            items: rows.map(({ slug, title, address, rent }) => ({
              slug,
              rent,
              title: title ? publicText(title, address ?? "") : null,
            })),
          },
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  @Get(":slug")
  @ApiOperation({ summary: "Kiểm tra tài khoản hiện tại đã lưu tin hay chưa" })
  @Header("Cache-Control", "private, no-store")
  async status(@Req() { user }: Actor, @Param("slug") slug: string) {
    const found = await this.db.favorite.findFirst({
      where: { userId: user.id, listing: { slug } },
      select: { listingId: true },
    });
    return { data: { saved: !!found } };
  }
  @Put(":slug")
  @ApiOperation({ summary: "Lưu tin đang hiển thị" })
  async save(@Req() { user }: Actor, @Param("slug") slug: string) {
    return this.db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<
        { id: string }[]
      >`SELECT l.id ${visible()} AND l.slug=${slug} FOR UPDATE OF l`;
      if (!row) throw new NotFoundException("Tin không còn hiển thị.");
      await tx.favorite.createMany({
        data: [{ userId: user.id, listingId: row.id }],
        skipDuplicates: true,
      });
      return { data: { saved: true } };
    });
  }
  @Delete(":slug")
  @ApiOperation({ summary: "Bỏ lưu kể cả khi tin đã ngừng hiển thị" })
  async remove(@Req() { user }: Actor, @Param("slug") slug: string) {
    await this.db.favorite.deleteMany({
      where: { userId: user.id, listing: { slug } },
    });
    return { data: { saved: false } };
  }
}
