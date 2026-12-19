import { randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { adminFixture } from "./admin-fixture.mjs";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { viewingSlots, viewingDeadline } from "@rent/shared";
test("12A · exact notice, inclusive horizon and earlier response deadline", () => {
  const now = Date.parse("2026-12-19T00:00:00.000Z");
  const slots = viewingSlots(now);
  assert.equal(slots[0].time, "09:00");
  assert.equal(slots.at(-1).startAt, "2027-01-02T00:00:00.000Z");
  assert.equal(viewingSlots(now + 1)[0].time, "09:30");
  assert.equal(
    +viewingDeadline(new Date(now), new Date(slots[0].startAt)),
    now + 7200000,
  );
});
test("Phase 12A · appointments", { timeout: 90000 }, async (t) => {
  const mediaDir = await mkdtemp(join(tmpdir(), "appointment-photos-"));
  t.after(() => rm(mediaDir, { recursive: true, force: true }));
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  server.close();
  const { db, api, origin, bootstrap, password, owner, user, pending } =
    await adminFixture(t, port, { mediaDir });
  const call = (path, token, method = "GET", data) =>
    fetch(api + path, {
      method,
      headers: {
        origin,
        ...(data instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
        "X-Rental-Client": "web",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: data instanceof FormData ? data : JSON.stringify(data),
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

  const path = "/owner/listings";
  const room = async () =>
    (await read(call(path, mine))).find((r) => r.id === unit.id);
  const post = (data, token = mine) =>
    call(path + "/" + unit.id, token, "POST", data);
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date());
  const date = (n) => new Date(Date.parse(today) + n * 86400000);
  const photos = [];
  for (let i = 0; i < 3; i++) {
    const { id: mediaId } = await db.mediaAsset.create({
      data: {
        uploaderId: owner.id,
        storageKey: randomUUID() + ".webp",
        sizeBytes: 10n,
        mimeType: "image/webp",
      },
    });
    if (i === 2)
      await db.propertyMedia.create({
        data: { propertyId: property.id, mediaId, sortOrder: i },
      });
    else
      await db.unitMedia.create({
        data: { unitId: unit.id, mediaId, sortOrder: i },
      });
    photos.unshift(mediaId);
  }
  const data = {
    action: "PUBLISH",
    current: null,
    title: "Phòng A01",
    description: "Gần trường",
    askingRent: "3200000",
    askingDeposit: null,
    availableFrom: today,
    photos,
  };

  await read(post(data));
  const listing = (await room()).listings[0];
  const endpoint = "/appointments/" + listing.slug;
  const request = (body, token = other) => call(endpoint, token, "POST", body);
  const start = (n, time) =>
    new Date(
      date(n).toISOString().slice(0, 10) + "T" + time + ":00+07:00",
    ).toISOString();
  const body = { startAt: start(2, "07:00"), message: "  Xem buổi sáng  " };
  await t.test("Eligibility and private ownership", async () => {
    await read(request(body, null), 401);
    await read(request(body, mine), 403);
    await read(request(body, admin), 403);
    assert.equal((await read(call(endpoint, other))).hasPhone, false);
    await read(request(body), 400);
    await db.user.update({
      where: { id: user.id },
      data: { phone: "0901234567" },
    });
    await read(request({ ...body, requesterId: owner.id }), 400);
    await read(request({ ...body, message: "a".repeat(501) }), 400);
  });
  await t.test("Vietnam time limits, interval and lead time", async () => {
    for (const startAt of [
      start(2, "06:30"),
      start(2, "21:00"),
      start(2, "07:15"),
      start(15, "07:00"),
      start(-1, "12:30"),
      new Date(Date.now() + 3600000).toISOString(),
    ]) {
      await read(request({ startAt }), 400);
    }
  });
  await t.test(
    "Concurrent requests create one appointment with the server-selected parties and deadline",
    async () => {
      const responses = await Promise.all([request(body), request(body)]);
      assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
      const receipt = await read(
        responses.find((r) => r.status === 201),
        201,
      );
      assert.equal(receipt.status, "PENDING");
      assert.equal(receipt.message, "Xem buổi sáng");
      assert.equal(receipt.endAt, start(2, "07:30"));
      const row = await db.appointment.findUniqueOrThrow({
        where: { id: receipt.id },
      });
      assert.equal(row.landlordId, owner.id);
      assert.equal(row.requesterId, user.id);
      assert.equal(row.listingId, listing.id);
      assert.equal(
        Date.parse(receipt.deadline) - Number(row.createdAt),
        86400000,
      );
      assert.deepEqual((await read(call(endpoint, other))).current, receipt);
      assert.equal(
        await db.auditLog.count({
          where: { action: "APPOINTMENT_REQUEST", entityId: receipt.id },
        }),
        1,
      );
    },
  );
  await t.test(
    "Expired requests can be replaced, pending does not reserve a slot",
    async () => {
      const old = await db.appointment.findFirstOrThrow({
        where: { listingId: listing.id },
      });
      await db.appointment.update({
        where: { id: old.id },
        data: { createdAt: new Date(Date.now() - 25 * 3600000) },
      });
      assert.equal((await read(call(endpoint, other))).current, null);
      const second = await db.user.create({
        data: {
          fullName: "Khách khác",
          email: randomUUID() + "@example.com",
          passwordHash: (
            await db.user.findUniqueOrThrow({
              where: { id: user.id },
              select: { passwordHash: true },
            })
          ).passwordHash,
          phone: "0901112222",
          emailVerifiedAt: new Date(),
        },
      });
      const another = await login(second);
      assert.equal((await read(call(endpoint, another))).current, null);
      const slot = { startAt: start(2, "20:30") };
      const a = await read(request(slot, another), 201);
      const b = await read(request(slot), 201);
      assert.notEqual(a.id, b.id);
      assert.equal(b.endAt, start(2, "21:00"));
      assert.equal(
        (await db.appointment.findUniqueOrThrow({ where: { id: old.id } }))
          .status,
        "EXPIRED",
      );
      await db.appointment.update({
        where: { id: a.id },
        data: { status: "CONFIRMED", confirmedAt: new Date() },
      });
      await db.appointment.update({
        where: { id: b.id },
        data: { status: "CANCELLED" },
      });
      await read(request(slot), 409);
      await read(request({ startAt: start(2, "20:00") }), 201);
    },
  );
  await t.test("No booking or private read on a paused listing", async () => {
    await read(
      post({ action: "PAUSE", id: listing.id, updatedAt: listing.updatedAt }),
    );
    await read(request(body), 404);
    await read(call(endpoint, other), 404);
  });
});
