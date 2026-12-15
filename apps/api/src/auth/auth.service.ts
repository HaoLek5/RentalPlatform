import { Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Prisma } from "@rent/database";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { argon2id, argon2Verify } from "hash-wasm";
import { Database } from "../database";
import { Mailer } from "./mailer";
import { accessKey, accessSeconds, refreshKey, lifetime, fail } from "./config";

type Purpose = "PASSWORD_RESET" | "EMAIL_VERIFICATION";
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const hash = (password: string) =>
  argon2id({
    password,
    salt: randomBytes(16),
    memorySize: 19456,
    iterations: 2,
    parallelism: 1,
    hashLength: 32,
    outputType: "encoded",
  });
const dummy = hash(randomBytes(32).toString("hex"));
const invalid = () =>
  fail(400, "INVALID_LINK", "Liên kết đã hết hạn, đã dùng hoặc không hợp lệ.");
const accepted = {
  data: {
    message: "Nếu địa chỉ đủ điều kiện, bạn sẽ nhận được email hướng dẫn.",
  },
};
const jwtOptions = { issuer: "rental-api", audience: "rental-web" };
async function lock(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id}::uuid FOR UPDATE`;
}

@Injectable()
export class AuthService {
  constructor(
    private db: Database,
    private mail: Mailer,
    private jwt: JwtService,
  ) {}
  private async issue(
    tx: Prisma.TransactionClient,
    userId: string,
    type: Purpose,
  ) {
    const token = randomBytes(32).toString("base64url");
    const now = new Date();
    await tx.verificationToken.updateMany({
      where: { userId, type, usedAt: null, revokedAt: null },
      data: { revokedAt: now },
    });
    await tx.verificationToken.create({
      data: {
        userId,
        type,
        tokenHash: digest(token),
        expiresAt: new Date(
          now.getTime() + (type === "PASSWORD_RESET" ? 900 : 86400) * 1000,
        ),
      },
    });
    return token;
  }

  async register(input: { email: string; password: string; fullName: string }) {
    const { email, fullName } = input;
    const passwordHash = await hash(input.password);
    const token = await this.db.$transaction(async (tx) => {
      const id = randomUUID();
      const created = await tx.user.createMany({
        data: [{ id, email, fullName, passwordHash }],
        skipDuplicates: true,
      });
      if (!created.count) return null;
      return this.issue(tx, id, "EMAIL_VERIFICATION");
    });
    if (token) this.mail.send(email, token, false);
    return accepted;
  }

  async requestLink(email: string, type: Purpose) {
    const reset = type === "PASSWORD_RESET";
    const token = await this.db.$transaction(async (tx) => {
      const found = await tx.user.findUnique({
        where: { email },
        select: { id: true },
      });
      if (!found) return null;
      await lock(tx, found.id);
      const user = await tx.user.findUniqueOrThrow({ where: { id: found.id } });
      if (
        user.deletedAt ||
        user.status !== "ACTIVE" ||
        Boolean(user.emailVerifiedAt) !== reset
      )
        return null;
      return this.issue(tx, user.id, type);
    });
    if (token) this.mail.send(email, token, reset);
    return accepted;
  }

  async redeem(token: string, newPassword?: string) {
    const type: Purpose = newPassword ? "PASSWORD_RESET" : "EMAIL_VERIFICATION";
    const tokenHash = digest(token);
    const link = await this.db.verificationToken.findUnique({
      where: { tokenHash },
      select: { userId: true, type: true },
    });
    if (!link || link.type !== type) return invalid();
    const userId = link.userId;
    const passwordHash = newPassword ? await hash(newPassword) : undefined;
    await this.db.$transaction(async (tx) => {
      await lock(tx, userId);
      const now = new Date();
      const result = await tx.verificationToken.updateMany({
        where: {
          tokenHash,
          userId,
          type,
          usedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
          user: { status: "ACTIVE", deletedAt: null },
        },
        data: { usedAt: now },
      });
      if (result.count !== 1) return invalid();
      await tx.user.update({
        where: { id: userId },
        data: passwordHash ? { passwordHash } : { emailVerifiedAt: now },
      });
      await tx.verificationToken.updateMany({
        where: { userId, type, usedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });
      if (passwordHash)
        await tx.authSession.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: now },
        });
      await tx.auditLog.create({
        data: {
          actorId: userId,
          entityId: userId,
          entityType: "User",
          action: type,
        },
      });
    });
    return { data: { verified: true } };
  }

  async login(email: string, password: string, agent?: string) {
    const account = await this.db.user.findUnique({ where: { email } });
    const valid = await argon2Verify({
      password,
      hash: account?.passwordHash ?? (await dummy),
    });
    const denied = () =>
      fail(401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.");
    if (!valid || !account) return denied();
    return this.db.$transaction(async (tx) => {
      await lock(tx, account.id);
      const user = await tx.user.findUniqueOrThrow({
        where: { id: account.id },
      });
      if (
        user.passwordHash !== account.passwordHash ||
        user.deletedAt ||
        user.status !== "ACTIVE"
      )
        return denied();
      if (!user.emailVerifiedAt)
        fail(
          403,
          "EMAIL_NOT_VERIFIED",
          "Vui lòng xác minh email trước khi đăng nhập.",
        );
      const { id, fullName, role } = user;
      const sid = randomUUID(),
        sub = id;
      const refresh = this.jwt.sign(
        { sub, sid, kind: "refresh", jti: randomUUID() },
        { ...jwtOptions, secret: refreshKey, expiresIn: lifetime },
      );
      const accessToken = this.jwt.sign(
        { sub, sid, kind: "access" },
        { ...jwtOptions, secret: accessKey, expiresIn: accessSeconds },
      );
      const now = new Date();
      await tx.authSession.create({
        data: {
          id: sid,
          userId: id,
          refreshTokenHash: digest(refresh),
          expiresAt: new Date(now.getTime() + lifetime * 1000),
          userAgent: agent?.slice(0, 400),
          lastUsedAt: now,
        },
      });
      await tx.user.update({ where: { id }, data: { lastLoginAt: now } });
      return {
        refresh,
        data: {
          accessToken,
          expiresIn: accessSeconds,
          user: { id, email, fullName, role },
        },
      };
    });
  }
  async logout(token?: string) {
    if (!token) return;
    await this.db.authSession.updateMany({
      where: { refreshTokenHash: digest(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
