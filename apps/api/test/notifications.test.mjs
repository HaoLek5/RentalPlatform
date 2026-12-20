import { randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { adminFixture } from "./admin-fixture.mjs";
import { notificationPage, noticeLimit } from "@rent/shared";

test("14A · unified notification center", { timeout: 90000 }, async (t) => {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  server.close();
  const { db, api, origin, password, owner, user } = await adminFixture(
    t,
    port,
  );
  const call = (path, token, body, method = "GET") =>
    fetch(api + path, {
      method,
      headers: {
        origin,
        "X-Rental-Client": "web",
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(body),
    });
  const read = async (p, status = 200) => {
    const r = await p;
    const result = await r.json();
    assert.equal(r.status, status, result.error?.message);
    return result.data;
  };
  const login = async (email) =>
    (await read(call("/auth/login", null, { email, password }, "POST")))
      .accessToken;
  const me = await login(user.email),
    host = await login(owner.email);
  const path = "/notifications";
  const list = async (suffix = "", token = me) =>
    notificationPage.parse(await read(call(path + suffix, token)));
  const mark = (ids) => call(path + "/read", me, { ids }, "PATCH");
  const add = (userId, type, data = {}, title = type) =>
    db.notification.create({
      data: { userId, type, title, message: "Test", data },
    });
  await t.test("JWT, strict filters, empty state and cache", async () => {
    await read(call(path), 401);
    await read(call(path + "/count"), 401);
    for (const suffix of [
      "?userId=" + owner.id,
      "?state=unknown",
      "?type=INVALID",
      "?page=0",
    ])
      await read(call(path + suffix, me), 400);
    const r = await call(path, me);
    assert.match(r.headers.get("cache-control"), /no-store/);
    assert.equal((await read(r)).total, 0);
  });
  const foreign = await add(owner.id, "APPOINTMENT", { owner: true });
  const viewing = await add(user.id, "APPOINTMENT", {
    owner: false,
    attempts: 2,
    href: "https://example.com",
  });
  const rating = await add(user.id, "REVIEW", { destination: "reviews" });
  const old = await add(user.id, "REVIEW", {}, "Có đánh giá mới");
  await t.test(
    "atomic ownership and read status shared with legacy panels",
    async () => {
      await read(mark([]), 400);
      await read(mark(Array.from({ length: 11 }, () => randomUUID())), 400);
      await read(mark([viewing.id, foreign.id]), 404);
      assert.equal((await list()).unread, 3);
      const page = await list("?type=APPOINTMENT");
      assert.equal(page.total, 1);
      assert.equal(page.items[0].href, "/my-viewings");
      assert.equal((await list("", host)).items[0].href, "/appointments");
      assert.doesNotMatch(
        JSON.stringify(page),
        /attempts|example.com|userId|deduplicationKey/,
      );
      const rs = await Promise.all([
        read(mark([viewing.id, rating.id])),
        read(mark([rating.id, viewing.id])),
      ]);
      assert.equal(rs[0].count + rs[1].count, 2);
      const stamp = (await list("?type=APPOINTMENT")).items[0].readAt;
      assert.equal((await read(mark([viewing.id]))).count, 0);
      assert.equal((await list("?type=APPOINTMENT")).items[0].readAt, stamp);
      assert.equal((await read(call("/viewings/notices", me))).unread, 0);
      assert.equal((await read(call("/reviews/notices", me))).unread, 1);
      assert.equal(
        (await list("?type=REVIEW&state=READ")).items[0].href,
        "/reviews",
      );
      assert.equal((await list("?state=UNREAD")).items[0].href, "/reviews");
      await read(
        call("/reviews/notices/" + old.id + "/read", me, undefined, "PATCH"),
      );
      assert.equal((await read(call(path + "/count", me))).unread, 0);
      assert.equal((await list("", host)).unread, 1);
    },
  );
  await t.test(
    "move-out and maintenance routing depends on property ownership",
    async () => {
      const property = await db.property.create({
        data: {
          ownerId: owner.id,
          name: "A",
          type: "BOARDING_HOUSE",
          addressLine: "Test",
          provinceCode: "01",
          wardCode: "00004",
          defaultRentTiming: "PREPAID",
        },
      });
      const unit = await db.unit.create({
        data: {
          propertyId: property.id,
          code: "A",
          area: 20,
          maxOccupants: 2,
          suggestedRent: 3000000,
        },
      });
      const contract = await db.contract.create({
        data: {
          unitId: unit.id,
          code: "test",
          createdById: owner.id,
          startDate: new Date(),
          depositRequired: 0,
          rentTiming: "PREPAID",
          paymentDueDay: 5,
          rentProration: "ACTUAL_DAYS",
        },
      });
      for (const type of ["MOVE_OUT", "MAINTENANCE"]) {
        for (const person of [owner, user])
          await add(person.id, type, { contractId: contract.id, owner: true });
        const filter = "?type=" + type;
        assert.equal(
          (await list(filter, host)).items[0].href,
          type === "MOVE_OUT" ? "/contracts" : "/maintenance",
        );
        assert.equal((await list(filter)).items[0].href, "/tenancy");
      }
    },
  );
  await t.test(
    "no duplicates across pages, leave later arrivals unread",
    async () => {
      for (let i = 0; i < 11; i++) await add(user.id, "REVIEW");
      const page = await list("?type=REVIEW&state=UNREAD");
      const next = await list("?type=REVIEW&state=UNREAD&page=2");
      assert.equal(page.items.length, noticeLimit);
      assert.equal(
        new Set([...page.items, ...next.items].map((r) => r.id)).size,
        11,
      );
      const latest = await add(user.id, "REVIEW");
      await read(mark(page.items.map((r) => r.id)));
      const after = await list("?type=REVIEW&state=UNREAD");
      assert.equal(after.total, 2);
      assert.ok(after.items.some((r) => r.id === latest.id));
    },
  );
});
