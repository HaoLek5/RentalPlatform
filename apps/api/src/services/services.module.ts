import {
  Body,
  Controller,
  Get,
  Post,
  Put,
  Query,
  Req,
  Param,
  Module,
  ParseUUIDPipe,
  UseGuards,
  Header,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiTags,
  ApiBody,
  ApiQuery,
  ApiOperation,
} from "@nestjs/swagger";
import { z } from "zod";
import {
  serviceInput,
  serviceEdit,
  roomSetting,
  rateChange,
} from "@rent/shared";
import { DatabaseModule } from "../database";
import { AuthModule } from "../auth/auth.module";
import { AccessGuard } from "../auth/access.guard";
import { OwnerGuard } from "../properties/owner.guard";
import { parseInput } from "../parse-input";
import { Catalog } from "./catalog";
import { Rates } from "./rates";
type Owner = { user: { id: string } };
function body(input: z.ZodType) {
  const { $schema, ...schema } = z.toJSONSchema(input, {
    io: "input",
    target: "draft-7",
  });
  return ApiBody({ schema: schema as object });
}
@Controller()
@ApiTags("Dịch vụ và giá")
@ApiBearerAuth()
@UseGuards(AccessGuard, OwnerGuard)
class ServicesController {
  constructor(
    private catalog: Catalog,
    private rates: Rates,
  ) {}
  @Get("properties/:propertyId/services")
  @Header("Cache-Control", "no-store")
  @ApiQuery({ name: "unitId", required: false })
  @ApiOperation({ summary: "Danh mục và cấu hình hiệu lực theo phòng" })
  async list(
    @Req() { user }: Owner,
    @Param("propertyId", ParseUUIDPipe) propertyId: string,
    @Query("unitId") room: unknown,
  ) {
    return {
      data: await this.catalog.list(
        user.id,
        propertyId,
        parseInput(z.uuid().optional(), room),
      ),
    };
  }
  @Post("properties/:propertyId/services")
  @body(serviceInput)
  @ApiOperation({ summary: "Thêm dịch vụ cho khu trọ" })
  async create(
    @Req() { user }: Owner,
    @Param("propertyId", ParseUUIDPipe) propertyId: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.catalog.save(
        user.id,
        propertyId,
        parseInput(serviceInput, input),
      ),
    };
  }
  @Put("properties/:propertyId/services/:id")
  @body(serviceEdit)
  @ApiOperation({ summary: "Cập nhật dịch vụ, giữ nguyên hợp đồng" })
  async edit(
    @Req() { user }: Owner,
    @Param("propertyId", ParseUUIDPipe) propertyId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    const { updatedAt, ...data } = parseInput(serviceEdit, input);
    return {
      data: await this.catalog.save(user.id, propertyId, data, {
        id,
        updatedAt,
      }),
    };
  }
  @Put("properties/:propertyId/services/:id/units/:unitId")
  @body(roomSetting)
  @ApiOperation({ summary: "Tùy chỉnh hoặc khôi phục mặc định cho phòng" })
  async room(
    @Req() { user }: Owner,
    @Param("propertyId", ParseUUIDPipe) propertyId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("unitId", ParseUUIDPipe) unitId: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.catalog.configure(
        user.id,
        propertyId,
        id,
        unitId,
        parseInput(roomSetting, input),
      ),
    };
  }
  @Post("leases/:id/fees/:feeId/rates")
  @body(rateChange)
  @ApiOperation({
    summary: "Chốt phiên bản giá mới cho một khoản phí hợp đồng",
  })
  async rate(
    @Req() { user }: Owner,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("feeId", ParseUUIDPipe) feeId: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.rates.change(
        user.id,
        id,
        feeId,
        parseInput(rateChange, input),
      ),
    };
  }
}
@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [ServicesController],
  providers: [Catalog, Rates, OwnerGuard],
})
export class ServicesModule {}
