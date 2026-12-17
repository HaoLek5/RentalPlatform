import { randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { adminFixture } from "./admin-fixture.mjs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import sharp from "sharp";
test("Phase 10A · maintenance", { timeout: 90000 }, async (t) => {
  const mediaDir = await mkdtemp(join(tmpdir(), "repair-photos-"));
  t.after(() => rm(mediaDir, { recursive: true, force: true }));
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  server.close();
  const { db, api, origin, bootstrap, password, owner, user, pending, closed } =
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

  const path = "/leases/" + c.id + "/maintenance";
  const png = await sharp({
    create: { width: 30, height: 20, channels: 3, background: "blue" },
  })
    .png()
    .toBuffer();
  const send = (token, files = [], input = {}) => {
    const data = new FormData();
    for (const [key, value] of Object.entries({
      id: randomUUID(),
      title: " Rò nước ",
      description: "Vòi bếp",
      category: "PLUMBING",
      priority: "HIGH",
      location: "UNIT",
      ...input,
    }))
      data.set(key, value);
    for (const bytes of files)
      data.append(
        "photos",
        new Blob([bytes], { type: "image/png" }),
        "leak.png",
      );
    return call(path, token, "POST", data);
  };
  const member = async (person, role) => {
    const resident = await db.resident.create({
      data: { ownerId: owner.id, userId: person.id, fullName: "Cư dân" },
    });
    return db.contractMember.create({
      data: {
        residentId: resident.id,
        contractId: c.id,
        moveInDate: day,
        role,
        confirmationStatus: "CONFIRMED",
        confirmedById: person.id,
        confirmedAt: new Date(),
      },
    });
  };
  await t.test("Non-residents, owners and admins cannot submit", async () => {
    await read(send(other), 404);
    await read(send(mine), 404);
    await read(send(admin), 403);
    await read(call(path, null), 401);
  });
  const m = await member(user, "MEMBER");
  await db.user.update({
    where: { id: closed.id },
    data: { status: "ACTIVE" },
  });
  const rep = await login(closed);
  await member(closed, "PRIMARY");
  await t.test(
    "Multipart validation and cleanup on invalid images",
    async () => {
      await read(send(other, [], { title: " " }), 400);
      await read(send(other, [], { status: "CLOSED" }), 400);
      await read(send(other, Array(6).fill(png)), 400);
      await read(send(other, [png, Buffer.from("bad")]), 400);
      assert.equal((await readdir(mediaDir)).length, 0);
      assert.equal(await db.maintenanceRequest.count(), 0);
    },
  );
  await t.test(
    "Personal requests, private photos, ordered media and duplicate protection",
    async () => {
      const id = randomUUID();
      const replies = await Promise.all([
        send(other, Array(5).fill(png), { id }),
        send(other, Array(5).fill(png), { id }),
      ]);
      assert.deepEqual(replies.map((x) => x.status).sort(), [201, 409]);
      assert.equal((await readdir(mediaDir)).length, 5);
      const [row] = await read(call(path, other));
      assert.equal(row.title, "Rò nước");
      assert.equal(row.status, "OPEN");
      assert.equal(row.photos.length, 5);
      assert.equal(row.id, id);
      assert.deepEqual(await read(call(path, rep)), []);
      const second = await read(
        send(rep, [], { location: "COMMON_AREA", preferredTime: "18h" }),
        201,
      );
      assert.equal((await read(call(path, mine))).length, 2);
      assert.equal((await read(call(path, other))).length, 1);
      const photo = path + "/" + id + "/photos/" + row.photos[0];
      for (const actor of [other, mine]) {
        const response = await call(photo, actor);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("content-type"), "image/webp");
        assert.match(response.headers.get("cache-control"), /no-store/);
        assert.equal(
          (await sharp(Buffer.from(await response.arrayBuffer())).metadata())
            .format,
          "webp",
        );
      }
      await read(call(photo, rep), 404);
      await read(call(photo, admin), 403);
      await read(call(photo.replace(id, second.id), mine), 404);
      assert.equal(
        await db.notification.count({
          where: { type: "MAINTENANCE", userId: owner.id },
        }),
        2,
      );
      assert.equal(
        await db.auditLog.count({
          where: { entityId: id, action: "MAINTENANCE_OPEN" },
        }),
        1,
      );
    },
  );
  await t.test(
    "10B · owner isolation, concurrent progress, resident feedback and resolution without closing",
    async () => {
      const inbox = "/maintenance";
      assert.deepEqual(await read(call(inbox, other)), []);
      await read(call(inbox, admin), 403);
      const rows = await read(call(inbox, mine));
      assert.equal(rows.length, 2);
      const ticket = rows.find((r) => r.photos.length === 5);
      assert.equal(ticket.room, unit.code);
      assert.equal(ticket.property, property.name);
      assert.equal(ticket.contractId, c.id);
      const patch = (body, actor = mine) =>
        call(inbox + "/" + ticket.id, actor, "PATCH", body);
      const accept = { updatedAt: ticket.updatedAt, action: "ACKNOWLEDGE" };
      await read(patch(accept, other), 404);
      await read(patch(accept, rep), 404);
      await read(patch(accept, admin), 403);
      await read(patch({ ...accept, action: "START" }), 409);
      await read(patch({ ...accept, tenantCost: 20000 }), 400);
      const results = await Promise.all([patch(accept), patch(accept)]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      const current = async () => (await read(call(path, other)))[0];
      const change = async (action, note, status = 200) =>
        read(
          patch({ action, note, updatedAt: (await current()).updatedAt }),
          status,
        );
      assert.equal((await current()).status, "ACKNOWLEDGED");
      await change("RESOLVE", "Sửa xong", 409);
      await change("START");
      await change("UPDATE", "Đang thay vòi");
      assert.equal((await current()).resolutionNote, "Đang thay vòi");
      await change("RESOLVE", "   ", 400);
      await change("RESOLVE", "Đã thay vòi và kiểm tra");
      assert.equal((await current()).status, "RESOLVED");
      await change("UPDATE", "Sửa tiếp", 409);
      await change("CLOSE", undefined, 400);
      const final = await db.maintenanceRequest.findUniqueOrThrow({
        where: { id: ticket.id },
      });
      assert.ok(final.resolvedAt);
      assert.equal(final.closedAt, null);
      assert.equal(final.totalCost, null);
      assert.equal(final.tenantCost, null);
      assert.equal(
        await db.auditLog.count({ where: { entityId: ticket.id } }),
        5,
      );
      assert.equal(
        await db.notification.count({
          where: { userId: user.id, type: "MAINTENANCE" },
        }),
        4,
      );
      assert.deepEqual(
        (await read(call(path, rep))).map((r) => r.status),
        ["OPEN"],
      );
    },
  );
  await t.test("Membership and actual handover end tenant access", async () => {
    await db.contractMember.update({
      where: { id: m.id },
      data: {
        confirmationStatus: "UNCONFIRMED",
        confirmedById: null,
        confirmedAt: null,
      },
    });
    await read(send(other), 404);
    await db.contractMember.update({
      where: { id: m.id },
      data: {
        confirmationStatus: "CONFIRMED",
        confirmedById: user.id,
        confirmedAt: new Date(),
        moveOutDate: new Date("2024-02-01"),
      },
    });
    await read(send(other), 404);
    await db.contract.update({
      where: { id: c.id },
      data: { status: "TERMINATED", actualMoveOutDate: new Date("2024-04-01") },
    });
    await read(send(rep), 404);
    await read(call(path, rep), 404);
    assert.equal((await read(call(path, mine))).length, 2);
  });
});
