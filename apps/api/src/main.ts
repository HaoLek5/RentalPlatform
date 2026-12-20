import "reflect-metadata";
import "dotenv/config";
import { NotificationsController } from "./notifications/notifications.controller";
import { AdminModule } from "./admin/admin.module";
import { ResidentsModule } from "./residents/residents.module";
import { ContractsModule } from "./contracts/contracts.module";
import { ServicesModule } from "./services/services.module";
import { MetersModule } from "./meters/meters.module";
import { BillingModule } from "./billing/billing.module";
import { MaintenanceModule } from "./maintenance/maintenance.module";
import { ListingsModule } from "./listings/listings.module";
import { AppointmentsModule } from "./appointments/appointments.module";
import { ReviewsModule } from "./reviews/reviews.module";
import { PropertiesModule } from "./properties/properties.module";
import { UsersModule } from "./users/users.module";
import {
  ArgumentsHost,
  Catch,
  Controller,
  ExceptionFilter,
  Get,
  HttpException,
  Module,
  ValidationPipe,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import {
  SwaggerModule,
  DocumentBuilder,
  ApiOperation,
  ApiOkResponse,
} from "@nestjs/swagger";
import { Database, DatabaseModule } from "./database";
import { AuthModule } from "./auth/auth.module";
import { webOrigin } from "./auth/config";
import type { HealthResponse, ApiError } from "@rent/shared";
import type { Response, Request } from "express";

@Catch()
class ApiExceptions implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const code =
      exception instanceof HttpException ? exception.getStatus() : 500;
    const raw =
      exception instanceof HttpException ? exception.getResponse() : null;
    const message =
      code >= 500
        ? "Dịch vụ chưa sẵn sàng"
        : typeof raw === "string"
          ? raw
          : ((raw as { message?: string | string[] })?.message ??
            "Yêu cầu không hợp lệ");
    const body: ApiError = {
      error: {
        code,
        message,
        path: http.getRequest<Request>().path,
        reason: code < 500 ? (raw as { reason?: string })?.reason : undefined,
      },
    };
    http.getResponse<Response>().status(code).json(body);
  }
}
@Controller("health")
class HealthController {
  constructor(private readonly db: Database) {}
  @Get()
  @ApiOperation({ summary: "Kiểm tra API" })
  @ApiOkResponse({
    schema: { example: { data: { status: "ok", service: "rental-api" } } },
  })
  live(): HealthResponse {
    return { data: { status: "ok", service: "rental-api" } };
  }
  @Get("ready")
  @ApiOperation({ summary: "Kiểm tra kết nối và bảng User" })
  async ready() {
    await this.db.user.findFirst({ select: { id: true } });
    return { data: { status: "ready" } };
  }
}
@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    UsersModule,
    AdminModule,
    PropertiesModule,
    ResidentsModule,
    ContractsModule,
    ServicesModule,
    MetersModule,
    BillingModule,
    MaintenanceModule,
    ListingsModule,
    AppointmentsModule,
    ReviewsModule,
  ],
  controllers: [HealthController, NotificationsController],
})
class AppModule {}
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix("api");
  app.enableCors({ origin: webOrigin, credentials: true });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new ApiExceptions());
  app.enableShutdownHooks();
  const spec = new DocumentBuilder()
    .setTitle("Rental API")
    .setVersion("0.6")
    .addBearerAuth()
    .build();
  SwaggerModule.setup("api/docs", app, SwaggerModule.createDocument(app, spec));
  await app.listen(Number(process.env.PORT ?? 3001), "127.0.0.1");
}
void bootstrap();
