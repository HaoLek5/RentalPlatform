import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { adminFixture } from "./admin-fixture.mjs";

test("Phase 6B · contract drafts", { timeout: 90000 }, async (t) => {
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
  const property = await db.property.create({
    data: {
      ownerId: owner.id,
      name: "Vườn Xanh",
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
      code: "A01",
      area: 20,
      maxOccupants: 2,
      suggestedRent: 3000000,
      suggestedDeposit: 1000000,
    },
  });
  const [a, b, c] = await Promise.all(
    ["An", "Bình", "Chi"].map((fullName) =>
      db.resident.create({ data: { ownerId: owner.id, fullName } }),
    ),
  );
  const startDate = "2027-01-01",
    endDate = "2027-02-01",
    mid = "2027-01-15";
  const member = (
    r,
    moveInDate = startDate,
    moveOutDate = null,
    role = "MEMBER",
  ) => ({ residentId: r.id, moveInDate, moveOutDate, role });
  const primary = member(a, startDate, null, "PRIMARY");
  const water = {
    name: "Nước",
    category: "WATER",
    unitPrice: "15000.0001",
    unitLabel: "m³",
    quantity: null,
    billingTiming: "POSTPAID",
    billingMethod: "METERED",
    prorationPolicy: "NOT_APPLICABLE",
  };
  const data = {
    unitId: unit.id,
    startDate,
    endDate,
    monthlyRent: "2900000",
    depositRequired: "0",
    paymentDueDay: 31,
    rentTiming: "PREPAID",
    rentProration: "ACTUAL_DAYS",
    terms: null,
    members: [primary, member(b, startDate, mid), member(c, mid)],
    fees: [water],
  };
  const create = (input = {}, token = mine) =>
    call("/contracts", token, "POST", { ...data, ...input });
  const draft = await read(create(), 201),
    path = "/contracts/" + draft.id;
  const change = (input = {}, token = mine) =>
    call(path, token, "PUT", { ...data, updatedAt: draft.updatedAt, ...input });
  await t.test(
    "Same-day turnover, private terms, owner isolation",
    async () => {
      assert.equal(draft.members.length, 3);
      assert.deepEqual(draft.fees, [water]);
      assert.equal(draft.monthlyRent, "2900000");
      await read(create({}, admin), 403);
      await read(create({}, other), 404);
      await read(call(path, other), 404);
      await read(call(path, null), 401);
      assert.equal((await read(call("/contracts", other))).total, 0);
      assert.equal(
        (await read(call("/contracts", mine))).items[0].id,
        draft.id,
      );
      const outsider = await db.resident.create({
        data: { ownerId: user.id, fullName: "Test" },
      });
      await read(change({ members: [primary, member(outsider)] }), 400);
      await db.resident.update({
        where: { id: outsider.id },
        data: { ownerId: owner.id, archivedAt: new Date() },
      });
      await read(change({ members: [primary, member(outsider)] }), 400);
    },
  );
  await t.test(
    "Reject gaps, duplicate stays, overlap, impossible dates and inconsistent fees",
    async () => {
      const early = await change({
        members: [primary, member(b, startDate, mid), member(c, "2027-01-14")],
      });
      assert.equal(early.status, 400);
      assert.match((await early.json()).error.message, /2027-01-14/);
      for (const input of [
        { members: [primary, member(a)] },
        { members: [{ ...primary, moveOutDate: mid }] },
        { members: [primary, member(b, mid, null, "PRIMARY")] },
        { members: [primary, member(b, endDate)] },
        { endDate: startDate },
        { endDate: "2027-02-29" },
        { paymentDueDay: 32 },
        { monthlyRent: 500 },
        { fees: [water, water] },
        { fees: [{ ...water, quantity: "2" }] },
        { status: "ACTIVE" },
      ])
        await read(change(input), 400);
      assert.deepEqual(await read(call(path, mine)), draft);
    },
  );
  await t.test(
    "Atomic replacement, handover, indefinite end, stale tab",
    async () => {
      const replacement = {
        endDate: null,
        members: [
          { ...primary, moveOutDate: mid },
          member(b, mid, null, "PRIMARY"),
        ],
        fees: [
          {
            ...water,
            billingMethod: "PER_PERSON",
            unitLabel: "người",
            prorationPolicy: "ACTUAL_DAYS",
          },
        ],
      };
      const results = await Promise.all([
        change(replacement),
        change(replacement),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      const latest = await read(call(path, mine));
      assert.deepEqual(latest.members, replacement.members);
      assert.deepEqual(latest.fees, replacement.fees);
      const where = { contractId: draft.id };
      assert.equal(await db.contractRentPeriod.count({ where }), 1);
      assert.equal(await db.contractService.count({ where }), 1);
      assert.equal(await db.contractMember.count({ where }), 2);
      assert.equal(
        (await db.contract.findUnique({ where: { id: draft.id } })).status,
        "DRAFT",
      );
      await db.contract.update({
        where: { id: draft.id },
        data: { status: "CANCELLED" },
      });
      await read(change({ updatedAt: latest.updatedAt }), 404);
    },
  );
});
