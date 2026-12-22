import { randomUUID, randomBytes } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { PrismaClient } from "@prisma/client";
import { argon2id } from "hash-wasm";

const root = fileURLToPath(new URL("../../../", import.meta.url));
// The first-admin constraint must be tested against an empty database.
export async function adminFixture(
  t,
  port,
  { mediaDir, ruleCodes = "", smtpPort } = {},
) {
  const url = new URL(process.env.TEST_DATABASE_URL);
  const host = new PrismaClient({ datasourceUrl: url.href });
  const name = "admin_test_" + randomUUID().replaceAll("-", "");
  url.pathname = "/" + name;
  const db = new PrismaClient({ datasourceUrl: url.href });
  try {
    await host.$executeRawUnsafe('CREATE DATABASE "' + name + '"');
  } catch (err) {
    await host.$disconnect();
    throw err;
  }
  let app;
  t.after(async () => {
    app?.kill();
    await db.$disconnect();
    try {
      await host.$executeRawUnsafe('DROP DATABASE "' + name + '" WITH (FORCE)');
    } finally {
      await host.$disconnect();
    }
  });
  const origin = "http://localhost:3000";
  const env = {
    ...process.env,
    NODE_ENV: "test",
    PRIVATE_MEDIA_DIR: mediaDir,
    OVERRIDABLE_RULE_CODES: ruleCodes,
    DATABASE_URL: url.href,
    PORT: String(port),
    WEB_ORIGIN: origin,
    ...(smtpPort
      ? {
          SMTP_HOST: "127.0.0.1",
          SMTP_PORT: String(smtpPort),
          SMTP_USER: "",
          SMTP_SECURE: "false",
        }
      : {}),
  };
  const run = (...args) =>
    execFileSync(process.execPath, args, {
      cwd: root,
      env,
      windowsHide: true,
      stdio: "pipe",
      encoding: "utf8",
    });
  run(
    "node_modules/prisma/build/index.js",
    "migrate",
    "deploy",
    "--schema",
    "packages/database/prisma/schema.prisma",
  );
  const password = randomUUID();
  const passwordHash = await argon2id({
    password,
    salt: randomBytes(16),
    memorySize: 19456,
    iterations: 2,
    parallelism: 1,
    hashLength: 32,
    outputType: "encoded",
  });
  const add = (fullName, alias, verified = true, status = "ACTIVE") =>
    db.user.create({
      data: {
        fullName,
        email: alias + "@example.test",
        passwordHash,
        emailVerifiedAt: verified ? new Date() : null,
        status,
      },
      select: { id: true, email: true },
    });
  const owner = await add("Nguyễn Minh", "minh"),
    user = await add("Trần Thu Hà", "ha"),
    pending = await add("Chưa xác minh", "pending", false),
    closed = await add("Ngừng sử dụng", "closed", true, "DEACTIVATED");
  const bootstrap = (email) => run("apps/api/scripts/bootstrap.mjs", email);
  const api = "http://127.0.0.1:" + port + "/api";
  app = spawn(process.execPath, ["apps/api/dist/main.js"], {
    cwd: root,
    windowsHide: true,
    env,
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(api + "/health/ready")
        .then((r) => r.ok)
        .catch(() => false)
    )
      return {
        db,
        api,
        origin,
        executeSqlFile: (file) =>
          run(
            "node_modules/prisma/build/index.js",
            "db",
            "execute",
            "--schema",
            "packages/database/prisma/schema.prisma",
            "--file",
            file,
          ),
        bootstrap,
        password,
        owner,
        user,
        pending,
        closed,
      };
    await delay(100);
  }
  throw Error("Test server unavailable");
}
