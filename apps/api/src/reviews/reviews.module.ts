import {
  Controller,
  Get,
  Header,
  Module,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Database, DatabaseModule } from "../database";
import { AuthModule } from "../auth/auth.module";
import { AccessGuard } from "../auth/access.guard";
import { OwnerGuard } from "../properties/owner.guard";
import type { Principal } from "../auth/session.service";
import { eligibility } from "./eligibility";

@ApiTags("Đánh giá xác thực")
@ApiBearerAuth()
@UseGuards(AccessGuard, OwnerGuard)
@Controller("reviews")
class ReviewsController {
  constructor(private db: Database) {}
  @Get("eligibility")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Điều kiện đánh giá theo lịch sử cư trú của tôi" })
  async mine(@Req() { user }: { user: Principal }) {
    return {
      data: await this.db.$transaction((tx) => eligibility(tx, user.id), {
        isolationLevel: "RepeatableRead",
      }),
    };
  }
}
@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [ReviewsController],
})
export class ReviewsModule {}
