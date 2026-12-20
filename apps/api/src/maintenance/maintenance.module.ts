import {
  Module,
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  ParseUUIDPipe,
  Req,
  Header,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
  StreamableFile,
} from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiTags,
  ApiOperation,
} from "@nestjs/swagger";
import { z } from "zod";
import {
  repairInput,
  repairPhotoLimit,
  imageLimit,
  repairChange,
} from "@rent/shared";
import { AccessGuard } from "../auth/access.guard";
import { AuthModule } from "../auth/auth.module";
import { DatabaseModule } from "../database";
import { OwnerGuard } from "../properties/owner.guard";
import { ImageStore, LocalImageStore } from "../properties/assets/image-store";
import { parseInput } from "../parse-input";
import { MaintenanceService } from "./maintenance.service";
import { costDecision, repairResponse } from "@rent/shared";
import { RepairClosure } from "./repair-closure";
import { RepairCosts } from "./repair-costs";

type Actor = { user: { id: string } };
const { properties, required } = z.toJSONSchema(repairInput, {
  io: "input",
  target: "draft-7",
});
@ApiBearerAuth()
@ApiTags("Bảo trì")
@Controller("leases/:id/maintenance")
@UseGuards(AccessGuard, OwnerGuard)
class MaintenanceController {
  constructor(
    private service: MaintenanceService,
    private costs: RepairCosts,
    private closure: RepairClosure,
  ) {}
  @Get(":requestId/history")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Lịch sử xử lý báo hỏng" })
  async history(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("requestId", ParseUUIDPipe) requestId: string,
  ) {
    return { data: await this.closure.history(user.id, id, requestId) };
  }
  @Patch(":requestId/response")
  @ApiOperation({
    summary: "Người báo hỏng xác nhận kết quả hoặc yêu cầu xử lý lại",
  })
  @ApiBody({
    schema: z.toJSONSchema(repairResponse, {
      io: "input",
      target: "draft-7",
    }) as object,
  })
  async respond(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("requestId", ParseUUIDPipe) requestId: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.closure.reply(
        user.id,
        id,
        requestId,
        parseInput(repairResponse, body),
      ),
    };
  }
  @Get("costs")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({
    summary: "Chi phí bảo trì dành cho chủ trọ và đại diện đã xác nhận",
  })
  async amounts(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return { data: await this.costs.list(user.id, id) };
  }
  @Patch(":requestId/cost")
  @ApiOperation({ summary: "Phân bổ, xác nhận hoặc phản đối chi phí bảo trì" })
  @ApiBody({
    schema: z.toJSONSchema(costDecision, {
      io: "input",
      target: "draft-7",
    }) as object,
  })
  async decide(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("requestId", ParseUUIDPipe) requestId: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.costs.change(
        user.id,
        id,
        requestId,
        parseInput(costDecision, body),
      ),
    };
  }
  @Get()
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({
    summary: "Chủ trọ xem yêu cầu theo hợp đồng, cư dân xem yêu cầu mình gửi",
  })
  async list(@Req() { user }: Actor, @Param("id", ParseUUIDPipe) id: string) {
    return { data: await this.service.list(user.id, id) };
  }
  @Post()
  @ApiOperation({
    summary: "Cư dân đang ở báo hỏng, dùng cùng UUID khi gửi lại",
  })
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required,
      properties: {
        ...properties,
        photos: {
          type: "array",
          maxItems: repairPhotoLimit,
          items: { type: "string", format: "binary" },
        },
      },
    } as object,
  })
  @UseInterceptors(
    FilesInterceptor("photos", repairPhotoLimit, {
      limits: {
        fileSize: imageLimit,
        files: repairPhotoLimit,
        fields: 7,
        fieldSize: 10000,
      },
    }),
  )
  async create(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @UploadedFiles() files?: { buffer: Buffer }[],
  ) {
    return {
      data: await this.service.submit(
        user.id,
        id,
        parseInput(repairInput, body),
        (files ?? []).map((f) => f.buffer),
      ),
    };
  }
  @Get(":requestId/photos/:mediaId")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  @ApiOperation({ summary: "Đọc ảnh riêng tư của yêu cầu bảo trì" })
  async photo(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("requestId", ParseUUIDPipe) requestId: string,
    @Param("mediaId", ParseUUIDPipe) mediaId: string,
  ) {
    return new StreamableFile(
      await this.service.photo(user.id, id, requestId, mediaId),
      { type: "image/webp" },
    );
  }
}
@ApiBearerAuth()
@ApiTags("Bảo trì")
@Controller("maintenance")
@UseGuards(AccessGuard, OwnerGuard)
class OwnerMaintenanceController {
  constructor(private service: MaintenanceService) {}
  @Get()
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({
    summary: "Danh sách báo hỏng của các khu do chủ trọ quản lý",
  })
  async list(@Req() { user }: Actor) {
    return { data: await this.service.inbox(user.id) };
  }
  @Patch(":id")
  @ApiOperation({
    summary:
      "Nhận trách nhiệm, tiếp nhận, cập nhật tiến độ hoặc ghi kết quả sửa chữa",
  })
  @ApiBody({
    schema: z.toJSONSchema(repairChange, {
      io: "input",
      target: "draft-7",
    }) as object,
  })
  async process(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.service.change(
        user.id,
        id,
        parseInput(repairChange, body),
      ),
    };
  }
}
@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [MaintenanceController, OwnerMaintenanceController],
  providers: [
    OwnerGuard,
    MaintenanceService,
    RepairCosts,
    RepairClosure,
    { provide: ImageStore, useClass: LocalImageStore },
  ],
})
export class MaintenanceModule {}
