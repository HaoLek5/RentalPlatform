import "reflect-metadata";
import "dotenv/config";
import {
  ArgumentsHost,
  Catch,
  Controller,
  ExceptionFilter,
  Get,
  HttpException,
  Injectable,
  Module,
  OnModuleDestroy,
  ValidationPipe,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import {
  SwaggerModule,
  DocumentBuilder,
  ApiOperation,
  ApiOkResponse,
} from "@nestjs/swagger";
import { PrismaClient } from "@rent/database";
import type { HealthResponse, ApiError } from "@rent/shared";
import type { Response, Request } from "express";

@Injectable()
class Database extends PrismaClient implements OnModuleDestroy {
  async onModuleDestroy() {
    await this.$disconnect();
  }
}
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
      error: { code, message, path: http.getRequest<Request>().path },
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
@Module({ controllers: [HealthController], providers: [Database] })
class AppModule {}
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix("api");
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? "http://localhost:3000" });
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
    .setVersion("0.1")
    .addBearerAuth()
    .build();
  SwaggerModule.setup("api/docs", app, SwaggerModule.createDocument(app, spec));
  await app.listen(Number(process.env.PORT ?? 3001), "127.0.0.1");
}
void bootstrap();
