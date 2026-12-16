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
import {
  billMonth,
  previewInput,
  draftBatch,
  cancelInvoice,
} from "@rent/shared";
import { Invoices } from "./invoices";
import { Banks } from "./banks";
import { bankAction, issueInput } from "@rent/shared";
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
  constructor(
    private service: BillingService,
    private invoices: Invoices,
    private banks: Banks,
  ) {}
  @Get("properties/:id/banks")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({
    summary: "Tài khoản nhận tiền của chủ trọ và cấu hình riêng cho khu",
  })
  async banksList(
    @Req() { user }: Owner,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return { data: await this.banks.settings(user.id, id) };
  }
  @Post("properties/:id/banks")
  @HttpCode(200)
  @ApiOperation({ summary: "Thêm, bật, tắt hoặc chọn tài khoản nhận tiền" })
  @ApiBody({
    schema: z.toJSONSchema(bankAction, {
      io: "input",
      target: "draft-7",
    }) as object,
  })
  async bankEdit(
    @Req() { user }: Owner,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.banks.update(user.id, id, parseInput(bankAction, body)),
    };
  }
  @Get("properties/:id/invoices")
  @Header("Cache-Control", "private, no-store")
  @ApiQuery({ name: "period", example: "2026-12" })
  @ApiOperation({ summary: "Danh sách hóa đơn định kỳ theo khu và tháng" })
  async list(
    @Req() { user }: Owner,
    @Param("id", ParseUUIDPipe) id: string,
    @Query("period") period: unknown,
  ) {
    return {
      data: await this.invoices.list(
        user.id,
        id,
        parseInput(billMonth, period),
      ),
    };
  }
  @Post("properties/:id/invoices/drafts")
  @HttpCode(200)
  @ApiBody({
    schema: z.toJSONSchema(draftBatch, {
      io: "input",
      target: "draft-7",
    }) as object,
  })
  @ApiOperation({ summary: "Tạo nháp độc lập cho tối đa 50 hợp đồng" })
  async drafts(
    @Req() { user }: Owner,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.invoices.drafts(
        user.id,
        id,
        parseInput(draftBatch, body),
      ),
    };
  }
  @Post("invoices/:id/issue")
  @HttpCode(200)
  @ApiOperation({ summary: "Đối chiếu và phát hành nháp" })
  @ApiBody({
    schema: z.toJSONSchema(issueInput, {
      io: "input",
      target: "draft-7",
    }) as object,
  })
  async issue(
    @Req() { user }: Owner,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.invoices.change(
        user.id,
        id,
        undefined,
        parseInput(issueInput, body ?? {}).bankAccountId,
      ),
    };
  }
  @Post("invoices/:id/void")
  @HttpCode(200)
  @ApiBody({
    schema: z.toJSONSchema(cancelInvoice, { target: "draft-7" }) as object,
  })
  @ApiOperation({ summary: "Hủy hóa đơn có lý do" })
  async cancel(
    @Req() { user }: Owner,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.invoices.change(
        user.id,
        id,
        parseInput(cancelInvoice, body).reason,
      ),
    };
  }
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
  providers: [BillingService, OwnerGuard, Invoices, Banks],
})
export class BillingModule {}
