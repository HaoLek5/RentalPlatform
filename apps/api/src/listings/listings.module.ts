import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { listingAction } from "@rent/shared";
import { DatabaseModule } from "../database";
import { AuthModule } from "../auth/auth.module";
import { AccessGuard } from "../auth/access.guard";
import { OwnerGuard } from "../properties/owner.guard";
import { parseInput } from "../parse-input";
import { ListingsService } from "./listings.service";
import { FavoritesController } from "./favorites.controller";
import { DetailController } from "./detail.controller";
import { MarketController } from "./market.controller";
import { LocalImageStore } from "../properties/assets/image-store";
type Actor = { user: { id: string } };
@ApiTags("Tin cho thuê của chủ trọ")
@ApiBearerAuth()
@Controller("owner/listings")
@UseGuards(AccessGuard, OwnerGuard)
class ListingsController {
  constructor(private listings: ListingsService) {}
  @Get()
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Phòng, điều kiện đăng và lịch sử tin của chủ trọ" })
  async list(@Req() { user }: Actor) {
    return { data: await this.listings.list(user.id) };
  }
  @Post(":unitId")
  @HttpCode(200)
  @ApiOperation({
    summary: "Lưu nháp, đăng, sửa, tạm dừng hoặc đóng tin từ phòng",
  })
  @ApiBody({
    schema: z.toJSONSchema(listingAction, {
      io: "input",
      target: "draft-7",
    }) as object,
  })
  async change(
    @Req() { user }: Actor,
    @Param("unitId", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.listings.change(
        user.id,
        id,
        parseInput(listingAction, body),
      ),
    };
  }
}
@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [
    ListingsController,
    MarketController,
    DetailController,
    FavoritesController,
  ],
  providers: [OwnerGuard, ListingsService, LocalImageStore],
})
export class ListingsModule {}
