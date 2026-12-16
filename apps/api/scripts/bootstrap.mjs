import { PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
const args = process.argv.slice(2);
const review = args[0] === "--review";
const email = args[review ? 1 : 0]?.trim().toLowerCase();
if (!email || args.length !== (review ? 2 : 1)) {
  console.error("node apps/api/scripts/bootstrap.mjs [--review] email");
  process.exit(1);
}
if (review) {
  const pw = readFileSync(
    new URL("../../../.local/review/password", import.meta.url),
    "utf8",
  ).trim();
  process.env.DATABASE_URL =
    "postgresql://review:" +
    encodeURIComponent(pw) +
    "@127.0.0.1:55875/postgres";
} else
  config({
    path: fileURLToPath(new URL("../.env", import.meta.url)),
    quiet: true,
  });
const db = new PrismaClient();
try {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(404,0)`;
    if (await tx.user.count({ where: { role: "ADMIN" } }))
      throw Error("ADMIN_ALREADY_EXISTS");
    const row = await tx.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (!row) throw Error("USER_NOT_ELIGIBLE");
    const changed = await tx.user.updateMany({
      where: {
        id: row.id,
        role: "USER",
        status: "ACTIVE",
        deletedAt: null,
        emailVerifiedAt: { not: null },
      },
      data: { role: "ADMIN", preferredMode: null },
    });
    if (!changed.count) throw Error("USER_NOT_ELIGIBLE");
    await tx.authSession.updateMany({
      where: { userId: row.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.verificationToken.updateMany({
      where: { userId: row.id, usedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        action: "ADMIN_BOOTSTRAP",
        entityType: "User",
        entityId: row.id,
        reason: "Khởi tạo từ CLI",
        beforeData: { role: "USER" },
        afterData: { role: "ADMIN" },
      },
    });
  });
  console.log("ADMIN_CREATED · Đăng nhập lại để quản trị.");
} catch (err) {
  console.error(
    ["ADMIN_ALREADY_EXISTS", "USER_NOT_ELIGIBLE"].includes(err.message)
      ? err.message
      : "Không thể cấp quyền. Kiểm tra database và migration.",
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
