import {
  Module,
  UseInterceptors,
  UploadedFile,
  StreamableFile,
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
  ApiConsumes,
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
import { dashboard } from "./dashboard";
import { finance, spreadsheet } from "./finance";
import { reverseInput, financeFilter, dashboardFilter } from "@rent/shared";
import { Database, DatabaseModule } from "../database";
import { OwnerGuard } from "../properties/owner.guard";
import { parseInput } from "../parse-input";
import { BillingService } from "./billing.service";
import { Payments } from "./payments";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  imageLimit,
  receiptInput,
  decisionInput,
  claimInput,
} from "@rent/shared";
import { ImageStore, LocalImageStore } from "../properties/assets/image-store";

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
    private db: Database,
    private service: BillingService,
    private invoices: Invoices,
    private banks: Banks,
    private payments: Payments,
  ) {}
  private report(owner: string, query: unknown) {
    const filter = parseInput(financeFilter, query);
    return this.db.$transaction((tx) => finance(tx, owner, filter), {
      isolationLevel: "RepeatableRead",
    });
  }
  @Get("owner/finance")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Đối chiếu tài chính theo tháng" })
  @ApiQuery({ name: "period", type: String })
  @ApiQuery({ name: "propertyId", type: String, required: false })
  async finance(@Req() { user }: Owner, @Query() query: unknown) {
    return { data: await this.report(user.id, query) };
  }
  @Get("owner/finance.xlsx")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Xuất báo cáo Excel" })
  @ApiQuery({ name: "period", type: String })
  @ApiQuery({ name: "propertyId", type: String, required: false })
  async excel(@Req() { user }: Owner, @Query() query: unknown) {
    const filter = parseInput(financeFilter, query);
    const data = await this.report(user.id, filter);
    return new StreamableFile(await spreadsheet(data, filter.propertyId), {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      disposition: 'attachment; filename="finance-' + data.period + '.xlsx"',
    });
  }
  @Post("payments/:id/reverse")
  @HttpCode(200)
  @ApiOperation({ summary: "Đảo toàn bộ phiếu thu trực tiếp trước quyết toán" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["reason"],
      properties: { reason: { type: "string", maxLength: 500 } },
    },
  })
  async reverse(
    @Req() { user }: Owner,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.payments.reverse(
        user.id,
        id,
        parseInput(reverseInput, body).reason,
      ),
    };
  }
  @Get("owner/dashboard")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Tổng quan vận hành các khu trọ của tôi" })
  @ApiQuery({ name: "propertyId", type: String, required: false })
  async summary(@Req() { user }: Owner, @Query() query: unknown) {
    const { propertyId } = parseInput(dashboardFilter, query);
    return {
      data: await this.db.$transaction(
        (tx) => dashboard(tx, user.id, propertyId),
        { isolationLevel: "RepeatableRead" },
      ),
    };
  }
  @Get("debts")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({
    summary: "Công nợ hóa đơn định kỳ của các khu thuộc chủ trọ",
  })
  async debts(@Req() { user }: Owner) {
    return { data: await this.invoices.debts(user.id) };
  }
  @Get("tenancy/invoice-history")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({
    summary: "Hóa đơn đứng tên người thuê sau khi kết thúc hợp đồng",
  })
  async history(@Req() { user }: Owner) {
    return { data: await this.invoices.history(user.id) };
  }
  @Get("tenancy/:id/invoices")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({
    summary: "Hóa đơn đã phát hành cho người đại diện đang cư trú",
  })
  async tenant(@Req() { user }: Owner, @Param("id", ParseUUIDPipe) id: string) {
    return { data: await this.invoices.tenant(user.id, id) };
  }
  @Post("invoices/:id/receipts")
  @HttpCode(200)
  @ApiOperation({ summary: "Ghi nhận một phần hoặc toàn bộ số tiền đã nhận" })
  @ApiBody({
    schema: z.toJSONSchema(receiptInput, {
      io: "input",
      target: "draft-7",
    }) as object,
  })
  async receive(
    @Req() { user }: Owner,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.payments.receive(
        user.id,
        id,
        parseInput(receiptInput, body),
      ),
    };
  }
  @Post("invoices/:id/claims")
  @HttpCode(200)
  @ApiOperation({ summary: "Báo chuyển khoản, có thể kèm ảnh riêng tư" })
  @ApiConsumes("multipart/form-data", "application/json")
  @ApiBody({
    schema: {
      type: "object",
      required: ["amount"],
      properties: {
        amount: { type: "string" },
        file: { type: "string", format: "binary" },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: imageLimit, files: 1, fields: 1 },
    }),
  )
  async claim(
    @Req() { user }: Owner,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    return {
      data: await this.payments.submit(
        user.id,
        id,
        parseInput(claimInput, body).amount,
        file?.buffer,
      ),
    };
  }
  @Post("invoices/:id/claims/:claimId/review")
  @HttpCode(200)
  @ApiOperation({ summary: "Xác nhận tiền vào hoặc từ chối có lý do" })
  @ApiBody({
    schema: z.toJSONSchema(decisionInput, {
      io: "input",
      target: "draft-7",
    }) as object,
  })
  async review(
    @Req() { user }: Owner,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("claimId", ParseUUIDPipe) claimId: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.payments.review(
        user.id,
        id,
        claimId,
        parseInput(decisionInput, body),
      ),
    };
  }
  @Get("claims/:id/proof")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  @ApiOperation({ summary: "Chủ trọ xem ảnh báo chuyển khoản" })
  async proof(@Req() { user }: Owner, @Param("id", ParseUUIDPipe) id: string) {
    return new StreamableFile(await this.payments.proof(user.id, id), {
      type: "image/webp",
    });
  }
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
  providers: [
    BillingService,
    OwnerGuard,
    Invoices,
    Banks,
    Payments,
    { provide: ImageStore, useClass: LocalImageStore },
  ],
})
export class BillingModule {}
