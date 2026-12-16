import {
  Body,
  Controller,
  Get,
  Header,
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
import { UnitsService } from "./units.service";
import { StatusService } from "./status.service";
import {
  propertyTransition,
  unitTransition,
  unitQuery,
  unitBatch,
  unitCreate,
  unitPatch,
  unitStates,
} from "@rent/shared";
import { provinces, wards } from "./locations";
import { OwnerGuard } from "./owner.guard";
import {
  PropertyAssetsController,
  UnitAssetsController,
} from "./assets/assets.controller";
import { OptionsService } from "./assets/options.service";
import { MediaService } from "./assets/media.service";
import { ImageStore, LocalImageStore } from "./assets/image-store";

type Request = { user: Principal };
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
@ApiTags("Phòng và vận hành")
@ApiBearerAuth()
@UseGuards(AccessGuard, OwnerGuard)
@Controller()
class UnitsController {
  constructor(
    private units: UnitsService,
    private states: StatusService,
  ) {}
  @Get("properties/:id/units")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Danh sách phòng trong khu" })
  @ApiQuery({ name: "q", required: false })
  @ApiQuery({ name: "status", enum: unitStates.options, required: false })
  @ApiQuery({
    name: "occupancy",
    enum: ["OCCUPIED", "VACANT", "SCHEDULED"],
    required: false,
  })
  @ApiQuery({ name: "page", type: Number, required: false })
  @ApiQuery({ name: "limit", type: Number, required: false })
  async list(
    @Req() { user }: Request,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() query: unknown,
  ) {
    return {
      data: await this.units.list(user.id, id, parseInput(unitQuery, query)),
    };
  }
  @Get("units/:id")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Chi tiết phòng" })
  async detail(
    @Req() { user }: Request,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return { data: await this.units.detail(user.id, id) };
  }
  @Post("properties/:id/units")
  @body(unitCreate)
  @ApiOperation({ summary: "Thêm một phòng" })
  async create(
    @Req() { user }: Request,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.units.create(user.id, id, parseInput(unitCreate, input)),
    };
  }
  @Post("properties/:id/units/batch")
  @body(unitBatch)
  @ApiOperation({
    summary: "Tạo tối đa 50 phòng theo mẫu",
    description:
      "Gửi preview=true để kiểm tra từng mã. Gửi lại cùng dữ liệu và preview=false để kiểm tra lại và lưu trong một giao dịch.",
  })
  async batch(
    @Req() { user }: Request,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.units.batch(user.id, id, parseInput(unitBatch, input)),
    };
  }
  @Patch("units/:id")
  @body(unitPatch)
  @ApiOperation({ summary: "Sửa thông tin phòng" })
  async update(
    @Req() { user }: Request,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.units.update(user.id, id, parseInput(unitPatch, input)),
    };
  }
  @Patch("properties/:id/status")
  @body(propertyTransition)
  @ApiOperation({ summary: "Thay đổi trạng thái khu, khôi phục về INACTIVE" })
  async property(
    @Req() { user }: Request,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.states.changeProperty(
        user.id,
        id,
        parseInput(propertyTransition, input),
      ),
    };
  }
  @Patch("units/:id/status")
  @body(unitTransition)
  @ApiOperation({ summary: "Thay đổi trạng thái phòng, khôi phục về INACTIVE" })
  async state(
    @Req() { user }: Request,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.states.changeUnit(
        user.id,
        id,
        parseInput(unitTransition, input),
      ),
    };
  }
}
@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [
    PropertiesController,
    LocationsController,
    UnitsController,
    PropertyAssetsController,
    UnitAssetsController,
  ],
  providers: [
    PropertiesService,
    OwnerGuard,
    UnitsService,
    StatusService,
    OptionsService,
    MediaService,
    { provide: ImageStore, useClass: LocalImageStore },
  ],
})
export class PropertiesModule {}
