import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { adminFixture } from "./admin-fixture.mjs";
test("Phase 7B · meters", { timeout: 90000 }, async (t) => {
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

  const path = "/units/" + unit.id + "/meters";
  const send = (body, suffix = "", actor = mine) =>
    call(path + suffix, actor, "POST", body);
  const sheet = () => read(call(path, mine));
  const meter = async () =>
    (await sheet()).meters.find(
      (m) => !m.removedAt && m.type === "ELECTRICITY",
    );
  const install = {
    type: "ELECTRICITY",
    at: "2024-01-01T12:00:00+07:00",
    serialNumber: "A01",
    initialValue: "1200.002",
  };
  await t.test(
    "Owner, precision, duplicate installation and independent water",
    async () => {
      await read(send(install, "", other), 404);
      await read(call(path, other), 404);
      await read(send(install, "", admin), 403);
      await read(send({ ...install, initialValue: "1.0001" }), 400);
      await read(send({ ...install, at: "2099-01-01T00:00:00Z" }), 400);
      const result = await Promise.all([send(install), send(install)]);
      assert.deepEqual(result.map((r) => r.status).sort(), [201, 409]);
      await read(
        send({
          ...install,
          type: "WATER",
          initialValue: "0",
          serialNumber: null,
        }),
        201,
      );
      assert.equal((await meter()).readings[0].value, "1200.002");
    },
  );
  const day = new Date("2024-01-02");
  const c = await db.contract.create({
    data: {
      code: "C01",
      unitId: unit.id,
      createdById: owner.id,
      startDate: day,
      status: "ACTIVE",
      actualMoveInDate: day,
      unitSnapshot: {},
      landlordSnapshot: {},
      depositRequired: 0,
      rentTiming: "PREPAID",
      rentProration: "ACTUAL_DAYS",
      paymentDueDay: 3,
    },
  });
  await db.contractService.create({
    data: {
      contractId: c.id,
      name: "Điện",
      category: "ELECTRICITY",
      billingMethod: "METERED",
      unitPrice: "3000",
      unitLabel: "kWh",
      prorationPolicy: "NOT_APPLICABLE",
      billingTiming: "POSTPAID",
      effectiveFrom: day,
    },
  });
  const mark = async (kind, value, at, contractId = c.id) => {
    const m = await meter();
    return send(
      { kind, value, at, contractId, updatedAt: m.updatedAt },
      "/" + m.id + "/marks",
    );
  };
  await t.test(
    "Move-in and rate boundaries are unique and scoped to the actual contract",
    async () => {
      const at = "2024-01-02T00:00:00+07:00";
      await read(mark("MOVE_IN", "1201", at, unit.id), 409);
      await read(mark("MOVE_IN", "1201", "2024-01-03T00:00:00+07:00"), 409);
      await read(mark("MOVE_IN", "1200", at), 409);
      await read(mark("MOVE_IN", "1201", at), 201);
      await read(mark("MOVE_IN", "1201", at), 409);
      await read(
        mark("RATE_CHANGE", "1234.567", "2024-01-03T00:00:00+07:00"),
        201,
      );
      await read(mark("RATE_CHANGE", "1235", "2024-01-03T01:00:00+07:00"), 409);
    },
  );
  await t.test(
    "Atomic replacement, reset and handback, preserve both readings",
    async () => {
      const m = await meter();
      const switchAt = {
        event: "REPLACEMENT",
        reason: "Thay",
        at: "2024-01-04T10:00:00+07:00",
        serialNumber: "A02",
        initialValue: "0",
        finalValue: "1280",
        updatedAt: m.updatedAt,
      };
      const events = "/" + m.id + "/events";
      await read(send({ ...switchAt, finalValue: "1234.566" }, events), 409);
      const results = await Promise.all([
        send(switchAt, events),
        send(switchAt, events),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
      const replacement = await meter();
      assert.equal(replacement.initialValue, "0");
      assert.equal(replacement.readings[0].contractId, c.id);
      const event = await db.meterEvent.findFirst({
        include: { initialReading: true, finalReading: true },
      });
      assert.equal(event.finalReading.approvedValue.toFixed(), "1280");
      assert.equal(event.initialReading.approvedValue.toFixed(), "0");
      assert.equal(event.newMeterId, replacement.id);
      await read(
        send(
          {
            ...switchAt,
            event: "RESET",
            serialNumber: null,
            finalValue: "65",
            at: "2024-01-05T10:00:00+07:00",
            updatedAt: replacement.updatedAt,
          },
          "/" + replacement.id + "/events",
        ),
        201,
      );
      assert.equal((await meter()).serialNumber, "A02");
      await read(mark("MOVE_OUT", "20", "2024-01-06T00:00:00Z"), 201);
      await read(mark("MOVE_OUT", "21", "2024-01-06T01:00:00Z"), 409);
      assert.equal((await sheet()).meters.filter((m) => m.removedAt).length, 2);
    },
  );
});
