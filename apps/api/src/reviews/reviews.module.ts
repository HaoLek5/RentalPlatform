import {
  Body,
  Query,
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
import { ReviewReports } from "./review-reports";
import {
  reviewReport,
  reportPage,
  reviewDraft,
  reviewEdit,
} from "@rent/shared";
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
    private reports: ReviewReports,
  ) {}
  @Post(":id/reports")
  @ApiOperation({ summary: "Báo cáo đánh giá công khai" })
  @ApiBody({
    schema: z.toJSONSchema(reviewReport, {
      target: "draft-7",
      io: "input",
    }) as object,
  })
  async report(
    @Req() { user }: { user: Principal },
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.reports.submit(
        user.id,
        id,
        parseInput(reviewReport, body),
      ),
    };
  }
  @Get("notices")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Thông báo đánh giá của tôi" })
  async notices(@Req() { user }: { user: Principal }, @Query() query: unknown) {
    return {
      data: await this.reports.notices(
        user.id,
        parseInput(reportPage, query).page,
      ),
    };
  }
  @Patch("notices/:id/read")
  @ApiOperation({ summary: "Đánh dấu đã đọc thông báo đánh giá" })
  async mark(
    @Req() { user }: { user: Principal },
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return { data: await this.reports.read(user.id, id) };
  }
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
  providers: [ReviewService, ReviewReports],
  exports: [ReviewReports],
})
export class ReviewsModule {}
