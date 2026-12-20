import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { adminFixture } from "./admin-fixture.mjs";

test(
  "Phase 4C · admin, catalog and account status",
  { timeout: 60000 },
  async (t) => {
    assert.ok(
      process.env.TEST_DATABASE_URL,
      "Use an isolated PostgreSQL instance with CREATEDB",
    );
    const server = createServer().listen(0, "127.0.0.1");
    await once(server, "listening");
    const port = server.address().port;
    server.close();
    const {
      db,
      api,
      origin,
      bootstrap,
      password,
      owner,
      user,
      pending,
      closed,
    } = await adminFixture(t, port);
    const catalog = "/admin/master-options",
      users = "/admin/users",
      logs = "/admin/audit-logs",
      publicPath = "/master-options?group=SPACE";
    const call = (path, token, method = "GET", data) =>
      fetch(api + path, {
        method,
        headers: {
          origin,
          "Content-Type": "application/json",
          "X-Rental-Client": "web",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        body: JSON.stringify(data),
      });
    const read = async (response, status = 200) => {
      const r = await response,
        body = await r.json();
      assert.equal(r.status, status, body.error?.message);
      return body.data;
    };
    const login = async ({ email }) =>
      (await read(call("/auth/login", null, "POST", { email, password })))
        .accessToken;
    const token = await login(user),
      previous = await login(owner);
    await t.test(
      "Only one verified admin, old credentials revoked",
      async () => {
        assert.throws(() => bootstrap(pending.email), /USER_NOT_ELIGIBLE/);
        assert.throws(() => bootstrap(closed.email), /USER_NOT_ELIGIBLE/);
        assert.match(bootstrap(owner.email), /ADMIN_CREATED/);
        assert.throws(() => bootstrap(user.email), /ADMIN_ALREADY_EXISTS/);
        await read(call("/users/me", previous), 401);
      },
    );
    const admin = await login(owner);
    const request = (path, method, data) => call(path, admin, method, data);
    await t.test("Admin routes reject anonymous and USER access", async () => {
      for (const path of [users, catalog, logs, "/admin/dashboard"]) {
        await read(call(path), 401);
        await read(call(path, token), 403);
      }
      await read(call(catalog, token, "POST", {}), 403);
      await read(call("/master-options?state=HIDDEN"), 400);
    });
    await t.test(
      "14E · aggregate dashboard follows admin scope and excludes private fields",
      async () => {
        const response = await request("/admin/dashboard");
        assert.match(response.headers.get("cache-control"), /no-store/);
        const summary = await read(response);
        assert.deepEqual(summary.users, {
          total: 4,
          active: 3,
          suspended: 0,
          deactivated: 1,
        });
        assert.deepEqual(summary.listings, { published: 0, blocked: 0 });
        assert.deepEqual(summary.reports, {
          pending: 0,
          investigating: 0,
          resolved: 0,
          dismissed: 0,
        });
        assert.equal(summary.logs.total, 1);
        assert.equal(summary.logs.recent[0].action, "ADMIN_BOOTSTRAP");
        assert.deepEqual(Object.keys(summary.logs.recent[0]).sort(), [
          "action",
          "createdAt",
          "id",
        ]);
        assert.ok(!JSON.stringify(summary).includes(owner.email));
      },
    );
    const entry = { group: "SPACE", name: "Ban công", code: "balcony" };
    const create = (data) => read(request(catalog, "POST", data), 201);
    const patch = (o, data) =>
      request(catalog + "/" + o.id, "PATCH", {
        updatedAt: o.updatedAt,
        ...data,
      });
    const list = async () =>
      (await read(request(catalog + "?group=SPACE"))).items;
    const order = (items) =>
      request(catalog + "/order", "PUT", {
        group: "SPACE",
        items: items.map(({ id, updatedAt }) => ({ id, updatedAt })),
      });
    await t.test(
      "Immutable codes, concurrent edits and visibility",
      async () => {
        let item = await create(entry);
        assert.equal(item.code, "BALCONY");
        await read(
          request(catalog, "POST", { ...entry, code: item.code }),
          409,
        );
        for (const change of [{ code: "NEW" }, { group: "RULE" }])
          await read(patch(item, change), 400);
        const responses = await Promise.all(
          ["A", "B"].map((name) => patch(item, { name })),
        );
        assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
        item = (await list())[0];
        for (const state of ["INACTIVE", "HIDDEN", "INACTIVE", "ACTIVE"]) {
          item = await read(patch(item, { state }));
          const visible = await read(call(publicPath));
          assert.equal(visible.length, state === "ACTIVE" ? 1 : 0);
          if (state === "HIDDEN")
            await read(patch(item, { state: "ACTIVE" }), 409);
        }
        assert.equal("updatedAt" in (await read(call(publicPath)))[0], false);
      },
    );
    await t.test(
      "Full reorder rejects missing, duplicate, mixed and stale rows",
      async () => {
        const [first] = await list();
        const second = await create({
          ...entry,
          code: "LOFT",
          name: "Gác lửng",
        });
        const other = await create({ ...entry, group: "RULE" });
        for (const rows of [[first], [second, second], [first, other]])
          await read(order(rows), 409);
        assert.deepEqual(
          (await list()).map((o) => o.id),
          [first.id, second.id],
        );
        await read(order([second, first]));
        await read(order([first, second]), 409);
        assert.deepEqual(
          (await read(call(publicPath))).map((o) => o.id),
          [second.id, first.id],
        );
      },
    );
    await t.test(
      "Status changes require reasons and invalidate every session",
      async () => {
        const second = await login(user);
        const change = (id, status = "SUSPENDED", reason = "Kiểm tra") =>
          request(users + "/" + id + "/status", "PATCH", { status, reason });
        await read(change(owner.id), 403);
        await read(change(closed.id, "ACTIVE"), 409);
        await read(change(user.id, "SUSPENDED", " "), 400);
        await read(change(user.id));
        const result = await read(
          request(users + "?status=SUSPENDED&q=ha&limit=1"),
        );
        assert.equal(result.total, 1);
        assert.ok(
          !("lockReason" in result.items[0]) &&
            !("passwordHash" in result.items[0]),
        );
        assert.equal(
          await db.authSession.count({
            where: { userId: user.id, revokedAt: null },
          }),
          0,
        );
        await read(call("/users/me", token), 401);
        await read(
          call("/auth/login", null, "POST", { email: user.email, password }),
          401,
        );
        await read(change(user.id, "ACTIVE"));
        await read(call("/users/me", second), 401);
        assert.ok(await login(user));
        const history = await read(request(logs));
        const entries = history.items;
        const summary = await read(request("/admin/dashboard"));
        assert.equal(summary.logs.total, history.total);
        assert.equal(summary.logs.recent.length, 5);
        assert.equal(summary.users.suspended, 0);
        assert.equal(
          entries.filter((e) => e.action === "OPTION_ORDER").length,
          1,
        );
        assert.equal(
          entries.filter(
            (e) => e.action === "USER_SUSPEND" && e.reason === "Kiểm tra",
          ).length,
          1,
        );
        assert.ok(entries.some((e) => e.action === "ADMIN_BOOTSTRAP"));
      },
    );
  },
);
