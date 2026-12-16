import { SessionService } from "./session.service";
import { AccessGuard, JwtStrategy } from "./access.guard";
import { PassportModule } from "@nestjs/passport";
import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { DatabaseModule } from "../database";
import { Mailer } from "./mailer";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { AuthGuardrails } from "./rate.guard";

@Module({
  imports: [DatabaseModule, JwtModule.register({}), PassportModule],
  controllers: [AuthController],
  providers: [
    Mailer,
    AuthService,
    AuthGuardrails,
    SessionService,
    AccessGuard,
    JwtStrategy,
  ],
  exports: [AccessGuard, SessionService, Mailer, AuthGuardrails],
})
export class AuthModule {}
