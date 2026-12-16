import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
export async function checkSessions({ t, api, post, db, id, email, password }) {
  async function login() {
    const response = await post("login", { email, password });
    assert.equal(response.status, 200);
    return tokens(response);
  }
  async function tokens(r) {
    const { data } = await r.json();
    return {
      cookie: r.headers.get("set-cookie").split(";")[0],
      authorization: "Bearer " + data.accessToken,
    };
  }
  const request = (session, path = "", method = "GET", data) =>
    fetch(api + "/users/me" + path, {
      method,
      headers: {
        authorization: session.authorization,
        "content-type": "application/json",
      },
      body: JSON.stringify(data),
    });
  const refresh = (session) => post("refresh", {}, { cookie: session.cookie });
  const first = await login();
  const second = await login();
  let current;
  await t.test(
    "Profile rejects unknown fields, mode cannot elevate privileges",
    async () => {
      assert.equal(
        (await request(first, "", "PATCH", { role: "ADMIN" })).status,
        400,
      );
      assert.equal((await request(first, "", "PATCH", {})).status, 400);
      const edited = await request(first, "", "PATCH", {
        phone: "0912345678",
        fullName: "An Nguyễn",
      });
      assert.equal(edited.status, 200);
      await db.user.update({
        where: { id },
        data: { phoneVerifiedAt: new Date() },
      });
      const patch = async (phone) =>
        (await (await request(first, "", "PATCH", { phone })).json()).data;
      assert.ok((await patch("0912345678")).phoneVerifiedAt);
      assert.equal((await patch("0987654321")).phoneVerifiedAt, null);
      const mode = await request(first, "/mode", "PATCH", { mode: "LANDLORD" });
      const { data } = await mode.json();
      assert.equal(data.role, "USER");
      assert.equal(data.preferredMode, "LANDLORD");
      assert.equal(data.passwordHash, undefined);
      assert.equal(
        (await request(first, "/mode", "PATCH", { mode: "ADMIN" })).status,
        400,
      );
    },
  );
  await t.test(
    "A valid session can only revoke its own user's devices",
    async () => {
      const { data } = await (await request(first, "/sessions")).json();
      current = data.find((s) => s.current).id;
      assert.equal(data.filter((s) => s.current).length, 1);
      assert.ok(data.every((s) => !s.refreshTokenHash && !s.userAgent));
      const other = await db.user.create({
        data: {
          email: randomUUID() + "@example.test",
          passwordHash: "unused",
          fullName: "Other",
        },
      });
      try {
        const foreign = await db.authSession.create({
          data: {
            userId: other.id,
            refreshTokenHash: randomUUID(),
            expiresAt: new Date(Date.now() + 60000),
          },
        });
        assert.equal(
          (await request(first, "/sessions/" + foreign.id, "DELETE")).status,
          404,
        );
        assert.equal(
          (
            await db.authSession.findUniqueOrThrow({
              where: { id: foreign.id },
            })
          ).revokedAt,
          null,
        );
      } finally {
        await db.authSession.deleteMany({ where: { userId: other.id } });
        await db.user.delete({ where: { id: other.id } });
      }
    },
  );
  await t.test(
    "Rotation preserves absolute expiry. Reuse revokes only the affected session",
    async () => {
      const before = await db.authSession.findUniqueOrThrow({
        where: { id: current },
      });
      const result = await refresh(first);
      assert.equal(result.status, 200);
      const next = await tokens(result);
      assert.ok(next.cookie !== first.cookie);
      assert.equal((await request(next)).status, 200);
      const after = await db.authSession.findUniqueOrThrow({
        where: { id: current },
      });
      assert.equal(after.expiresAt.getTime(), before.expiresAt.getTime());
      assert.equal((await refresh(first)).status, 401);
      assert.equal((await request(next)).status, 401);
      assert.equal((await refresh(next)).status, 401);
      assert.equal((await request(second)).status, 200);
    },
  );
  await t.test(
    "Revocation and suspension invalidate access immediately",
    async () => {
      const extra = await login();
      const { data } = await (await request(extra, "/sessions")).json();
      const target = data.find((s) => s.current);
      assert.equal(
        (await request(second, "/sessions/" + target.id, "DELETE")).status,
        204,
      );
      assert.equal((await request(extra)).status, 401);
      assert.equal((await refresh(extra)).status, 401);
      await db.user.update({ where: { id }, data: { status: "SUSPENDED" } });
      assert.equal((await request(second)).status, 401);
      assert.equal((await refresh(second)).status, 401);
      await db.user.update({ where: { id }, data: { status: "ACTIVE" } });
    },
  );
  await t.test(
    "Concurrent refresh is single-use. Logout-all invalidates every remaining session",
    async () => {
      const raced = await login();
      const responses = await Promise.all([refresh(raced), refresh(raced)]);
      assert.deepEqual(responses.map((r) => r.status).sort(), [200, 401]);
      const next = await tokens(responses.find((r) => r.ok));
      assert.equal((await request(next)).status, 401);
      assert.equal((await post("logout-all", {}, second)).status, 204);
      assert.equal((await request(second)).status, 401);
      assert.equal((await refresh(second)).status, 401);
      assert.equal(
        await db.authSession.count({ where: { userId: id, revokedAt: null } }),
        0,
      );
    },
  );
}
