import { randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { adminFixture } from "./admin-fixture.mjs";
import { localDay, ownerDashboard } from "@rent/shared";

test("14B · landlord dashboard", { timeout: 90000 }, async (t) => {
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

  const path = "/owner/dashboard";
  const get = async (id) =>
    ownerDashboard.parse(
      await read(call(path + (id ? "?propertyId=" + id : ""), me)),
    );
  await read(call(path), 401);
  await read(call(path + "?ownerId=" + user.id, me), 400);
  const empty = await get();
  assert.equal(empty.properties.length, 0);
  const asOf = localDay();
  const property = await db.property.create({
    data: {
      ownerId: user.id,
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
  const day = (n) => new Date(Date.parse(asOf) + n * 86400000);
  const lease = await db.contract.create({
    data: {
      code: "HD-A01",
      unitId: unit.id,
      createdById: user.id,
      status: "ACTIVE",
      startDate: day(-90),
      actualMoveInDate: day(-90),
      endDate: day(100),
      confirmedMoveOutDate: day(30),
      depositRequired: 0,
      rentTiming: "PREPAID",
      paymentDueDay: 5,
      rentProration: "ACTUAL_DAYS",
      unitSnapshot: {},
      landlordSnapshot: {},
    },
  });
  await db.maintenanceRequest.createMany({
    data: Array.from({ length: 6 }, (_, i) => ({
      contractId: lease.id,
      reportedById: owner.id,
      title: i === 5 ? "Sửa đường điện" : "Bóng đèn " + i,
      description: "Test",
      category: "ELECTRICITY",
      location: "UNIT",
      priority: i === 5 ? "URGENT" : "NORMAL",
    })),
  });
  for (const [offset, amount] of [
    [0, 3200000],
    [-1, 2800000],
    [-2, 100],
  ]) {
    const period = new Date(asOf.slice(0, 7) + "-01");
    period.setUTCMonth(period.getUTCMonth() + offset);
    await db.invoice.create({
      data: {
        contractId: lease.id,
        type: "PERIODIC",
        billingPeriod: period,
        dueDate: period,
        issueStatus: offset === -2 ? "DRAFT" : "ISSUED",
        issuedAt: offset === -2 ? null : period,
        createdById: user.id,
        code: "INV" + offset,
        payerSnapshot: {},
        propertySnapshot: {},
        subtotal: amount,
        discountTotal: 0,
        totalAmount: amount,
      },
    });
  }
  const second = await db.property.create({
    data: {
      ownerId: user.id,
      name: "An Bình",
      type: "BOARDING_HOUSE",
      addressLine: "Test",
      provinceCode: "01",
      wardCode: "00004",
      defaultRentTiming: "PREPAID",
    },
  });
  await db.unit.createMany({
    data: ["READY", "MAINTENANCE"].map((operationalStatus) => ({
      propertyId: second.id,
      code: operationalStatus,
      area: 20,
      maxOccupants: 2,
      suggestedRent: 3000000,
      suggestedDeposit: 1000000,
      operationalStatus,
    })),
  });
  await read(call(path + "?propertyId=" + property.id, host), 404);
  assert.deepEqual(await read(call(path, host)), empty);
  const result = await get();
  assert.deepEqual(result.rooms, { occupied: 1, available: 1, unavailable: 1 });
  assert.deepEqual(
    result.months.map((m) => m.revenue),
    ["0", "0", "0", "0", "2800000", "3200000"],
  );
  assert.equal(result.months[5].period, asOf.slice(0, 7));
  assert.equal(result.debt.remaining, "6000000");
  assert.equal(result.leases.due, 1);
  assert.equal(result.leases.items[0].confirmed, true);
  assert.equal(result.repairs.active, 6);
  assert.equal(result.repairs.items.length, 5);
  assert.equal(result.repairs.items[0].urgent, true);
  const filtered = await get(second.id);
  assert.equal(filtered.rooms.occupied, 0);
  assert.equal(filtered.repairs.active + filtered.leases.due, 0);
  assert.equal(filtered.debt.remaining, "0");
  assert.deepEqual(filtered.months, empty.months);
  await db.contract.update({
    where: { id: lease.id },
    data: { confirmedMoveOutDate: day(31) },
  });
  assert.equal((await get()).leases.items.length, 0);
  await db.contract.update({
    where: { id: lease.id },
    data: { confirmedMoveOutDate: null, endDate: day(-1) },
  });
  assert.equal((await get()).leases.overdue, 1);
});
