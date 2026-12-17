import {
  Body,
  Controller,
  Get,
  Header,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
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
import { draftInput, draftQuery, draftUpdate } from "@rent/shared";
import { AccessGuard } from "../auth/access.guard";
import { AuthModule } from "../auth/auth.module";
import { OwnerGuard } from "../properties/owner.guard";
import { DatabaseModule } from "../database";
import { parseInput } from "../parse-input";
import { ContractsService } from "./contracts.service";
import { LeaseController } from "./lease.controller";
import { LeaseService } from "./lease.service";
import { CheckoutService } from "./checkout.service";
import { SettlementService } from "./settlement.service";
import { DepositsService } from "./deposits.service";
import { InvitationService } from "./invitation.service";

type Owner = { user: { id: string } };
function body(input: z.ZodType) {
  const { $schema, ...schema } = z.toJSONSchema(input, {
    io: "input",
    target: "draft-7",
  });
  return ApiBody({ schema: schema as object });
}
@ApiTags("Hợp đồng nháp")
@ApiBearerAuth()
@Controller("contracts")
@UseGuards(AccessGuard, OwnerGuard)
class ContractsController {
  constructor(private service: ContractsService) {}
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Bản nháp của chủ trọ" })
  @ApiQuery({ name: "page", type: Number, required: false })
  @ApiQuery({ name: "limit", type: Number, required: false })
  async list(@Req() { user }: Owner, @Query() q: unknown) {
    return {
      data: await this.service.list(user.id, parseInput(draftQuery, q)),
    };
  }
  @Get(":id")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Chi tiết hợp đồng nháp" })
  async detail(@Req() { user }: Owner, @Param("id", ParseUUIDPipe) id: string) {
    return { data: await this.service.detail(user.id, id) };
  }
  @Post()
  @body(draftInput)
  @ApiOperation({ summary: "Tạo nháp, chưa giữ phòng" })
  async create(@Req() { user }: Owner, @Body() input: unknown) {
    return {
      data: await this.service.save(user.id, parseInput(draftInput, input)),
    };
  }
  @Put(":id")
  @body(draftUpdate)
  @ApiOperation({ summary: "Thay toàn bộ nội dung nháp trong cùng phòng" })
  async replace(
    @Req() { user }: Owner,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    const { updatedAt, ...data } = parseInput(draftUpdate, input);
    return { data: await this.service.save(user.id, data, { id, updatedAt }) };
  }
}
@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [ContractsController, LeaseController],
  providers: [
    CheckoutService,
    SettlementService,
    OwnerGuard,
    ContractsService,
    LeaseService,
    InvitationService,
    DepositsService,
  ],
})
export class ContractsModule {}
