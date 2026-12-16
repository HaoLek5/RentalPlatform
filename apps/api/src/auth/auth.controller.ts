import { SessionService, type Principal } from "./session.service";
import { AccessGuard } from "./access.guard";
import {
  Body,
  Controller,
  Post,
  HttpCode,
  UseGuards,
  Headers,
  Res,
  Req,
  Header,
  applyDecorators,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiBody,
  ApiTags,
  ApiResponse,
  ApiOperation,
} from "@nestjs/swagger";
import { z } from "zod";
import { parse } from "cookie";
import type { Response } from "express";
import { authInput } from "@rent/shared";
import { AuthGuardrails } from "./rate.guard";
import { AuthService } from "./auth.service";
import { cookieOptions } from "./config";
import { parseInput } from "../parse-input";

function endpoint(
  path: string,
  code: number,
  summary: string,
  input: z.ZodType,
) {
  const { $schema, ...schema } = z.toJSONSchema(input, {
    target: "draft-7",
    io: "input",
  });
  return applyDecorators(
    Post(path),
    HttpCode(code),
    Header("Cache-Control", "no-store"),
    ApiOperation({ summary }),
    ApiBody({ schema: schema as object }),
    ApiResponse({ status: code, description: summary }),
  );
}

@Controller("auth")
@ApiTags("Tài khoản")
@UseGuards(AuthGuardrails)
export class AuthController {
  constructor(
    private auth: AuthService,
    private sessions: SessionService,
  ) {}
  @endpoint("register", 202, "Đăng ký tài khoản", authInput.register)
  register(@Body() body: unknown) {
    return this.auth.register(parseInput(authInput.register, body));
  }
  @endpoint("resend-verification", 202, "Gửi lại thư xác minh", authInput.email)
  resend(@Body() body: unknown) {
    return this.auth.requestLink(
      parseInput(authInput.email, body).email,
      "EMAIL_VERIFICATION",
    );
  }
  @endpoint("verify-email", 200, "Xác minh email", authInput.verify)
  verify(@Body() body: unknown) {
    return this.auth.redeem(parseInput(authInput.verify, body).token);
  }
  @endpoint("forgot-password", 202, "Yêu cầu đặt lại mật khẩu", authInput.email)
  forgot(@Body() body: unknown) {
    return this.auth.requestLink(
      parseInput(authInput.email, body).email,
      "PASSWORD_RESET",
    );
  }
  @endpoint(
    "reset-password",
    204,
    "Đặt mật khẩu mới và đăng xuất mọi thiết bị",
    authInput.reset,
  )
  async reset(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { token, newPassword } = parseInput(authInput.reset, body);
    await this.auth.redeem(token, newPassword);
    res.clearCookie("rental_refresh", cookieOptions);
  }
  @endpoint("login", 200, "Đăng nhập bằng email đã xác minh", authInput.login)
  @ApiResponse({ status: 401, description: "Thông tin đăng nhập không đúng" })
  @ApiResponse({
    status: 403,
    description: "Email chưa xác minh hoặc nguồn yêu cầu không hợp lệ",
  })
  async login(
    @Body() body: unknown,
    @Headers("user-agent") agent: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { email, password } = parseInput(authInput.login, body);
    const { refresh, data, expiresAt } = await this.auth.login(
      email,
      password,
      agent,
    );
    res.cookie("rental_refresh", refresh, {
      ...cookieOptions,
      expires: expiresAt,
    });
    return { data };
  }
  @endpoint("logout", 204, "Đăng xuất thiết bị này", z.strictObject({}))
  async logout(
    @Headers("cookie") cookies: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    parseInput(z.strictObject({}), body);
    await this.sessions.logout(parse(cookies ?? "").rental_refresh);
    res.clearCookie("rental_refresh", cookieOptions);
  }

  @endpoint(
    "refresh",
    200,
    "Làm mới phiên và xoay refresh token",
    z.strictObject({}),
  )
  async refresh(
    @Headers("cookie") cookies: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    parseInput(z.strictObject({}), body);
    const { refresh, data, expiresAt } = await this.sessions.refresh(
      parse(cookies ?? "").rental_refresh,
    );
    res.cookie("rental_refresh", refresh, {
      ...cookieOptions,
      expires: expiresAt,
    });
    return { data };
  }
  @ApiBearerAuth()
  @UseGuards(AccessGuard)
  @endpoint("logout-all", 204, "Đăng xuất mọi thiết bị", z.strictObject({}))
  async logoutAll(
    @Req() req: { user: Principal },
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    parseInput(z.strictObject({}), body);
    await this.sessions.revoke(req.user.id);
    res.clearCookie("rental_refresh", cookieOptions);
  }
}
