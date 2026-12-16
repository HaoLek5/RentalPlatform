import {
  Module,
  Controller,
  Get,
  Post,
  Req,
  Param,
  ParseUUIDPipe,
  Query,
  Body,
  Header,
  HttpCode,
  UseGuards,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
  ApiBody,
} from "@nestjs/swagger";
import { z } from "zod";
import { billMonth, previewInput } from "@rent/shared";
import { AccessGuard } from "../auth/access.guard";
import { AuthModule } from "../auth/auth.module";
import { DatabaseModule } from "../database";
import { OwnerGuard } from "../properties/owner.guard";
import { parseInput } from "../parse-input";
import { BillingService } from "./billing.service";

type Owner = { user: { id: string } };
const { $schema, ...schema } = z.toJSONSchema(previewInput, {
  io: "input",
  target: "draft-7",
});
@Controller()
@ApiTags("Tính tiền thuê")
@ApiBearerAuth()
@UseGuards(AccessGuard, OwnerGuard)
class BillingController {
  constructor(private service: BillingService) {}
  @Get("properties/:id/billing")
  @Header("Cache-Control", "private, no-store")
  @ApiQuery({ name: "period", example: "2026-12" })
  @ApiOperation({
    summary: "Hợp đồng đã nhận phòng trong kỳ thu và kỳ liền trước",
  })
  async targets(
    @Req() { user }: Owner,
    @Param("id", ParseUUIDPipe) id: string,
    @Query("period") period: unknown,
  ) {
    return {
      data: await this.service.targets(
        user.id,
        id,
        parseInput(billMonth, period),
      ),
    };
  }
  @Post("contracts/:id/billing-preview")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  @ApiBody({ schema: schema as object })
  @ApiOperation({ summary: "Tính thử theo hợp đồng, chưa lưu hóa đơn" })
  async preview(
    @Req() { user }: Owner,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.service.run(
        user.id,
        id,
        parseInput(previewInput, input),
      ),
    };
  }
}
@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [BillingController],
  providers: [BillingService, OwnerGuard],
})
export class BillingModule {}
