import {
  Body,
  Post,
  Patch,
  Param,
  ParseUUIDPipe,
  Controller,
  Get,
  Header,
  Module,
  Req,
  UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { reviewDraft, reviewEdit } from "@rent/shared";
import { parseInput } from "../parse-input";
import { ReviewActions } from "./review-actions";
import { ReviewService } from "./review.service";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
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
  constructor(
    private db: Database,
    private service: ReviewService,
  ) {}
  @Get("mine")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Các đánh giá của tôi và thời hạn sửa" })
  async own(@Req() { user }: { user: Principal }) {
    return { data: await this.service.mine(user.id) };
  }
  @Post("property/:propertyId")
  @ApiOperation({ summary: "Đăng đánh giá sau khi xác minh cư trú" })
  @ApiBody({
    schema: z.toJSONSchema(reviewDraft, {
      target: "draft-7",
      io: "input",
    }) as object,
  })
  async create(
    @Req() { user }: { user: Principal },
    @Param("propertyId", ParseUUIDPipe) propertyId: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.service.create(
        user.id,
        propertyId,
        parseInput(reviewDraft, body),
      ),
    };
  }
  @Patch(":id")
  @ApiOperation({ summary: "Sửa đánh giá của tôi và lưu phiên bản cũ" })
  @ApiBody({
    schema: z.toJSONSchema(reviewEdit, {
      target: "draft-7",
      io: "input",
    }) as object,
  })
  async edit(
    @Req() { user }: { user: Principal },
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    const { updatedAt, ...fields } = parseInput(reviewEdit, body);
    return { data: await this.service.edit(user.id, id, updatedAt, fields) };
  }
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
  controllers: [ReviewsController, ReviewActions],
  providers: [ReviewService],
})
export class ReviewsModule {}
