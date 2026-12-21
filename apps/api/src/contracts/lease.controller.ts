import {
  Body,
  Controller,
  Get,
  Post,
  Param,
  ParseUUIDPipe,
  Req,
  UseGuards,
  Header,
  HttpCode,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags, ApiBody, ApiOperation } from "@nestjs/swagger";
import { z } from "zod";
import {
  leaseVersion,
  depositAction,
  checkoutInput,
  settlementInput,
  renewalInput,
  handoverInput,
  invitationInput,
  inviteRecipient,
} from "@rent/shared";
import { AccessGuard } from "../auth/access.guard";
import { AuthGuardrails } from "../auth/rate.guard";
import { OwnerGuard } from "../properties/owner.guard";
import { parseInput } from "../parse-input";
import { LeaseService } from "./lease.service";
import { CheckoutService } from "./checkout.service";
import { SettlementService } from "./settlement.service";
import { ContractsService } from "./contracts.service";
import { DepositsService } from "./deposits.service";
import { InvitationService } from "./invitation.service";
type Actor = { user: { id: string } };
const empty = z.strictObject({});
function body(input: z.ZodType) {
  const { $schema, ...schema } = z.toJSONSchema(input, {
    io: "input",
    target: "draft-7",
  });
  return ApiBody({ schema: schema as object });
}
@ApiBearerAuth()
@ApiTags("Bàn giao và cư trú")
@Controller()
@UseGuards(AccessGuard, OwnerGuard)
export class LeaseController {
  constructor(
    private service: LeaseService,
    private invites: InvitationService,
    private deposits: DepositsService,
    private contracts: ContractsService,
    private checkout: CheckoutService,
    private settlement: SettlementService,
  ) {}
  @Get("tenancy/settlements")
  @ApiOperation({ summary: "Danh sách quyết toán của đại diện người thuê" })
  @Header("Cache-Control", "private, no-store")
  async settlementList(@Req() { user }: Actor) {
    return { data: await this.settlement.mine(user.id) };
  }
  @Get("leases/:id/settlement")
  @ApiOperation({ summary: "Xem bảng đối chiếu và trạng thái quyết toán" })
  @Header("Cache-Control", "private, no-store")
  async settlementView(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return { data: await this.settlement.get(user.id, id) };
  }
  @Post("leases/:id/settlement")
  @ApiOperation({
    summary: "Đề xuất, phản hồi, ghi sổ quyết toán hoặc thanh lý hợp đồng",
  })
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  @body(settlementInput)
  async settle(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.settlement.change(
        user.id,
        id,
        parseInput(settlementInput, input),
      ),
    };
  }
  @Post("leases/:id/checkout")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  @body(checkoutInput)
  @ApiOperation({
    summary: "Đề nghị, xác nhận, hủy lịch hoặc ghi nhận bàn giao trả phòng",
  })
  async checkoutAction(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.checkout.change(
        user.id,
        id,
        parseInput(checkoutInput, input),
      ),
    };
  }
  @Get("handovers")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Hồ sơ bàn giao trả phòng của chủ trọ" })
  async handovers(@Req() { user }: Actor) {
    return { data: await this.checkout.list(user.id) };
  }
  @Post("leases/:id/renew")
  @HttpCode(200)
  @body(renewalInput)
  @ApiOperation({
    summary: "Tạo hợp đồng kế tiếp dạng nháp, kế thừa điều kiện cuối kỳ",
  })
  async renew(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.contracts.save(user.id, {
        previousId: id,
        ...parseInput(renewalInput, input),
      }),
    };
  }
  @Get("leases/:id/carry")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Đối chiếu cọc hai kỳ trước khi chuyển tiếp" })
  async carry(@Req() { user }: Actor, @Param("id", ParseUUIDPipe) id: string) {
    return { data: await this.service.carryPreview(user.id, id) };
  }
  @Get("leases/:id/deposits")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Sổ cọc của hợp đồng đã xác lập" })
  async depositList(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return { data: await this.deposits.get(user.id, id) };
  }
  @Post("leases/:id/deposits")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  @body(depositAction)
  @ApiOperation({ summary: "Ghi nhận tiền cọc hoặc đảo toàn bộ một khoản thu" })
  async depositPost(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return {
      data: await this.deposits.post(
        user.id,
        id,
        parseInput(depositAction, input),
      ),
    };
  }
  @Get("leases")
  @ApiOperation({
    summary: "Hợp đồng đã xác lập hoặc đang thuê do chủ trọ quản lý",
  })
  @Header("Cache-Control", "no-store")
  async list(@Req() { user }: Actor) {
    return { data: await this.service.list(user.id) };
  }
  @Get("tenancy")
  @ApiOperation({ summary: "Danh sách hợp đồng đang ở đã xác nhận của cư dân" })
  @Header("Cache-Control", "no-store")
  async mine(@Req() { user }: Actor) {
    return { data: await this.service.tenancy(user.id) };
  }
  @Post("leases/:id/establish")
  @UseGuards(AuthGuardrails)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Xác lập hợp đồng" })
  @body(leaseVersion)
  async establish(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    const data = parseInput(leaseVersion, input);
    return { data: await this.service.transition(user.id, id, data.updatedAt) };
  }
  @Post("leases/:id/move-in")
  @UseGuards(AuthGuardrails)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Ghi nhận bàn giao" })
  @body(handoverInput)
  async moveIn(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    const data = parseInput(handoverInput, input);
    return {
      data: await this.service.transition(
        user.id,
        id,
        data.updatedAt,
        data.actualMoveInDate,
        data.carry,
      ),
    };
  }
  @Post("leases/:id/members/:member/invite")
  @UseGuards(AuthGuardrails)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Mời hoặc gửi lại" })
  @body(inviteRecipient)
  async invite(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("member", ParseUUIDPipe) member: string,
    @Body() input: unknown,
  ) {
    const data = parseInput(inviteRecipient, input);
    return { data: await this.invites.issue(user.id, id, member, data.email) };
  }
  @Post("leases/:id/members/:member/revoke")
  @UseGuards(AuthGuardrails)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Thu hồi lời mời" })
  @body(empty)
  async revoke(
    @Req() { user }: Actor,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("member", ParseUUIDPipe) member: string,
    @Body() input: unknown,
  ) {
    parseInput(empty, input);
    return { data: await this.invites.issue(user.id, id, member) };
  }
  @Post("tenancy/preview")
  @UseGuards(AuthGuardrails)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Xem thông tin trước khi xác nhận" })
  @body(invitationInput)
  async preview(@Req() { user }: Actor, @Body() input: unknown) {
    const data = parseInput(invitationInput, input);
    return { data: await this.invites.respond(user.id, data.token, "preview") };
  }
  @Post("tenancy/accept")
  @UseGuards(AuthGuardrails)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Xác nhận cư trú" })
  @body(invitationInput)
  async accept(@Req() { user }: Actor, @Body() input: unknown) {
    const data = parseInput(invitationInput, input);
    return { data: await this.invites.respond(user.id, data.token, "accept") };
  }
  @Post("tenancy/reject")
  @UseGuards(AuthGuardrails)
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Từ chối lời mời" })
  @body(invitationInput)
  async reject(@Req() { user }: Actor, @Body() input: unknown) {
    const data = parseInput(invitationInput, input);
    return { data: await this.invites.respond(user.id, data.token, "reject") };
  }
}
