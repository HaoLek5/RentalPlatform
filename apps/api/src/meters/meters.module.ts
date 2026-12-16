import {
  Body,
  Controller,
  Get,
  Header,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiBody, ApiBearerAuth, ApiOperation } from "@nestjs/swagger";
import { z } from "zod";
import { installMeter, switchMeter, meterMark } from "@rent/shared";
import { AccessGuard } from "../auth/access.guard";
import { AuthModule } from "../auth/auth.module";
import { DatabaseModule } from "../database";
import { OwnerGuard } from "../properties/owner.guard";
import { parseInput } from "../parse-input";
import { Meters } from "./meters.service";
import { UsageService } from "./usage.service";
import { ReadingController } from "./reading.controller";
import { Readings } from "./readings.service";
import { ImageStore, LocalImageStore } from "../properties/assets/image-store";

type Owner = { user: { id: string } };
function body(input: z.ZodType) {
  const { $schema, ...schema } = z.toJSONSchema(input, {
    io: "input",
    target: "draft-7",
  });
  return ApiBody({ schema: schema as object });
}
@ApiTags("Đồng hồ điện nước")
@ApiBearerAuth()
@Controller("units/:unitId/meters")
@UseGuards(AccessGuard, OwnerGuard)
class MeterController {
  constructor(private meters: Meters) {}
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Đồng hồ, các chu kỳ và mốc đã duyệt" })
  async list(
    @Req() { user }: Owner,
    @Param("unitId", ParseUUIDPipe) room: string,
  ) {
    return { data: await this.meters.list(user.id, room) };
  }
  @Post()
  @body(installMeter)
  @ApiOperation({ summary: "Lắp đồng hồ và ghi chỉ số ban đầu" })
  async create(
    @Req() { user }: Owner,
    @Param("unitId", ParseUUIDPipe) room: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.meters.install(
        user.id,
        room,
        parseInput(installMeter, input),
      ),
    };
  }
  @Post(":id/events")
  @body(switchMeter)
  @ApiOperation({ summary: "Thay hoặc đặt lại đồng hồ" })
  async change(
    @Req() { user }: Owner,
    @Param("unitId", ParseUUIDPipe) room: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.meters.record(
        user.id,
        room,
        id,
        parseInput(switchMeter, input),
      ),
    };
  }
  @Post(":id/marks")
  @body(meterMark)
  @ApiOperation({ summary: "Chốt chỉ số nhận phòng, trả phòng hoặc đổi giá" })
  async mark(
    @Req() { user }: Owner,
    @Param("unitId", ParseUUIDPipe) room: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.meters.record(
        user.id,
        room,
        id,
        parseInput(meterMark, input),
      ),
    };
  }
}
@Module({
  imports: [AuthModule, DatabaseModule],
  providers: [
    OwnerGuard,
    Meters,
    Readings,
    UsageService,
    { provide: ImageStore, useClass: LocalImageStore },
  ],
  controllers: [MeterController, ReadingController],
})
export class MetersModule {}
