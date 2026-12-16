import { Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@rent/database";
import { Database } from "../database";
import { accessKey, refreshKey, accessSeconds, lifetime, fail } from "./config";
import { z } from "zod";

export const jwtOptions = { issuer: "rental-api", audience: "rental-web" };
export const claims = z.object({
  sid: z.uuid(),
  sub: z.uuid(),
  kind: z.enum(["access", "refresh"]),
  exp: z.number().int(),
});
export type Principal = { sid: string; id: string; role: "USER" | "ADMIN" };
export const unauthorized = () =>
  fail(401, "SESSION_INVALID", "Phiên đăng nhập đã kết thúc.");
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
type Identity = {
  id: string;
  email: string;
  fullName: string;
  role: "USER" | "ADMIN";
};

@Injectable()
export class SessionService {
  constructor(
    private db: Database,
    private jwt: JwtService,
  ) {}
  private sign(user: Identity, sid: string, exp: number) {
    const base = { sid, sub: user.id };
    const refresh = this.jwt.sign(
      { ...base, kind: "refresh", jti: randomUUID(), exp },
      { ...jwtOptions, secret: refreshKey, algorithm: "HS256" },
    );
    const expiresIn = Math.min(
      accessSeconds,
      exp - Math.floor(Date.now() / 1000),
    );
    if (expiresIn <= 0) return unauthorized();
    const accessToken = this.jwt.sign(
      { ...base, kind: "access", jti: randomUUID() },
      { ...jwtOptions, secret: accessKey, algorithm: "HS256", expiresIn },
    );
    return {
      refresh,
      expiresAt: new Date(exp * 1000),
      data: {
        accessToken,
        expiresIn,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
        },
      },
    };
  }
  async create(tx: Prisma.TransactionClient, user: Identity, agent?: string) {
    const id = randomUUID();
    const tokens = this.sign(
      user,
      id,
      Math.floor(Date.now() / 1000) + lifetime,
    );
    const now = new Date();
    await tx.authSession.create({
      data: {
        id,
        userId: user.id,
        expiresAt: tokens.expiresAt,
        userAgent: agent?.slice(0, 400),
        lastUsedAt: now,
        refreshTokenHash: digest(tokens.refresh),
      },
    });
    await tx.user.update({
      where: { id: user.id },
      data: { lastLoginAt: now },
    });
    return tokens;
  }

  async refresh(token?: string) {
    if (!token) return unauthorized();
    let payload: z.infer<typeof claims>;
    try {
      payload = claims
        .extend({ jti: z.uuid() })
        .parse(
          this.jwt.verify(token, {
            ...jwtOptions,
            secret: refreshKey,
            algorithms: ["HS256"],
          }),
        );
    } catch {
      return unauthorized();
    }
    if (payload.kind !== "refresh") return unauthorized();
    const { sid, sub, exp } = payload;
    const tokens = await this.db.$transaction(async (tx) => {
      const row = await tx.authSession.findFirst({
        where: {
          id: sid,
          userId: sub,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          user: {
            status: "ACTIVE",
            deletedAt: null,
            emailVerifiedAt: { not: null },
          },
        },
        select: {
          expiresAt: true,
          user: {
            select: { id: true, email: true, fullName: true, role: true },
          },
        },
      });
      if (!row) return null;
      const next = this.sign(
        row.user,
        sid,
        Math.min(exp, Math.floor(row.expiresAt.getTime() / 1000)),
      );
      const rotated = await tx.authSession.updateMany({
        where: {
          id: sid,
          userId: sub,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          refreshTokenHash: digest(token),
        },
        data: {
          lastUsedAt: new Date(),
          refreshTokenHash: digest(next.refresh),
        },
      });
      if (rotated.count === 1) return next;
      // Commit the revocation before returning 401. A throw here would roll it back.
      const revoked = await tx.authSession.updateMany({
        where: { id: sid, userId: sub, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (revoked.count)
        await tx.auditLog.create({
          data: {
            action: "REFRESH_REUSE",
            entityType: "AuthSession",
            entityId: sid,
            actorId: sub,
          },
        });
      return null;
    });
    return tokens ?? unauthorized();
  }
  async logout(token?: string) {
    if (!token) return;
    await this.db.authSession.updateMany({
      where: { refreshTokenHash: digest(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  async revoke(userId: string, sid?: string) {
    await this.db.$transaction(async (tx) => {
      const changed = await tx.authSession.updateMany({
        where: {
          userId,
          id: sid,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { revokedAt: new Date() },
      });
      if (sid && !changed.count)
        fail(404, "SESSION_NOT_FOUND", "Không tìm thấy phiên.");
      await tx.auditLog.create({
        data: {
          actorId: userId,
          entityId: sid ?? userId,
          entityType: sid ? "AuthSession" : "User",
          action: sid ? "SESSION_REVOKED" : "LOGOUT_ALL",
        },
      });
    });
  }
}
