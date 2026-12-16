import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { adminFixture } from "./admin-fixture.mjs";

test("Phase 6A · residents", { timeout: 90000 }, async (t) => {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  server.close();
  const { db, api, origin, bootstrap, password, owner, user, pending } =
    await adminFixture(t, port);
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
  await db.user.update({
    where: { id: pending.id },
    data: { emailVerifiedAt: new Date() },
  });
  bootstrap(pending.email);
  const mine = await login(owner),
    other = await login(user),
    admin = await login(pending);
  const path = "/residents",
    create = (data, token = mine) => call(path, token, "POST", data);
  const patch = (o, data, token = mine) =>
    call(path + "/" + o.id, token, "PATCH", {
      updatedAt: o.updatedAt,
      ...data,
    });
  const archive = (o, archived = true, token = mine) =>
    call(path + "/" + o.id + "/archive", token, "PATCH", {
      updatedAt: o.updatedAt,
      archived,
    });
  const input = {
    fullName: "Trần Hà",
    email: user.email.toUpperCase(),
    phone: "+84 900-000-001",
    dateOfBirth: "2002-06-10",
    note: "Private note",
  };
  const a = await read(create(input), 201);
  await t.test("Owner boundaries and no auto-link", async () => {
    assert.equal(a.phone, "0900000001");
    assert.equal(a.linked, false);
    assert.equal(a.dateOfBirth, input.dateOfBirth);
    await read(call(path, null), 401);
    await read(create(input, admin), 403);
    await read(call(path + "/" + a.id, other), 404);
    await read(patch(a, { fullName: "B" }, other), 404);
    await read(archive(a, true, other), 404);
    assert.equal((await read(call(path, other))).total, 0);
    await read(create(input, other), 201);
    for (const extra of [
      { userId: user.id },
      { ownerId: owner.id },
      { cccd: "test" },
      { dateOfBirth: "2099-01-01" },
      { email: "bad" },
    ])
      await read(create({ ...input, ...extra }), 400);
  });
  await t.test(
    "Duplicates, confirmations, pagination and concurrent writes",
    async () => {
      const shared = { fullName: "Minh", phone: "0900000001" };
      await read(create(shared), 409);
      await read(create({ fullName: "B", email: user.email }), 409);
      const results = await read(
        call(path + "/duplicates", mine, "POST", { phone: shared.phone }),
      );
      assert.equal(results[0].id, a.id);
      assert.ok(!("note" in results[0]));
      const b = await read(create({ ...shared, acknowledged: [a.id] }), 201);
      await read(patch(b, { email: user.email }), 409);
      const page = await read(call(path + "?q=0900&limit=1", mine));
      assert.equal(page.total, 2);
      assert.equal(page.items.length, 1);
      const concurrent = await Promise.all(
        [1, 2].map(() => create({ fullName: "An", phone: "0900000022" })),
      );
      assert.deepEqual(concurrent.map((r) => r.status).sort(), [201, 409]);
      const writes = await Promise.all(
        ["first", "last"].map((note) => patch(b, { note })),
      );
      assert.deepEqual(writes.map((r) => r.status).sort(), [200, 409]);
    },
  );
  await t.test(
    "Archive and restore preserve identity, including duplicate check",
    async () => {
      const archived = await read(archive(a));
      await read(patch(archived, { note: "x" }), 409);
      await read(create({ fullName: "B", email: user.email }), 409);
      assert.equal(
        (await read(call(path + "?status=ARCHIVED", mine))).total,
        1,
      );
      const restored = await read(archive(archived, false));
      assert.equal(restored.id, a.id);
      const logs = await db.auditLog.findMany({ where: { entityId: a.id } });
      assert.equal(logs.length, 3);
      assert.ok(!JSON.stringify(logs).includes(input.note));
    },
  );
  await t.test(
    "Current and scheduled membership block archival until checkout",
    async () => {
      const p = await db.property.create({
        data: {
          ownerId: owner.id,
          name: "Test",
          type: "BOARDING_HOUSE",
          addressLine: "Test",
          provinceCode: "01",
          wardCode: "00004",
          defaultRentTiming: "PREPAID",
        },
      });
      const u = await db.unit.create({
        data: {
          propertyId: p.id,
          code: "A",
          area: 20,
          maxOccupants: 2,
          suggestedRent: 1,
        },
      });
      const d = new Date("2099-01-01");
      const c = await db.contract.create({
        data: {
          createdById: owner.id,
          unitId: u.id,
          code: "C1",
          startDate: d,
          status: "SCHEDULED",
          depositRequired: 0,
          rentTiming: "PREPAID",
          paymentDueDay: 5,
          rentProration: "ACTUAL_DAYS",
          unitSnapshot: {},
          landlordSnapshot: {},
        },
      });
      const member = await db.contractMember.create({
        data: { residentId: a.id, contractId: c.id, moveInDate: d },
      });
      const row = await read(call(path + "/" + a.id, mine));
      await read(archive(row), 409);
      await db.contract.update({
        where: { id: c.id },
        data: { status: "ACTIVE", startDate: new Date("2020-01-01") },
      });
      await db.contractMember.update({
        where: { id: member.id },
        data: { moveInDate: new Date("2020-01-01") },
      });
      await read(archive(row), 409);
      await db.contractMember.update({
        where: { id: member.id },
        data: { moveOutDate: new Date("2021-01-01") },
      });
      await read(archive(row));
    },
  );
});
