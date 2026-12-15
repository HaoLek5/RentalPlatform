import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { DatabaseModule } from "../database";
import { Mailer } from "./mailer";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { AuthGuardrails } from "./rate.guard";

@Module({
  imports: [DatabaseModule, JwtModule.register({})],
  controllers: [AuthController],
  providers: [Mailer, AuthService, AuthGuardrails],
})
export class AuthModule {}
