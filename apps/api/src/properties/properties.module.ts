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
  propertyCreate,
  propertyPatch,
  propertyQuery,
  propertyTypes,
  propertyStates,
  wardQuery,
} from "@rent/shared";
import { DatabaseModule } from "../database";
import { AuthModule } from "../auth/auth.module";
import { AccessGuard } from "../auth/access.guard";
import type { Principal } from "../auth/session.service";
import { parseInput } from "../parse-input";
import { PropertiesService } from "./properties.service";
import { provinces, wards } from "./locations";

type Request = { user: Principal };
@Injectable()
class OwnerGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    return ctx.switchToHttp().getRequest<Request>().user.role === "USER";
  }
}
@ApiTags("Địa chỉ")
@Controller("locations")
class LocationsController {
  @Get("provinces")
  @ApiOperation({ summary: "Tỉnh và thành phố" })
  provinces(@Query() query: unknown) {
    parseInput(z.strictObject({}), query);
    return { data: provinces };
  }
  @Get("wards")
  @ApiOperation({ summary: "Phường, xã và đặc khu theo tỉnh" })
  @ApiQuery({ name: "provinceCode", example: "01" })
  wards(@Query() query: unknown) {
    return { data: wards(parseInput(wardQuery, query).provinceCode) };
  }
}
function body(input: z.ZodType) {
  const { $schema, ...schema } = z.toJSONSchema(input, {
    io: "input",
    target: "draft-7",
  });
  return ApiBody({ schema: schema as object });
}
@ApiTags("Khu trọ")
@ApiBearerAuth()
@Controller("properties")
@UseGuards(AccessGuard, OwnerGuard)
class PropertiesController {
  constructor(private service: PropertiesService) {}
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Tìm khu trọ của tôi theo tên hoặc địa chỉ" })
  @ApiQuery({ name: "q", required: false })
  @ApiQuery({ name: "status", enum: propertyStates.options, required: false })
  @ApiQuery({ name: "type", enum: propertyTypes.options, required: false })
  @ApiQuery({ name: "page", type: Number, required: false })
  @ApiQuery({ name: "limit", type: Number, required: false })
  async list(@Req() { user }: Request, @Query() query: unknown) {
    return {
      data: await this.service.list(user.id, parseInput(propertyQuery, query)),
    };
  }
  @Get(":id")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Chi tiết khu trọ của tôi" })
  async detail(
    @Req() { user }: Request,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return { data: await this.service.detail(user.id, id) };
  }
  @Post()
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Tạo khu trọ",
    description:
      "Với WHOLE_HOUSE, bắt buộc gửi house. Các loại còn lại không gửi house. Giá và diện tích là chuỗi thập phân.",
  })
  @body(propertyCreate)
  async create(@Req() { user }: Request, @Body() input: unknown) {
    return {
      data: await this.service.create(
        user.id,
        parseInput(propertyCreate, input),
      ),
    };
  }
  @Patch(":id")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Sửa khu trọ theo phiên bản updatedAt",
    description:
      "Gửi cả cặp tọa độ nếu thay đổi. Giá trị null cho cả hai để bỏ tọa độ.",
  })
  @body(propertyPatch)
  async update(
    @Req() { user }: Request,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.service.update(
        user.id,
        id,
        parseInput(propertyPatch, input),
      ),
    };
  }
}
@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [PropertiesController, LocationsController],
  providers: [PropertiesService, OwnerGuard],
})
export class PropertiesModule {}
