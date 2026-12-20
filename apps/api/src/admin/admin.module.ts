import {
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Header,
  Injectable,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiTags,
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiQuery,
} from "@nestjs/swagger";
import { z } from "zod";
import {
  logFilter,
  optionCreate,
  optionFilter,
  optionGroups,
  optionOrder,
  optionPatch,
  publicFilter,
  userFilter,
  userStatusChange,
} from "@rent/shared";
import { DatabaseModule } from "../database";
import { AuthModule } from "../auth/auth.module";
import { AccessGuard } from "../auth/access.guard";
import type { Principal } from "../auth/session.service";
import { parseInput } from "../parse-input";
import { ModerationService } from "./moderation.service";
import { moderationFilter, moderationInput } from "@rent/shared";
import { ReviewReports } from "../reviews/review-reports";
import { ReviewsModule } from "../reviews/reviews.module";
import { reportPage, reportDecision } from "@rent/shared";
import { AdminService } from "./admin.service";

type Authorized = { user: Principal };
function bodySchema(input: z.ZodType) {
  const { $schema, ...schema } = z.toJSONSchema(input, {
    io: "input",
    target: "draft-7",
  });
  return ApiBody({ schema: schema as object });
}
@Injectable()
class AdminGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    return ctx.switchToHttp().getRequest<Authorized>().user.role === "ADMIN";
  }
}
@ApiTags("Danh mục công khai")
@Controller("master-options")
class CatalogController {
  constructor(private admin: AdminService) {}
  @Get()
  @ApiOperation({ summary: "Các lựa chọn đang hoạt động" })
  @ApiQuery({ name: "group", enum: optionGroups.options, required: false })
  async list(@Query() query: unknown) {
    return {
      data: await this.admin.publicOptions(
        parseInput(publicFilter, query).group,
      ),
    };
  }
}
@ApiTags("Quản trị")
@ApiBearerAuth()
@Controller("admin")
@UseGuards(AccessGuard, AdminGuard)
class AdminController {
  @Get("dashboard")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({
    summary:
      "Thống kê tài khoản, tin đăng, báo cáo đánh giá và nhật ký quản trị",
  })
  async overview() {
    return { data: await this.admin.dashboard() };
  }
  @Get("review-reports")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Danh sách báo cáo đánh giá chờ xử lý" })
  async reportsList(@Query() query: unknown) {
    return {
      data: await this.reports.list(parseInput(reportPage, query).page),
    };
  }
  @Patch("review-reports/:id")
  @bodySchema(reportDecision)
  @ApiOperation({ summary: "Giữ hoặc ẩn đánh giá bị báo cáo" })
  async decision(
    @Req() { user }: Authorized,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.reports.decide(
        user.id,
        id,
        parseInput(reportDecision, body),
      ),
    };
  }
  @Get("listings")
  @ApiOperation({ summary: "Tin đang đăng và tin đã khóa" })
  @Header("Cache-Control", "private, no-store")
  async listings(@Query() query: unknown) {
    return {
      data: await this.moderation.list(parseInput(moderationFilter, query)),
    };
  }
  @Patch("listings/:id")
  @bodySchema(moderationInput)
  @ApiOperation({ summary: "Khóa hoặc gỡ khóa tin, ghi lý do vào nhật ký" })
  async moderate(
    @Req() { user }: Authorized,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.moderation.change(
        user.id,
        id,
        parseInput(moderationInput, input),
      ),
    };
  }
  constructor(
    private admin: AdminService,
    private moderation: ModerationService,
    private reports: ReviewReports,
  ) {}
  @Get("master-options")
  @ApiOperation({ summary: "Danh mục theo nhóm và trạng thái" })
  @ApiQuery({ name: "group", enum: optionGroups.options, required: false })
  @ApiQuery({
    name: "state",
    enum: ["ACTIVE", "INACTIVE", "HIDDEN"],
    required: false,
  })
  @ApiQuery({ name: "q", required: false })
  @ApiQuery({ name: "page", required: false, type: Number })
  @ApiQuery({ name: "limit", required: false, type: Number })
  async options(@Query() query: unknown) {
    return { data: await this.admin.options(parseInput(optionFilter, query)) };
  }
  @Post("master-options")
  @ApiOperation({ summary: "Thêm lựa chọn" })
  @bodySchema(optionCreate)
  async create(@Req() { user }: Authorized, @Body() body: unknown) {
    return {
      data: await this.admin.create(user.id, parseInput(optionCreate, body)),
    };
  }
  @Patch("master-options/:id")
  @ApiOperation({ summary: "Sửa, bật, tắt hoặc ẩn lựa chọn" })
  @bodySchema(optionPatch)
  async update(
    @Req() { user }: Authorized,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.admin.update(user.id, id, parseInput(optionPatch, body)),
    };
  }
  @Put("master-options/order")
  @ApiOperation({ summary: "Sắp xếp đầy đủ một nhóm" })
  @bodySchema(optionOrder)
  async order(@Req() { user }: Authorized, @Body() body: unknown) {
    return {
      data: await this.admin.reorder(user.id, parseInput(optionOrder, body)),
    };
  }
  @Get("users")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Tra cứu người dùng" })
  @ApiQuery({
    name: "status",
    enum: ["ACTIVE", "SUSPENDED", "DEACTIVATED"],
    required: false,
  })
  @ApiQuery({ name: "q", required: false })
  @ApiQuery({ name: "page", required: false, type: Number })
  @ApiQuery({ name: "limit", required: false, type: Number })
  async users(@Query() query: unknown) {
    return { data: await this.admin.users(parseInput(userFilter, query)) };
  }
  @Patch("users/:id/status")
  @ApiOperation({ summary: "Khóa hoặc mở khóa người dùng" })
  @bodySchema(userStatusChange)
  async setStatus(
    @Req() { user }: Authorized,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.admin.setStatus(
        user.id,
        id,
        parseInput(userStatusChange, body),
      ),
    };
  }
  @Get("audit-logs")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Nhật ký thao tác quản trị" })
  @ApiQuery({ name: "page", required: false, type: Number })
  @ApiQuery({ name: "limit", required: false, type: Number })
  async logs(@Query() query: unknown) {
    return { data: await this.admin.logs(parseInput(logFilter, query)) };
  }
}
@Module({
  imports: [ReviewsModule, DatabaseModule, AuthModule],
  controllers: [AdminController, CatalogController],
  providers: [AdminGuard, AdminService, ModerationService],
})
export class AdminModule {}
