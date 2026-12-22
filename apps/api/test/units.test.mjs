import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { adminFixture } from "./admin-fixture.mjs";

test(
  "Phase 5B · units and operational status",
  { timeout: 90000 },
  async (t) => {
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
    const prop = (id) => "/properties/" + id,
      units = (id) => prop(id) + "/units",
      unit = (id) => "/units/" + id;
    const get = (path) => read(call(path, mine));
    const post = (path, data, token = mine) => call(path, token, "POST", data);
    const patch = (path, o, fields, token = mine) =>
      call(path, token, "PATCH", { updatedAt: o.updatedAt, ...fields });
    const state = (path, o, status, token = mine) =>
      patch(path + "/status", o, { status }, token);
    const input = {
      name: "Nhà A",
      type: "BOARDING_HOUSE",
      addressLine: "12 Ngõ Thử Nghiệm",
      provinceCode: "01",
      wardCode: "00004",
      defaultRentTiming: "POSTPAID",
    };
    const template = {
      area: "25.25",
      maxOccupants: 4,
      suggestedRent: "9007199254740993",
      suggestedDeposit: "0",
      bedroomCount: 1,
      bathroomCount: 1,
      floor: 0,
    };
    const make = async (extra = {}) =>
      (await read(post("/properties", { ...input, ...extra }), 201)).id;
    const newRoom = (p, code) =>
      read(post(units(p), { ...template, code }), 201);
    const a = await make(),
      b = await make({ name: "Nhà B" });
    const first = await newRoom(a, " 00a ");
    await t.test(
      "Normalizes code within a property and isolates every route",
      async () => {
        assert.equal(first.code, "00A");
        assert.equal(first.suggestedRent, template.suggestedRent);
        await read(post(units(a), { ...template, code: "00a" }), 409);
        await newRoom(b, "00a");
        for (const [token, expected] of [
          [null, 401],
          [other, 404],
          [admin, 403],
        ]) {
          await read(call(units(a), token), expected);
          await read(call(unit(first.id), token), expected);
          await read(
            post(units(a), { ...template, code: "OTHER" }, token),
            expected,
          );
          await read(
            post(
              units(a) + "/batch",
              { template, codes: ["002"], preview: false },
              token,
            ),
            expected,
          );
          await read(
            patch(unit(first.id), first, { name: "Edit" }, token),
            expected,
          );
          await read(state(unit(first.id), first, "INACTIVE", token), expected);
          await read(
            state(prop(a), await get(prop(a)), "INACTIVE", token),
            expected,
          );
        }
        for (const extra of [
          { code: " " },
          { floor: 0.2 },
          { bedroomCount: -1 },
          { area: "-2" },
          { propertyId: b },
          { operationalStatus: "READY" },
        ])
          await read(post(units(a), { ...template, code: "T", ...extra }), 400);
      },
    );
    await t.test(
      "Concurrent creation and stale updates are atomic",
      async () => {
        const results = await Promise.all(
          ["x01", " X01"].map((code) => post(units(a), { ...template, code })),
        );
        assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
        const writes = await Promise.all(
          ["A", "B"].map((name) => patch(unit(first.id), first, { name })),
        );
        assert.deepEqual(writes.map((r) => r.status).sort(), [200, 409]);
        const current = await get(unit(first.id));
        const saved = await read(
          patch(unit(first.id), current, {
            code: " 009 ",
            name: "Phòng sân",
            suggestedDeposit: null,
          }),
        );
        assert.equal(saved.suggestedDeposit, null);
        assert.equal((await get(units(a) + "?q=009")).total, 1);
        await read(state(unit(first.id), first, "INACTIVE"), 409);
      },
    );
    await t.test(
      "Batch reports all bad rows and rechecks after preview",
      async () => {
        const batch = (codes, preview) =>
          post(units(a) + "/batch", { template, codes, preview });
        const bad = ["009", " A03 ", "a03", "", "GOOD"];
        const p = await read(batch(bad, true), 201);
        assert.deepEqual(
          p.rows.map((r) => !!r.error),
          [true, true, true, true, false],
        );
        await read(batch(bad, false), 409);
        const codes = ["GOOD", "NEW"];
        assert.equal((await read(batch(codes, true), 201)).created, 0);
        await newRoom(a, "NEW");
        await read(batch(codes, false), 409);
        assert.equal((await get(units(a) + "?q=GOOD")).total, 0);
        const all = Array.from(
          { length: 50 },
          (_, i) => "B" + String(i).padStart(3, "0"),
        );
        await read(batch([...all, "EXTRA"], false), 400);
        await read(
          post(units(a) + "/batch", {
            codes: all,
            preview: false,
            template: { ...template, roomShareAsUnit: [] },
          }),
          400,
        );
        assert.equal((await read(batch(all, false), 201)).created, 50);
        const page = await get(units(a) + "?q=B0&limit=10&page=5");
        assert.equal(page.total, 50);
        assert.equal(page.items.length, 10);
        assert.ok(
          page.items.every(
            (o) =>
              !o.occupied &&
              !o.published &&
              !o.codeLocked &&
              o.area === template.area,
          ),
        );
        assert.equal(
          await db.auditLog.count({ where: { action: "UNIT_BATCH_CREATE" } }),
          1,
        );
      },
    );
    await t.test(
      "Archived codes stay reserved and restore is explicit",
      async () => {
        const p = prop(b),
          o = (await get(units(b))).items[0],
          u = unit(o.id);
        await read(state(p, await get(p), "ARCHIVED"), 409);
        const archived = await read(state(u, o, "ARCHIVED"));
        await read(post(units(b), { ...template, code: "00a" }), 409);
        assert.equal((await get(units(b) + "?status=ARCHIVED")).total, 1);
        assert.equal((await get(p)).unitCount, 0);
        await read(patch(u, archived, { name: "No" }), 409);
        const parent = await read(state(p, await get(p), "ARCHIVED"));
        await read(state(u, archived, "INACTIVE"), 409);
        await read(state(p, parent, "ACTIVE"), 409);
        const inactive = await read(state(p, parent, "INACTIVE"));
        await read(post(units(b), { ...template, code: "NEW" }), 409);
        await read(state(u, archived, "READY"), 409);
        const restored = await read(state(u, archived, "INACTIVE"));
        await read(state(u, restored, "READY"), 409);
        await read(state(p, inactive, "ACTIVE"), 409);
        await read(state(p, await get(p), "ACTIVE"));
        assert.equal((await read(state(u, restored, "READY"))).status, "READY");
      },
    );
    await t.test(
      "WHOLE pair archives together and shared edits bump versions",
      async () => {
        const id = await make({
            type: "WHOLE_HOUSE",
            house: { area: "55", maxOccupants: 3, suggestedRent: "7000000" },
          }),
          p = prop(id);
        const room = (await get(units(id))).items[0],
          u = unit(room.id);
        assert.ok(room.codeLocked);
        await read(post(units(id), { ...template, code: "1" }), 409);
        await read(patch(u, room, { code: "OTHER" }), 409);
        await read(state(u, room, "ARCHIVED"), 409);
        const old = await get(p);
        const saved = await read(patch(u, room, { area: "57" }));
        await read(patch(p, old, { name: "Conflict" }), 409);
        const current = await get(p);
        assert.equal(current.house.area, "57");
        const changed = await read(
          patch(p, current, { house: { ...current.house, area: "60" } }),
        );
        await read(patch(u, saved, { area: "55" }), 409);
        const archived = await read(state(p, changed, "ARCHIVED"));
        assert.equal((await get(u)).status, "ARCHIVED");
        await read(state(p, archived, "INACTIVE"));
        assert.equal((await get(u)).status, "INACTIVE");
      },
    );
    await t.test(
      "Published listings block maintenance and archival, old listings lock codes",
      async () => {
        const id = await make(),
          o = await newRoom(id, "P7"),
          u = unit(o.id);
        const listing = await db.roomShare.create({
          data: {
            slug: "test-listing",
            description: "Fixture",
            title: "Test",
            unitId: o.id,
            askingRent: 1,
            status: "PUBLISHED",
            availableFrom: new Date(),
            createdById: owner.id,
          },
        });
        assert.equal((await get(u)).published, false);
        await db.roomShare.update({
          where: { id: listing.id },
          data: { slug: "share-" + listing.id },
        });
        assert.ok((await get(u)).published);
        for (const status of ["MAINTENANCE", "ARCHIVED", "INACTIVE"])
          await read(state(u, o, status), 409);
        await read(state(prop(id), await get(prop(id)), "INACTIVE"), 409);
        await db.roomShare.update({
          where: { id: listing.id },
          data: { status: "CLOSED" },
        });
        await read(patch(u, o, { code: "Q7" }), 409);
        await read(patch(u, o, { name: "Tên mới" }));
      },
    );
    await t.test(
      "Scheduled and active leases survive maintenance and protect capacity",
      async () => {
        const id = await make(),
          o = await newRoom(id, "LEASE"),
          u = unit(o.id),
          p = prop(id);
        const date = new Date(Date.UTC(2099, 1, 1));
        const c = await db.contract.create({
          data: {
            createdById: owner.id,
            unitId: o.id,
            code: "C1",
            startDate: date,
            status: "SCHEDULED",
            depositRequired: 0,
            rentTiming: "PREPAID",
            paymentDueDay: 5,
            rentProration: "ACTUAL_DAYS",
            unitSnapshot: {},
            landlordSnapshot: {},
          },
        });
        for (let i = 0; i < 2; i++) {
          const person = await db.resident.create({
            data: { ownerId: owner.id, fullName: "Test" },
          });
          await db.contractMember.create({
            data: { residentId: person.id, contractId: c.id, moveInDate: date },
          });
        }
        for (const fields of [{ code: "NEW" }, { maxOccupants: 1 }])
          await read(patch(u, o, fields), 409);
        await read(state(p, await get(p), "INACTIVE"), 409);
        await read(state(u, o, "ARCHIVED"), 409);
        assert.equal((await get(units(id) + "?occupancy=SCHEDULED")).total, 1);
        const m = await read(state(u, o, "MAINTENANCE"));
        assert.ok(m.scheduled && !m.occupied);
        await db.contract.update({
          where: { id: c.id },
          data: { status: "ACTIVE" },
        });
        await read(state(u, m, "INACTIVE"), 409);
        const r = await read(state(u, m, "READY"));
        assert.ok(r.occupied);
        assert.ok((await read(state(u, r, "MAINTENANCE"))).occupied);
        assert.equal((await get(units(id) + "?occupancy=VACANT")).total, 0);
      },
    );
  },
);
