import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import type { Request } from "express";
import { fail, webOrigin } from "./config";

// Single-process MVP. Do not rely on client-supplied forwarded IP headers.
@Injectable()
export class AuthGuardrails implements CanActivate {
  private buckets = new Map<string, { count: number; expires: number }>();
  private nextSweep = 0;
  private check(key: string, limit: number) {
    const now = Date.now();
    if (now >= this.nextSweep) {
      for (const [k, v] of this.buckets)
        if (v.expires <= now) this.buckets.delete(k);
      this.nextSweep = now + 60000;
    }
    const prev = this.buckets.get(key);
    const row =
      prev && prev.expires > now ? prev : { count: 0, expires: now + 600000 };
    if ((!prev && this.buckets.size >= 50000) || ++row.count > limit)
      fail(
        429,
        "RATE_LIMITED",
        "Quá nhiều yêu cầu. Vui lòng thử lại sau 10 phút.",
      );
    this.buckets.set(key, row);
  }
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request>();
    if (
      req.headers.origin &&
      req.headers.origin !== webOrigin &&
      req.headers.origin !== process.env.API_ORIGIN
    )
      fail(403, "INVALID_ORIGIN", "Nguồn yêu cầu không hợp lệ.");
    if (req.headers.cookie?.includes("rental_refresh=")) {
      if (!req.headers.origin || req.headers["x-rental-client"] !== "web")
        fail(403, "CSRF", "Vui lòng tải lại trang.");
    }
    if (req.method === "POST" && !req.is("application/json"))
      fail(400, "JSON_REQUIRED", "Cần gửi dữ liệu JSON.");
    const operation = context.getHandler().name;
    this.check("ip:" + operation + ":" + req.ip, 60);
    const email = req.body?.email;
    if (typeof email === "string" && email.length <= 254)
      this.check(
        "email:" + operation + ":" + email.toLowerCase().trim(),
        operation === "login" ? 12 : 5,
      );
    return true;
  }
}
