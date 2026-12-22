import { Database } from "../database";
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
} from "@rent/shared";
import { AccessGuard } from "../auth/access.guard";
import { OwnerGuard } from "../properties/owner.guard";
import { parseInput } from "../parse-input";
import { LeaseService } from "./lease.service";
import { CheckoutService } from "./checkout.service";
import { SettlementService } from "./settlement.service";
import { ContractsService } from "./contracts.service";
import { DepositsService } from "./deposits.service";
type Actor = { user: { id: string } };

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
    private db: Database,
    private deposits: DepositsService,
    private contracts: ContractsService,
    private checkout: CheckoutService,
    private settlement: SettlementService,
  ) {}

  @Get("owner/pending")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Việc cần chủ trọ xử lý tại tất cả khu" })
  async pending(@Req() { user }: Actor) {
    const property = { ownerId: user.id },
      contract = { createdById: user.id, unit: { property } };
    const [readings, claims, repairs, moves] = await this.db.$transaction([
      this.db.meterReading.findMany({
        where: { status: "PENDING", meter: { unit: { property } } },
        select: {
          id: true,
          meter: {
            select: {
              unit: {
                select: { code: true, property: { select: { name: true } } },
              },
            },
          },
        },
      }),
      this.db.paymentClaim.findMany({
        where: {
          status: "PENDING",
          invoice: { contract, createdById: user.id },
        },
        select: { id: true, invoice: { select: { code: true } } },
      }),
      this.db.maintenanceRequest.findMany({
        where: {
          contract,
          OR: [
            { costStatus: { in: ["DISPUTED", "PENDING_CONFIRMATION"] } },
            {
              status: {
                in: [
                  "OPEN",
                  "ACKNOWLEDGED",
                  "REOPENED",
                  "IN_PROGRESS",
                  "RESOLVED",
                ],
              },
            },
          ],
        },
        select: {
          id: true,
          title: true,
          costStatus: true,
          contract: { select: { code: true } },
        },
      }),
      this.db.contractSettlement.findMany({
        where: { contract, finalizedAt: null },
        select: {
          id: true,
          status: true,
          handedOverAt: true,
          contract: { select: { code: true } },
          offlineAgreements: {
            where: { kind: "HANDOVER" },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { outcome: true },
          },
        },
      }),
    ]);
    return {
      data: [
        ...readings.map((r) => ({
          id: r.id,
          href: "/readings",
          label:
            "Duyệt chỉ số · " +
            r.meter.unit.property.name +
            " · " +
            r.meter.unit.code,
        })),
        ...claims.map((r) => ({
          id: r.id,
          href: "/billing",
          label: "Đối chiếu chuyển khoản · " + r.invoice.code,
        })),
        ...repairs.map((r) => ({
          id: r.id,
          href: "/maintenance",
          label:
            (r.costStatus === "DISPUTED" ? "Tranh chấp chi phí" : "Bảo trì") +
            " · " +
            r.contract.code +
            " · " +
            r.title,
        })),
        ...moves.map((r) => ({
          id: r.id,
          href: "/contracts",
          label:
            (r.status === "DISPUTED" ||
            r.offlineAgreements[0]?.outcome === "DISPUTED"
              ? "Tranh chấp"
              : r.handedOverAt
                ? "Quyết toán"
                : "Trả phòng") +
            " · " +
            r.contract.code,
        })),
      ],
    };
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

  @Post("leases/:id/establish")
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
}
