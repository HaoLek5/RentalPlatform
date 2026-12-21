import { checkSessions } from "./sessions.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { SMTPServer } from "smtp-server";
import { simpleParser } from "mailparser";
import { PrismaClient } from "@prisma/client";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

const dbUrl = process.env.TEST_DATABASE_URL;
async function freePort() {
  const s = createServer().listen(0, "127.0.0.1");
  await once(s, "listening");
  const port = s.address().port;
  s.close();
  return port;
}
test("Phase 4A · HTTP, SMTP and PostgreSQL", { timeout: 60000 }, async (t) => {
  assert.ok(
    dbUrl,
    "TEST_DATABASE_URL must point to an isolated, migrated database",
  );
  const db = new PrismaClient({ datasourceUrl: dbUrl });
  const mail = [];
  const email = randomUUID() + "@example.test",
    password = randomUUID(),
    newPassword = randomUUID();
  const smtp = new SMTPServer({
    disabledCommands: ["AUTH", "STARTTLS"],
    authOptional: true,
    onData(stream, _session, done) {
      simpleParser(stream).then(({ text }) => {
        mail.push(text);
        done();
      }, done);
    },
  });
  const port = await freePort(),
    smtpPort = await freePort();
  const origin = "http://localhost:3000";
  const api = "http://127.0.0.1:" + port + "/api";
  t.after(async () => {
    const user = await db.user.findUnique({ where: { email } });
    if (user) {
      const userId = user.id;
      await db.$transaction([
        db.auditLog.deleteMany({ where: { actorId: userId } }),
        db.authSession.deleteMany({ where: { userId } }),
        db.verificationToken.deleteMany({ where: { userId } }),
        db.user.delete({ where: { id: userId } }),
      ]);
    }
    await db.$disconnect();
  });
  await new Promise((resolve) => smtp.listen(smtpPort, "127.0.0.1", resolve));
  t.after(() => smtp.close());
  const app = spawn(
    process.execPath,
    [fileURLToPath(new URL("../dist/main.js", import.meta.url))],
    {
      windowsHide: true,
      stdio: ["ignore", "ignore", "inherit"],
      env: {
        ...process.env,
        NODE_ENV: "test",
        DATABASE_URL: dbUrl,
        PORT: String(port),
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: String(smtpPort),
        SMTP_USER: "",
        SMTP_SECURE: "false",
        WEB_ORIGIN: origin,
      },
    },
  );
  t.after(() => app.kill());
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(api + "/health/ready")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await delay(100);
  }
  const post = (path, body, headers = {}) =>
    fetch(api + "/auth/" + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Rental-Client": "web",
        origin,
        ...headers,
      },
      body: JSON.stringify(body),
    });
  async function token(n) {
    for (let i = 0; !mail[n] && i < 100; i++) await delay(50);
    assert.ok(mail[n], "missing local email");
    return new URL(
      mail[n].split("\n").find((s) => s.startsWith(origin)),
    ).hash.slice(7);
  }
  const user = { email, password, fullName: "Nguyễn An" };
  const creds = { email, password };
  let id, link, reset, cookie;
  await t.test("Swagger, strict input and registration", async () => {
    const { paths } = await (await fetch(api + "/docs-json")).json();
    assert.ok(paths["/api/auth/register"]);
    for (const [path, entry] of Object.entries(paths)) {
      for (const [method, operation] of Object.entries(entry)) {
        if (
          [
            "get",
            "post",
            "patch",
            "put",
            "delete",
            "head",
            "options",
            "trace",
          ].includes(method)
        )
          assert.ok(
            operation.summary?.trim(),
            "Missing Swagger summary for " + method + " " + path,
          );
      }
    }
    assert.equal(
      (await post("register", { ...user, role: "ADMIN" })).status,
      400,
    );
    assert.equal(
      (await post("register", { ...user, email: email.toUpperCase() })).status,
      202,
    );
    assert.equal(
      (await post("register", { ...user, password: newPassword })).status,
      202,
    );
    const created = await db.user.findUniqueOrThrow({ where: { email } });
    assert.equal(created.role, "USER");
    assert.ok(created.passwordHash.startsWith("$argon2id$"));
    id = created.id;
    assert.equal((await post("login", creds)).status, 403);
    assert.equal(
      (await post("login", { email, password: newPassword })).status,
      401,
    );
  });
  await t.test(
    "Resend invalidates old link. Concurrent verification succeeds once",
    async () => {
      const old = await token(0);
      assert.equal((await post("resend-verification", { email })).status, 202);
      link = await token(1);
      assert.equal((await post("verify-email", { token: old })).status, 400);
      assert.equal(
        (await post("reset-password", { token: link, newPassword })).status,
        400,
      );
      const results = await Promise.all([
        post("verify-email", { token: link }),
        post("verify-email", { token: link }),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
    },
  );
  await t.test(
    "HttpOnly cookie, access JWT, origin check and logout",
    async () => {
      const r = await post("login", creds);
      assert.equal(r.status, 200);
      const { data } = await r.json();
      assert.equal(data.expiresIn, 600);
      assert.ok(
        data.accessToken && !data.refreshToken && !data.user.passwordHash,
      );
      const set = r.headers.get("set-cookie");
      assert.match(set, /HttpOnly/);
      assert.match(set, /SameSite=Lax/i);
      cookie = set.split(";")[0];
      assert.equal(
        (await post("logout", {}, { cookie, origin: "https://other.invalid" }))
          .status,
        403,
      );
      assert.equal((await post("logout", {}, { cookie })).status, 204);
      assert.equal(
        await db.authSession.count({ where: { userId: id, revokedAt: null } }),
        0,
      );
    },
  );
  await t.test(
    "Unknown email returns same response. Expired reset link is rejected",
    async () => {
      const unknown = await post("forgot-password", {
        email: "unknown@example.test",
      });
      const known = await post("forgot-password", { email });
      assert.equal(known.status, 202);
      assert.deepEqual(await known.json(), await unknown.json());
      const expired = await token(2);
      await db.verificationToken.update({
        where: {
          tokenHash: createHash("sha256").update(expired).digest("hex"),
        },
        data: { expiresAt: new Date(0) },
      });
      assert.equal(
        (await post("reset-password", { token: expired, newPassword })).status,
        400,
      );
    },
  );
  await t.test(
    "Reset revokes all sessions, links cannot be replayed",
    async () => {
      for (let i = 0; i < 2; i++)
        assert.equal((await post("login", creds)).status, 200);
      assert.equal(
        await db.authSession.count({ where: { userId: id, revokedAt: null } }),
        2,
      );
      await post("forgot-password", { email });
      reset = await token(3);
      assert.equal(
        (await post("reset-password", { token: reset, newPassword })).status,
        204,
      );
      assert.equal(
        (await post("reset-password", { token: reset, newPassword })).status,
        400,
      );
      assert.equal(
        await db.authSession.count({ where: { userId: id, revokedAt: null } }),
        0,
      );
      assert.equal((await post("login", creds)).status, 401);
      assert.equal(
        (await post("login", { email, password: newPassword })).status,
        200,
      );
    },
  );
  await checkSessions({ t, api, post, db, id, email, password: newPassword });
  await t.test("Rate limit by normalized address", async () => {
    const address = randomUUID() + "@example.test";
    for (let i = 0; i < 5; i++)
      await post("forgot-password", { email: address });
    assert.equal(
      (await post("forgot-password", { email: address.toUpperCase() })).status,
      429,
    );
  });
});
