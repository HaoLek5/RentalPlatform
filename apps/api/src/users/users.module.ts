import {
  Controller,
  Module,
  Get,
  Patch,
  Delete,
  Req,
  Body,
  Param,
  ParseUUIDPipe,
  UseGuards,
  HttpCode,
  Header,
} from "@nestjs/common";
import { ApiTags, ApiBearerAuth, ApiBody, ApiOperation } from "@nestjs/swagger";
import { modeUpdate, profileUpdate } from "@rent/shared";
import { DatabaseModule, Database } from "../database";
import { AuthModule } from "../auth/auth.module";
import { AccessGuard } from "../auth/access.guard";
import { SessionService, type Principal } from "../auth/session.service";
import { fail } from "../auth/config";
import { parseInput } from "../parse-input";

type Authorized = { user: Principal };
const profile = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  preferredMode: true,
  role: true,
  emailVerifiedAt: true,
  phoneVerifiedAt: true,
} as const;
function label(agent: string | null) {
  const ua = agent ?? "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox|FxiOS/.test(ua)
      ? "Firefox"
      : /Chrome|CriOS/.test(ua)
        ? "Chrome"
        : /Safari/.test(ua)
          ? "Safari"
          : "Trình duyệt khác";
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /Macintosh/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return [browser, os].filter(Boolean).join(" · ");
}

@Controller("users/me")
@ApiTags("Hồ sơ và phiên")
@ApiBearerAuth()
@UseGuards(AccessGuard)
class UsersController {
  constructor(
    private db: Database,
    private sessions: SessionService,
  ) {}
  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Hồ sơ của tôi" })
  async me(@Req() { user }: Authorized) {
    return {
      data: await this.db.user.findUniqueOrThrow({
        where: { id: user.id },
        select: profile,
      }),
    };
  }
  @Patch()
  @ApiOperation({ summary: "Cập nhật họ tên hoặc số điện thoại" })
  @ApiBody({
    schema: {
      type: "object",
      additionalProperties: false,
      minProperties: 1,
      properties: {
        fullName: { type: "string", minLength: 2, maxLength: 100 },
        phone: { type: "string", nullable: true },
      },
    },
  })
  async update(@Req() { user }: Authorized, @Body() body: unknown) {
    const patch = parseInput(profileUpdate, body);
    const data = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${user.id}::uuid FOR UPDATE`;
      const current = await tx.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { phone: true },
      });
      const reset = patch.phone !== undefined && current.phone !== patch.phone;
      return tx.user.update({
        where: { id: user.id },
        data: { ...patch, ...(reset ? { phoneVerifiedAt: null } : {}) },
        select: profile,
      });
    });
    return { data };
  }
  @Patch("mode")
  @ApiBody({
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["mode"],
      properties: { mode: { type: "string", enum: ["TENANT", "LANDLORD"] } },
    },
  })
  @ApiOperation({ summary: "Đổi chế độ giao diện USER" })
  async switchMode(@Req() { user }: Authorized, @Body() body: unknown) {
    if (user.role !== "USER")
      fail(403, "USER_ONLY", "Chỉ tài khoản người dùng được chuyển chế độ.");
    const { mode } = parseInput(modeUpdate, body);
    return {
      data: await this.db.user.update({
        where: { id: user.id },
        data: { preferredMode: mode },
        select: profile,
      }),
    };
  }
  @Get("sessions")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Các phiên còn hiệu lực của tôi" })
  async list(@Req() { user }: Authorized) {
    const sessions = await this.db.authSession.findMany({
      where: {
        userId: user.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        deviceName: true,
        userAgent: true,
        lastUsedAt: true,
        expiresAt: true,
        createdAt: true,
      },
      orderBy: { lastUsedAt: "desc" },
    });
    return {
      data: sessions
        .map(({ userAgent, deviceName, ...s }) => ({
          ...s,
          deviceName: deviceName || label(userAgent),
          current: s.id === user.sid,
        }))
        .sort((a, b) => Number(b.current) - Number(a.current)),
    };
  }
  @Delete("sessions/:id")
  @HttpCode(204)
  @ApiOperation({ summary: "Thu hồi một phiên của tôi" })
  async revoke(
    @Req() { user }: Authorized,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.sessions.revoke(user.id, id);
  }
}
@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [UsersController],
})
export class UsersModule {}
