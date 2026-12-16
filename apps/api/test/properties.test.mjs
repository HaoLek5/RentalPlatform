import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { adminFixture } from "./admin-fixture.mjs";

test("Phase 5A · owner properties", { timeout: 60000 }, async (t) => {
  assert.ok(
    process.env.TEST_DATABASE_URL,
    "Use an isolated PostgreSQL instance with CREATEDB",
  );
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
  const path = "/properties";
  const input = {
    name: "Nhà Trúc",
    type: "BOARDING_HOUSE",
    addressLine: "12 Ngõ Thử Nghiệm",
    provinceCode: "01",
    wardCode: "00004",
    defaultRentTiming: "POSTPAID",
    contactPhone: "0900000000",
  };
  const house = {
    area: "80.25",
    maxOccupants: 4,
    suggestedRent: "9007199254740993",
    suggestedDeposit: "0",
  };
  const whole = { ...input, type: "WHOLE_HOUSE", house };
  const create = (data) => call(path, mine, "POST", data);
  const change = (o, data, token = mine) =>
    call(path + "/" + o.id, token, "PATCH", {
      updatedAt: o.updatedAt,
      ...data,
    });
  await t.test("Versioned locations and strict validation", async () => {
    const places = await read(call("/locations/provinces"));
    assert.equal(places.items.length, 34);
    const wards = await read(call("/locations/wards?provinceCode=01"));
    assert.equal(places.version, wards.version);
    assert.ok(wards.items.some((w) => w.code === "00004"));
    await read(call("/locations/wards?provinceCode=99"), 400);
    for (const invalid of [
      { ownerId: user.id },
      { status: "ARCHIVED" },
      { provinceCode: "79" },
      { wardCode: "4" },
      { latitude: "12" },
      { latitude: "12", longitude: "182" },
      { type: "WHOLE_HOUSE" },
      { house },
      { paymentDueDay: 32 },
    ])
      await read(create({ ...input, ...invalid }), 400);
    for (const invalid of [
      { area: "0" },
      { area: "1.234" },
      { maxOccupants: 0 },
      { suggestedDeposit: "-1" },
      { suggestedRent: 5 },
    ])
      await read(create({ ...whole, house: { ...house, ...invalid } }), 400);
    assert.equal(await db.property.count(), 0);
  });
  await t.test(
    "Failure inserting WHOLE rolls back the parent and audit",
    async () => {
      await db.$executeRawUnsafe(
        'ALTER TABLE "Unit" ADD CONSTRAINT fixture_failure CHECK ("code" <> \'WHOLE\')',
      );
      try {
        await read(create(whole), 500);
      } finally {
        await db.$executeRawUnsafe(
          'ALTER TABLE "Unit" DROP CONSTRAINT fixture_failure',
        );
      }
      assert.equal(await db.property.count(), 0);
      assert.equal(
        await db.auditLog.count({ where: { entityType: "Property" } }),
        0,
      );
    },
  );
  const a = await read(create(input), 201),
    b = await read(create(whole), 201);
  await t.test(
    "Access is based on ownership, pagination never leaks other properties",
    async () => {
      await read(call(path), 401);
      await read(call(path, admin), 403);
      await read(call(path, admin, "POST", input), 403);
      await read(call(path + "/" + a.id, other), 404);
      await read(change(a, { name: "Other" }, other), 404);
      assert.equal((await read(call(path + "?q=Trúc", other))).total, 0);
      const page = await read(call(path + "?q=Trúc&limit=1&page=2", mine));
      assert.equal(page.total, 2);
      assert.equal(page.items.length, 1);
      assert.equal(
        (await read(call(path + "?type=WHOLE_HOUSE", mine))).total,
        1,
      );
      assert.equal(a.addressVisibility, "APPROXIMATE");
      assert.equal(a.unitCount, 0);
      assert.ok(!("ownerId" in a));
      assert.equal(b.unitCount, 1);
      assert.deepEqual(b.house, house);
      assert.equal((await db.unit.findFirstOrThrow()).code, "WHOLE");
    },
  );
  await t.test("Two editors, one winner and safe audit data", async () => {
    const writes = await Promise.all(
      ["A", "B"].map((name) => change(a, { name })),
    );
    assert.deepEqual(writes.map((r) => r.status).sort(), [200, 409]);
    assert.equal(
      (await writes.find((r) => r.status === 409).json()).error.reason,
      "STALE_PROPERTY",
    );
    const latest = await read(call(path + "/" + a.id, mine));
    await read(change(latest, { type: "WHOLE_HOUSE", house }), 400);
    await read(change(latest, { ownerId: user.id }), 400);
    const next = await read(
      change(latest, {
        latitude: "10.1234567",
        longitude: "106.1234567",
        paymentDueDay: 31,
      }),
    );
    assert.equal(next.latitude, "10.1234567");
    assert.equal(
      (await read(change(next, { latitude: null, longitude: null }))).longitude,
      null,
    );
    const logs = JSON.stringify(
      await db.auditLog.findMany({ where: { entityType: "Property" } }),
    );
    for (const field of [input.addressLine, input.contactPhone, "10.1234567"])
      assert.ok(!logs.includes(field));
  });
  await t.test(
    "Existing codes survive unrelated edits, archive is read-only",
    async () => {
      await db.property.update({
        where: { id: a.id },
        data: { wardCode: "00000" },
      });
      const original = await read(call(path + "/" + a.id, mine));
      assert.equal(original.wardName, null);
      const saved = await read(change(original, { name: "Sửa tên" }));
      await read(change(saved, { addressLine: "Đổi địa chỉ" }), 400);
      await db.property.update({
        where: { id: a.id },
        data: { status: "ARCHIVED", archivedAt: new Date() },
      });
      await read(change(saved, { name: "Mới" }), 409);
    },
  );
  await t.test(
    "A change in capacity respects concurrent commitments and checkout boundaries",
    async () => {
      const unit = await db.unit.findFirstOrThrow({
        where: { propertyId: b.id },
      });
      const d = (day) => new Date(Date.UTC(2099, 0, day));
      const c = await db.contract.create({
        data: {
          createdById: owner.id,
          unitId: unit.id,
          code: "TEST",
          startDate: d(1),
          endDate: d(31),
          status: "SCHEDULED",
          depositRequired: 0,
          rentTiming: "PREPAID",
          paymentDueDay: 5,
          rentProration: "ACTUAL_DAYS",
          unitSnapshot: {},
          landlordSnapshot: {},
        },
      });
      for (const [from, to] of [
        [1, 10],
        [10, 20],
        [2, 18],
      ]) {
        const resident = await db.resident.create({
          data: { ownerId: owner.id, fullName: "Test" },
        });
        await db.contractMember.create({
          data: {
            residentId: resident.id,
            contractId: c.id,
            moveInDate: d(from),
            moveOutDate: d(to),
          },
        });
      }
      await read(change(b, { house: { ...house, maxOccupants: 1 } }), 409);
      const saved = await read(
        change(b, {
          house: { ...house, maxOccupants: 2, suggestedDeposit: null },
        }),
      );
      assert.equal(saved.house.maxOccupants, 2);
      assert.equal(saved.house.suggestedDeposit, null);
      assert.equal(await db.unit.count({ where: { propertyId: b.id } }), 1);
    },
  );
});
