import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  assetVersion,
  optionsChange,
  imageLimit,
  galleryEdit,
} from "@rent/shared";
import { z } from "zod";
import { AccessGuard } from "../../auth/access.guard";
import type { Principal } from "../../auth/session.service";
import { parseInput } from "../../parse-input";
import { OptionsService } from "./options.service";
import { MediaService } from "./media.service";
import { OwnerGuard } from "../owner.guard";
type Request = { user: Principal };
function spec(input: z.ZodType) {
  const { $schema, ...schema } = z.toJSONSchema(input, {
    io: "input",
    target: "draft-7",
  });
  return ApiBody({ schema: schema as object });
}
@ApiBearerAuth()
@UseGuards(AccessGuard, OwnerGuard)
abstract class AssetsController {
  abstract kind: "properties" | "units";
  constructor(
    private options: OptionsService,
    private media: MediaService,
  ) {}
  private target(req: Request, id: string) {
    return { kind: this.kind, id, ownerId: req.user.id };
  }
  @Get("options")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Danh mục trực tiếp và kế thừa" })
  async list(@Req() req: Request, @Param("id", ParseUUIDPipe) id: string) {
    return { data: await this.options.read(this.target(req, id)) };
  }
  @Patch("options")
  @spec(optionsChange)
  @ApiOperation({ summary: "Thêm hoặc bỏ lựa chọn, ngoại lệ theo phiên bản" })
  async save(
    @Req() req: Request,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.options.save(
        this.target(req, id),
        parseInput(optionsChange, input),
      ),
    };
  }
  @Get("media")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Danh sách ảnh riêng tư" })
  async gallery(@Req() req: Request, @Param("id", ParseUUIDPipe) id: string) {
    return { data: await this.media.list(this.target(req, id)) };
  }
  @Get("media/:mediaId")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  @ApiOperation({ summary: "Đọc ảnh đã kiểm tra quyền sở hữu" })
  async image(
    @Req() req: Request,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("mediaId", ParseUUIDPipe) mediaId: string,
  ) {
    return new StreamableFile(
      await this.media.read(this.target(req, id), mediaId),
      { type: "image/webp" },
    );
  }
  @Post("media")
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["file", "updatedAt"],
      properties: {
        updatedAt: { type: "string", format: "date-time" },
        file: { type: "string", format: "binary" },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: imageLimit, files: 1, fields: 1, fieldSize: 128 },
    }),
  )
  @ApiOperation({
    summary: "Tải một ảnh tĩnh JPEG, PNG hoặc WebP tối đa 10 MiB",
  })
  async upload(
    @Req() req: Request,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    return {
      data: await this.media.upload(
        this.target(req, id),
        parseInput(assetVersion, input).updatedAt,
        file?.buffer,
      ),
    };
  }
  @Patch("media")
  @spec(galleryEdit)
  @ApiOperation({ summary: "Sắp xếp toàn bộ ảnh và chọn ảnh bìa" })
  async edit(
    @Req() req: Request,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.media.edit(
        this.target(req, id),
        parseInput(galleryEdit, input),
      ),
    };
  }
  @Delete("media/:mediaId")
  @spec(assetVersion)
  @ApiOperation({ summary: "Gỡ ảnh khỏi tài sản" })
  async remove(
    @Req() req: Request,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("mediaId", ParseUUIDPipe) mediaId: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.media.detach(
        this.target(req, id),
        mediaId,
        parseInput(assetVersion, input).updatedAt,
      ),
    };
  }
}
@ApiTags("Danh mục và ảnh khu")
@Controller("properties/:id")
export class PropertyAssetsController extends AssetsController {
  kind = "properties" as const;
}
@ApiTags("Danh mục và ảnh phòng")
@Controller("units/:id")
export class UnitAssetsController extends AssetsController {
  kind = "units" as const;
}
