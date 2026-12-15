import { randomBytes } from "node:crypto";
import { HttpException } from "@nestjs/common";

export function fail(code: number, reason: string, message: string): never {
  throw new HttpException({ reason, message }, code);
}
export const production = process.env.NODE_ENV === "production";
export const webOrigin = new URL(
  process.env.WEB_ORIGIN ?? "http://localhost:3000",
).origin;
function secret(name: string) {
  const value = process.env[name];
  if (!value && !production) return randomBytes(48).toString("hex");
  if (!value || Buffer.byteLength(value) < 32)
    throw Error(name + " must be configured with at least 32 random bytes");
  return value;
}
export const accessKey = secret("JWT_ACCESS_SECRET");
export const refreshKey = secret("JWT_REFRESH_SECRET");
if (accessKey === refreshKey) throw Error("JWT keys must differ");
if (
  production &&
  (!webOrigin.startsWith("https://") ||
    !process.env.SMTP_HOST ||
    !process.env.MAIL_FROM)
)
  throw Error("Set HTTPS WEB_ORIGIN, SMTP_HOST and MAIL_FROM");
export const cookieOptions = {
  httpOnly: true,
  secure: production || webOrigin.startsWith("https://"),
  sameSite: "lax" as const,
  path: "/api/auth",
};
export const lifetime = 30 * 86400;
export const accessSeconds = 600;
