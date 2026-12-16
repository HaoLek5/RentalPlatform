import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  Header,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  StreamableFile,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiTags,
  ApiOperation,
  ApiQuery,
} from "@nestjs/swagger";
import { z } from "zod";
import {
  monthKey,
  imageLimit,
  tenantEntry,
  readingBatch,
  reviewEntry,
  usageConfirmation,
} from "@rent/shared";
import { AccessGuard } from "../auth/access.guard";
import { OwnerGuard } from "../properties/owner.guard";
import { parseInput } from "../parse-input";
import { Readings } from "./readings.service";
import { UsageService } from "./usage.service";
type Actor = { user: { id: string } };
function schema(input: z.ZodType) {
  const { $schema, ...data } = z.toJSONSchema(input, {
    io: "input",
    target: "draft-7",
  });
  return data;
}
@Controller()
@ApiTags("Chốt chỉ số")
@ApiBearerAuth()
@UseGuards(AccessGuard, OwnerGuard)
export class ReadingController {
  constructor(
    private service: Readings,
    private usage: UsageService,
  ) {}
  @Get("properties/:id/usage")
  @Header("Cache-Control", "private, no-store")
  @ApiQuery({ name: "period", example: "2026-12" })
  @ApiOperation({ summary: "Đối soát tiêu thụ điện nước trước khi tính tiền" })
  async report(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Query("period") period: unknown,
  ) {
    return {
      data: await this.usage.report(user.id, id, parseInput(monthKey, period)),
    };
  }
  @Post("properties/:id/usage/confirm")
  @ApiBody({ schema: schema(usageConfirmation) as object })
  @ApiOperation({ summary: "Xác nhận đã kiểm tra tiêu thụ tăng đột biến" })
  async confirm(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.usage.confirm(
        user.id,
        id,
        parseInput(usageConfirmation, input),
      ),
    };
  }
  @Get("properties/:id/readings")
  @Header("Cache-Control", "private, no-store")
  @ApiQuery({ name: "period", example: "2026-12" })
  @ApiOperation({ summary: "Chỉ số theo khu trọ và tháng" })
  async list(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Query("period") period: unknown,
  ) {
    return {
      data: await this.service.list(user.id, id, parseInput(monthKey, period)),
    };
  }
  @Post("properties/:id/readings")
  @ApiBody({ schema: schema(readingBatch) as object })
  @ApiOperation({ summary: "Chốt đồng thời tối đa 100 đồng hồ" })
  async batch(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.service.batch(
        user.id,
        id,
        parseInput(readingBatch, input),
      ),
    };
  }
  @Get("tenancy/:id/readings")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Chỉ số tháng hiện tại của phòng đang ở" })
  async tenant(@Req() { user }: Actor, @Param("id", ParseUUIDPipe) id: string) {
    return { data: await this.service.tenant(user.id, id) };
  }
  @Post("tenancy/readings")
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: [
        "meterId",
        "contractId",
        "period",
        "updatedAt",
        "value",
        "file",
      ],
      properties: {
        ...schema(tenantEntry).properties,
        file: { type: "string", format: "binary" },
      },
    } as object,
  })
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: imageLimit, files: 1, fields: 5, fieldSize: 128 },
    }),
  )
  @ApiOperation({ summary: "Cư dân gửi số và ảnh đồng hồ" })
  async submit(
    @Req() { user }: Actor,
    @Body() input: unknown,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    return {
      data: await this.service.submit(
        user.id,
        parseInput(tenantEntry, input),
        file?.buffer,
      ),
    };
  }
  @Post("readings/:id/review")
  @ApiBody({ schema: schema(reviewEntry) as object })
  @ApiOperation({ summary: "Duyệt, từ chối hoặc tạo bản điều chỉnh" })
  async review(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.service.decide(
        user.id,
        id,
        parseInput(reviewEntry, input),
      ),
    };
  }
  @Get("readings/:id/photo")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  @ApiOperation({ summary: "Ảnh riêng tư theo chỉ số" })
  async photo(@Req() { user }: Actor, @Param("id", ParseUUIDPipe) id: string) {
    return new StreamableFile(await this.service.photo(user.id, id), {
      type: "image/webp",
    });
  }
}
