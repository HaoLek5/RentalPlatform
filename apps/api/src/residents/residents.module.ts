import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiTags,
  ApiBody,
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
} from "@nestjs/swagger";
import { z } from "zod";
import {
  residentFilter,
  residentInput,
  residentCheck,
  residentPatch,
  residentArchive,
} from "@rent/shared";
import { AccessGuard } from "../auth/access.guard";
import { AuthModule } from "../auth/auth.module";
import { OwnerGuard } from "../properties/owner.guard";
import { DatabaseModule } from "../database";
import { parseInput } from "../parse-input";
import { ResidentsService } from "./residents.service";

type Owner = { user: { id: string } };
function body(input: z.ZodType) {
  const { $schema, ...schema } = z.toJSONSchema(input, {
    io: "input",
    target: "draft-7",
  });
  return ApiBody({ schema: schema as object });
}
@ApiTags("Cư dân")
@ApiBearerAuth()
@Controller("residents")
@UseGuards(AccessGuard, OwnerGuard)
class ResidentsController {
  constructor(private service: ResidentsService) {}
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Danh sách cư dân theo chủ trọ" })
  @ApiQuery({ name: "q", required: false })
  @ApiQuery({
    name: "status",
    enum: ["ACTIVE", "ARCHIVED", "ALL"],
    required: false,
  })
  @ApiQuery({ name: "page", type: Number, required: false })
  @ApiQuery({ name: "limit", type: Number, required: false })
  async list(@Req() { user }: Owner, @Query() q: unknown) {
    return {
      data: await this.service.list(user.id, parseInput(residentFilter, q)),
    };
  }
  @Get(":id")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Chi tiết hồ sơ" })
  async get(@Req() { user }: Owner, @Param("id", ParseUUIDPipe) id: string) {
    return { data: await this.service.get(user.id, id) };
  }
  @Post("duplicates")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @body(residentCheck)
  @ApiOperation({ summary: "Kiểm tra liên hệ trùng, kể cả hồ sơ lưu trữ" })
  async check(@Req() { user }: Owner, @Body() input: unknown) {
    return {
      data: await this.service.check(user.id, parseInput(residentCheck, input)),
    };
  }
  @Post()
  @body(residentInput)
  @ApiOperation({
    summary: "Thêm hồ sơ, acknowledged chứa ID trùng đã kiểm tra",
  })
  async create(@Req() { user }: Owner, @Body() input: unknown) {
    return {
      data: await this.service.save(user.id, parseInput(residentInput, input)),
    };
  }
  @Patch(":id")
  @body(residentPatch)
  @ApiOperation({ summary: "Sửa hồ sơ theo phiên bản" })
  async patch(
    @Req() { user }: Owner,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.service.save(
        user.id,
        parseInput(residentPatch, input),
        id,
      ),
    };
  }
  @Patch(":id/archive")
  @body(residentArchive)
  @ApiOperation({ summary: "Lưu trữ hoặc khôi phục hồ sơ" })
  async archive(
    @Req() { user }: Owner,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.service.archive(
        user.id,
        id,
        parseInput(residentArchive, input),
      ),
    };
  }
}
@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [ResidentsController],
  providers: [OwnerGuard, ResidentsService],
})
export class ResidentsModule {}
