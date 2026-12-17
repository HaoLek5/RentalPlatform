import {
  Module,
  Controller,
  Get,
  Post,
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
import { repairInput, repairPhotoLimit, imageLimit } from "@rent/shared";
import { AccessGuard } from "../auth/access.guard";
import { AuthModule } from "../auth/auth.module";
import { DatabaseModule } from "../database";
import { OwnerGuard } from "../properties/owner.guard";
import { ImageStore, LocalImageStore } from "../properties/assets/image-store";
import { parseInput } from "../parse-input";
import { MaintenanceService } from "./maintenance.service";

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
  constructor(private service: MaintenanceService) {}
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
@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [MaintenanceController],
  providers: [
    OwnerGuard,
    MaintenanceService,
    { provide: ImageStore, useClass: LocalImageStore },
  ],
})
export class MaintenanceModule {}
