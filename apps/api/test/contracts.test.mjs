import test from "node:test";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { adminFixture } from "./admin-fixture.mjs";
import { SMTPServer } from "smtp-server";
import { simpleParser } from "mailparser";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { samplePhotos } from "../../../scripts/sample-photos.mjs";

test("Phase 6B/6C/7A · contracts", { timeout: 90000 }, async (t) => {
  const mail = [];
  const smtp = new SMTPServer({
    disabledCommands: ["AUTH", "STARTTLS"],
    authOptional: true,
    onData(stream, session, done) {
      simpleParser(stream).then(({ text }) => {
        if (text.includes("#token=")) mail.push(text);
        done();
      }, done);
    },
  });
  await new Promise((resolve) => smtp.listen(0, "127.0.0.1", resolve));
  t.after(() => smtp.close());
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  server.close();
  const mediaDir = await mkdtemp(join(tmpdir(), "rental-journey-"));
  t.after(() => rm(mediaDir, { recursive: true, force: true }));
  const { db, api, origin, bootstrap, password, owner, user, pending, closed } =
    await adminFixture(t, port, {
      mediaDir,
      smtpPort: smtp.server.address().port,
    });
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
    call(path, token, "PUT", {
      ...data,
      updatedAt: draft.updatedAt,
      ...input,
    });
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
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date());
  const day = new Date(+new Date(today) - 86400000).toISOString().slice(0, 10);
  const tomorrow = new Date(+new Date(today) + 86400000)
    .toISOString()
    .slice(0, 10);
  const post = (url, data, token = mine) => call(url, token, "POST", data);
  await db.user.update({
    where: { id: closed.id },
    data: { status: "ACTIVE" },
  });
  const roommate = await login(closed);
  await db.resident.update({
    where: { id: a.id },
    data: { email: user.email },
  });
  await db.resident.update({
    where: { id: b.id },
    data: { email: closed.email },
  });
  const input = {
    startDate: day,
    endDate: null,
    members: [
      member(a, day, tomorrow, "PRIMARY"),
      member(b, day, tomorrow),
      member(b, tomorrow, null, "PRIMARY"),
    ],
  };
  const catalog = "/properties/" + property.id + "/services";
  const roomCatalog = catalog + "?unitId=" + unit.id;
  const wifi = {
    ...water,
    category: "INTERNET",
    name: "Internet",
    unitLabel: "phòng",
    unitPrice: "80000",
    billingMethod: "FIXED",
    prorationPolicy: "ACTUAL_DAYS",
  };
  const base = { ...wifi, isActive: true };
  const { id: serviceId } = await read(post(catalog, base), 201);
  const servicePath = catalog + "/" + serviceId;
  const roomPath = servicePath + "/units/" + unit.id;
  const config = async () => (await read(call(roomCatalog, mine)))[0];
  const put = (path, data) => call(path, mine, "PUT", data);
  await t.test(
    "7A · catalog isolation, override, reset, disable and stale configuration",
    async () => {
      await read(call(catalog, other), 404);
      await read(call(catalog, admin), 403);
      await read(post(catalog, base), 409);
      const { updatedAt } = await config();
      const off = { updatedAt, mode: "OFF", settings: null };
      await read(put(roomPath, off));
      assert.equal((await config()).effective, null);
      await read(put(roomPath, off), 409);
      await read(create({ ...input, fees: [{ ...wifi, serviceId }] }), 409);
      await read(
        put(roomPath, {
          ...off,
          mode: "INHERIT",
          updatedAt: (await config()).updatedAt,
        }),
      );
      assert.deepEqual((await config()).effective, wifi);
      await read(
        put(roomPath, {
          updatedAt: (await config()).updatedAt,
          mode: "CUSTOM",
          settings: {
            unitPrice: "60000",
            quantity: null,
            prorationPolicy: wifi.prorationPolicy,
            billingTiming: wifi.billingTiming,
          },
        }),
      );
      assert.equal((await config()).effective.unitPrice, "60000");
      assert.equal(
        (await read(call(catalog, mine)))[0].effective.unitPrice,
        "80000",
      );
      await read(
        create({ ...input, fees: [{ ...wifi, serviceId: unit.id }] }),
        409,
      );
    },
  );
  const d = await read(
    create({
      ...input,
      depositRequired: "3000000",
      fees: [water, { ...(await config()).effective, serviceId }],
    }),
    201,
  );
  const url = "/leases/" + d.id,
    establish = (draft, token = mine) =>
      post(
        "/leases/" + draft.id + "/establish",
        { updatedAt: draft.updatedAt },
        token,
      );
  let lease;
  await t.test(
    "14F · search, viewing, concurrent signing, automatic delisting and immutable lease",
    async () => {
      await read(establish(d, other), 404);
      await read(call(url + "/deposits", mine), 404);
      await read(establish(d, admin), 403);
      const photos = await samplePhotos(db, unit.id, owner.id, mediaDir);
      await read(
        post("/owner/listings/" + unit.id, {
          action: "PUBLISH",
          current: null,
          title: "Phòng A01",
          description: "Gần trường",
          askingRent: "3000000",
          askingDeposit: "3000000",
          availableFrom: today,
          photos,
        }),
      );
      const search = () =>
        read(call("/market?province=01&ward=00004&maxRent=3000000&people=2"));
      const page = await search();
      assert.equal(page.total, 1);
      const { slug } = page.items[0];
      const detail = "/market/" + slug;
      assert.deepEqual((await read(call(detail))).photos, [0, 1, 2]);
      const cover = await call(detail + "/cover");
      assert.equal(cover.headers.get("content-type"), "image/webp");
      assert.ok((await cover.arrayBuffer()).byteLength > 0);
      await db.user.update({
        where: { id: user.id },
        data: { phone: "0901234567" },
      });
      const viewing = "/appointments/" + slug;
      const appointment = {
        startAt: new Date(tomorrow + "T15:00:00+07:00").toISOString(),
      };
      await read(post(viewing, appointment, other), 201);
      const [visit] = (
        await read(call("/owner/appointments?status=PENDING", mine))
      ).items;
      const confirm = (token) =>
        call("/owner/appointments/" + visit.id, token, "PATCH", {
          action: "CONFIRM",
          updatedAt: visit.updatedAt,
        });
      await read(confirm(other), 404);
      assert.equal((await read(confirm(mine))).status, "CONFIRMED");
      const res = await Promise.all([establish(d), establish(d)]);
      assert.deepEqual(res.map((r) => r.status).sort(), [200, 409]);
      lease = await read(res.find((r) => r.ok));
      assert.equal(lease.status, "SCHEDULED");
      assert.equal((await db.listing.findFirst()).status, "RENTED");
      assert.equal((await search()).total, 0);
      await read(call(detail), 404);
      assert.equal((await call(detail + "/cover")).status, 404);
      assert.equal((await post(viewing, appointment, other)).status, 404);
      assert.equal(
        (await db.appointment.findUniqueOrThrow({ where: { id: visit.id } }))
          .status,
        "CANCELLED",
      );
      assert.equal(
        await db.notification.count({
          where: {
            type: "APPOINTMENT",
            deduplicationKey: { startsWith: visit.id + ":RENTED:" },
          },
        }),
        2,
      );
      assert.ok(
        (await db.contractService.findFirst({ where: { contractId: d.id } }))
          .serviceId,
      );
      assert.ok(
        (
          await db.contractRentPeriod.findFirst({
            where: { contractId: d.id },
          })
        ).confirmedAt,
      );
      await read(establish(await read(create(input), 201)), 409);
      assert.deepEqual(await read(call("/leases", other)), []);
      await db.resident.update({
        where: { id: a.id },
        data: { fullName: "Changed" },
      });
      assert.equal(
        (await read(call("/leases", mine)))[0].members.find(
          (m) => m.email === user.email,
        ).fullName,
        "An",
      );
    },
  );
  const deposits = url + "/deposits";
  await t.test(
    "9A scheduled deposit, owner boundaries, replay, concurrency, reversal and audit",
    async () => {
      const initial = await read(call(deposits, mine));
      assert.equal(initial.missing, "3000000");
      await read(call(deposits, admin), 403);
      await read(call(deposits, other), 404);
      const receipt = {
        key: randomUUID(),
        method: "CASH",
        action: "RECEIVE",
        revision: 0,
        amount: "1000000",
      };
      const send = (body) => post(deposits, body);
      await read(post(deposits, receipt, other), 404);
      await read(send({ ...receipt, amount: "0" }), 400);
      await read(send({ ...receipt, amount: "3000001" }), 409);
      const first = await read(send(receipt));
      assert.equal(first.balance, "1000000");
      assert.equal(first.entries[0].type, "RECEIVED");
      assert.deepEqual(await read(send(receipt)), first);
      await read(send({ ...receipt, amount: "1" }), 409);
      const extra = {
        ...receipt,
        revision: 1,
        method: "BANK_TRANSFER",
        reference: "tx-2",
        amount: "2000000",
      };
      const attempt = () => send({ ...extra, key: randomUUID() });
      const replies = await Promise.all([attempt(), attempt()]);
      assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409]);
      const full = await read(replies.find((r) => r.ok));
      assert.equal(full.missing, "0");
      const target = full.entries.find((e) => e.type === "ADDITIONAL");
      assert.equal(target.reference, "TX-2");
      const reverse = {
        action: "REVERSE",
        revision: 2,
        key: randomUUID(),
        target: target.id,
        reason: "Sai số tiền",
      };
      await read(send({ ...reverse, reason: " " }), 400);
      await read(send({ ...reverse, target: randomUUID() }), 409);
      const partial = await read(send(reverse));
      assert.equal(partial.balance, "1000000");
      assert.equal(partial.received, "1000000");
      assert.equal(partial.missing, "2000000");
      assert.equal(
        partial.entries.find((e) => e.id === target.id).reversed,
        true,
      );
      assert.deepEqual(await read(send(reverse)), partial);
      await read(send({ ...reverse, key: randomUUID(), revision: 3 }), 409);
      await read(
        send({
          ...reverse,
          key: randomUUID(),
          revision: 3,
          target: reverse.key,
        }),
        409,
      );
      assert.equal(
        await db.auditLog.count({
          where: {
            entityType: "DepositTransaction",
            entityId: { in: partial.entries.map((e) => e.id) },
          },
        }),
        3,
      );
      assert.equal(await db.payment.count(), 0);
    },
  );
  const memberPath = (m) => url + "/members/" + m.id;
  const send = async (m) => {
    const result = await read(
      post(memberPath(m) + "/invite", { email: m.email }),
    );
    assert.ok(
      Math.abs(Date.parse(result.expiresAt) - Date.now() - 72 * 3600000) <
        60000,
    );
    return { token: mail.at(-1).match(/#token=([\w-]+)/)[1] };
  };
  const accept = (data, token = other) => post("/tenancy/accept", data, token);
  await t.test(
    "Revocation, expiry, wrong account, reissue and concurrent acceptance",
    async () => {
      const rep = lease.members.find((m) => m.email === user.email);
      const changed = await send(rep);
      const profilePath = "/residents/" + a.id;
      for (const email of [null, user.email]) {
        const { updatedAt } = await read(call(profilePath, mine));
        await read(call(profilePath, mine, "PATCH", { updatedAt, email }));
      }
      await read(accept(changed), 404);
      const first = await send(rep);
      await read(post(memberPath(rep) + "/revoke", {}));
      await read(accept(first), 404);
      const expired = await send(rep);
      await db.residentInvitation.updateMany({
        where: { status: "PENDING" },
        data: { expiresAt: new Date(0) },
      });
      await read(accept(expired), 404);
      const old = await send(rep),
        valid = await send(rep);
      await read(accept(old), 404);
      await read(accept(valid, roommate), 404);
      assert.equal(
        (await read(post("/tenancy/preview", valid, other))).housemates.length,
        0,
      );
      const res = await Promise.all([accept(valid), accept(valid)]);
      assert.deepEqual(res.map((r) => r.status).sort(), [200, 404]);
      assert.deepEqual(await read(call("/tenancy", other)), []);
      assert.equal(
        (await db.resident.findUnique({ where: { id: a.id } })).userId,
        user.id,
      );
    },
  );
  await t.test(
    "Overdue previous tenant, handover, role boundaries and rejection",
    async () => {
      const old = await db.contract.create({
        data: {
          code: "OLD",
          unitId: unit.id,
          status: "ACTIVE",
          startDate: new Date("2020-01-01"),
          endDate: new Date(day),
          unitSnapshot: {},
          landlordSnapshot: {},
          depositRequired: 0,
          rentTiming: "PREPAID",
          paymentDueDay: 5,
          rentProration: "ACTUAL_DAYS",
          createdById: owner.id,
        },
      });
      const move = (actualMoveInDate) =>
        post(url + "/move-in", {
          updatedAt: lease.updatedAt,
          actualMoveInDate,
        });
      await read(move(tomorrow), 409);
      await read(move(day), 409);
      await db.contract.update({
        where: { id: old.id },
        data: { status: "ENDED", actualMoveOutDate: new Date(day) },
      });
      await read(move(day));
      const [active] = await read(call("/tenancy", other));
      const topped = await read(
        post(deposits, {
          action: "RECEIVE",
          revision: 3,
          key: randomUUID(),
          method: "CASH",
          amount: "2000000",
        }),
      );
      assert.equal(topped.balance, "3000000");
      assert.equal(topped.missing, "0");
      assert.equal(active.housemates.length, 1);
      assert.equal(active.housemates[0].fullName, "Bình");
      assert.ok(!JSON.stringify(active).includes(closed.email));
      const guest = lease.members.find((m) => m.role === "MEMBER");
      const declined = await send(guest);
      await read(post("/tenancy/reject", declined, roommate));
      await read(accept(declined, roommate), 404);
      await read(accept(await send(guest), roommate));
      const [self] = await read(call("/tenancy", roommate));
      assert.equal(self.self.role, "MEMBER");
      assert.deepEqual(self.housemates, []);
      assert.ok(!JSON.stringify(self).includes(user.email));
    },
  );
  await t.test(
    "7A · contract price versions, isolation, concurrency and missing reading",
    async () => {
      await read(
        put(servicePath, {
          ...base,
          updatedAt: (await config()).updatedAt,
          unitPrice: "99000",
        }),
      );
      const [active] = await read(call("/leases", mine));
      const fee = active.fees.find((f) => f.category === "INTERNET");
      assert.equal(fee.unitPrice, "60000");
      assert.equal(
        (await db.contractService.findUnique({ where: { id: fee.id } }))
          .serviceId,
        serviceId,
      );
      const rate = (f, from = tomorrow, actor = mine) =>
        post(
          url + "/fees/" + f.id + "/rates",
          {
            updatedAt: active.updatedAt,
            effectiveFrom: from,
            unitPrice: "70000",
            reason: "Test",
          },
          actor,
        );
      await read(rate(fee, tomorrow, other), 404);
      await read(rate(fee, day), 409);
      const midMonth = tomorrow.endsWith("-01")
        ? tomorrow.slice(0, 8) + "02"
        : tomorrow;
      await read(
        rate(
          active.fees.find((f) => f.category === "WATER"),
          midMonth,
        ),
        409,
      );
      const results = await Promise.all([rate(fee), rate(fee)]);
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
      const [tenant] = await read(call("/tenancy", other));
      assert.deepEqual(
        tenant.fees
          .filter((f) => f.category === "INTERNET")
          .map((f) => [f.unitPrice, f.effectiveFrom, f.effectiveTo]),
        [
          ["60000", day, tomorrow],
          ["70000", tomorrow, null],
        ],
      );
      assert.equal((await read(call(catalog, mine))).length, 1);
    },
  );
  await t.test(
    "7A · metered rate at the approved local-day boundary",
    async () => {
      const [active] = await read(call("/leases", mine));
      const water = active.fees.find((f) => f.category === "WATER");
      const change = () =>
        post(url + "/fees/" + water.id + "/rates", {
          updatedAt: active.updatedAt,
          effectiveFrom: today,
          unitPrice: "17600.0001",
          reason: "Test",
        });
      if (!today.endsWith("-01")) {
        const meter = await db.meter.create({
          data: {
            unitId: unit.id,
            type: "WATER",
            installedAt: new Date(day),
            initialValue: 0,
          },
        });
        const reading = await db.meterReading.create({
          data: {
            meterId: meter.id,
            contractId: d.id,
            readingType: "RATE_CHANGE",
            readingAt: new Date(today + "T00:00:00+07:00"),
            submittedValue: 20,
            submittedById: owner.id,
            source: "LANDLORD",
          },
        });
        await read(change(), 409);
        await db.meterReading.update({
          where: { id: reading.id },
          data: {
            approvedAt: new Date(),
            approvedById: owner.id,
            approvedValue: 20,
            status: "APPROVED",
          },
        });
      }
      await read(change(), 201);
      const [after] = await read(call("/tenancy", other));
      assert.deepEqual(
        after.fees
          .filter((f) => f.category === "WATER")
          .map((f) => [f.unitPrice, f.effectiveTo]),
        [
          ["15000.0001", today],
          ["17600.0001", null],
        ],
      );
    },
  );
  await t.test(
    "9B linked renewal, stale balances, atomic transfer, surplus and shortfall",
    async () => {
      for (const mode of ["KEEP", "CASH", "SHORT"]) {
        const room = await db.unit.create({
          data: {
            propertyId: property.id,
            code: "REN" + mode,
            area: 22,
            maxOccupants: 2,
            suggestedRent: 3000000,
            suggestedDeposit: 1000000,
          },
        });
        const prior = await db.contract.create({
          data: {
            unitId: room.id,
            code: "OLD" + mode,
            createdById: owner.id,
            startDate: new Date(day),
            actualMoveInDate: new Date(day),
            endDate: new Date(today),
            status: "ACTIVE",
            rentTiming: "PREPAID",
            rentProration: "ACTUAL_DAYS",
            paymentDueDay: 5,
            depositRequired: 1000000,
            unitSnapshot: {
              propertyName: "Test",
              unitCode: room.code,
              address: "Test",
            },
            landlordSnapshot: { fullName: "Owner" },
          },
        });
        await db.contractRentPeriod.create({
          data: {
            contractId: prior.id,
            monthlyRent: 3000000,
            effectiveFrom: new Date(day),
            effectiveTo: new Date(today),
            confirmedAt: new Date(),
          },
        });
        await db.contractMember.create({
          data: {
            contractId: prior.id,
            residentId: b.id,
            role: "PRIMARY",
            moveInDate: new Date(day),
            moveOutDate: new Date(today),
            residentSnapshot: { fullName: "Test" },
          },
        });
        await db.contractService.create({
          data: {
            contractId: prior.id,
            effectiveFrom: new Date(day),
            effectiveTo: new Date(today),
            category: "INTERNET",
            name: "Wifi",
            billingMethod: "FIXED",
            billingTiming: "PREPAID",
            prorationPolicy: "ACTUAL_DAYS",
            unitLabel: "tháng",
            unitPrice: 50000,
          },
        });
        if (mode === "SHORT")
          await db.contractService.create({
            data: {
              ...water,
              contractId: prior.id,
              effectiveFrom: new Date(day),
              effectiveTo: new Date(today),
            },
          });
        const base = "/leases/" + prior.id;
        await read(
          post(base + "/deposits", {
            action: "RECEIVE",
            amount: "1000000",
            key: randomUUID(),
            method: "CASH",
            revision: 0,
          }),
        );
        const renew = (actor = mine) =>
          post(
            base + "/renew",
            { endDate: null, updatedAt: prior.updatedAt.toISOString() },
            actor,
          );
        await read(renew(other), 404);
        const draft = await read(renew());
        await read(renew(), 409);
        assert.equal(draft.startDate, today);
        assert.equal(draft.members[0].residentId, b.id);
        assert.ok(draft.fees.some((f) => f.name === "Wifi"));
        const depositRequired = mode === "SHORT" ? "1200000" : "750000";
        const edit = {
          ...data,
          unitId: room.id,
          startDate: today,
          endDate: null,
          monthlyRent: "3200000",
          depositRequired,
          members: draft.members,
          fees: draft.fees,
          updatedAt: draft.updatedAt,
        };
        const changed = await read(
          call("/contracts/" + draft.id, mine, "PUT", edit),
        );
        const next = await read(establish(changed));
        assert.equal(next.previousContractId, prior.id);
        assert.equal(next.monthlyRent, "3200000");
        const path = "/leases/" + draft.id;
        const { balance, missing } = await read(call(path + "/carry", mine));
        const move = (carry) =>
          post(path + "/move-in", {
            actualMoveInDate: today,
            updatedAt: next.updatedAt,
            carry,
          });
        await read(move({ balance: "0", missing }), 409);
        if (mode !== "SHORT") await read(move({ balance, missing }), 409);
        assert.equal(
          (await db.contract.findUnique({ where: { id: prior.id } })).status,
          "ACTIVE",
        );
        const carry = {
          balance,
          missing,
          ...(mode === "SHORT"
            ? {}
            : { surplus: mode, agreement: "Đã đối chiếu" }),
        };
        if (mode === "SHORT") {
          await read(move(carry), 409);
          const meter = await db.meter.create({
            data: {
              unitId: room.id,
              type: "WATER",
              installedAt: new Date(day),
              initialValue: 0,
            },
          });
          await db.meterReading.create({
            data: {
              meterId: meter.id,
              contractId: prior.id,
              readingType: "MOVE_OUT",
              readingAt: new Date(today + "T00:00:00+07:00"),
              submittedValue: 50,
              approvedValue: 50,
              status: "APPROVED",
              submittedById: owner.id,
              approvedById: owner.id,
              approvedAt: new Date(),
              source: "LANDLORD",
            },
          });
        }
        const results = await Promise.all([move(carry), move(carry)]);
        if (mode === "SHORT")
          assert.equal(
            await db.meterReading.count({
              where: {
                contractId: draft.id,
                readingType: "MOVE_IN",
                approvedValue: 50,
              },
            }),
            1,
          );
        assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
        const book = await read(call(path + "/deposits", mine));
        assert.equal(book.balance, mode === "CASH" ? "750000" : "1000000");
        assert.equal(book.missing, mode === "SHORT" ? "200000" : "0");
        const pair = await db.depositTransaction.findMany({
          where: {
            contractId: { in: [prior.id, draft.id] },
            transferKey: { not: null },
          },
        });
        assert.equal(pair.length, 2);
        assert.equal(pair[0].transferKey, pair[1].transferKey);
        assert.ok(pair[0].amount.equals(pair[1].amount));
        assert.equal(
          await db.depositTransaction.count({
            where: { contractId: prior.id, type: "REFUNDED" },
          }),
          mode === "CASH" ? 1 : 0,
        );
        assert.equal(
          (await db.contract.findUnique({ where: { id: prior.id } })).status,
          "ENDED",
        );
      }
    },
  );
  await t.test(
    "9C notice permissions, cancellation, versioning, meter checks and physical return",
    async (checkout) => {
      const path = url + "/checkout";
      const current = async () =>
        (await read(call("/leases", mine))).find((x) => x.id === d.id);
      const submit = async (action, fields, token = mine, updatedAt) =>
        post(
          path,
          {
            action,
            updatedAt: updatedAt ?? (await current()).updatedAt,
            ...fields,
          },
          token,
        );
      const original = await current();
      await read(submit("REQUEST", { date: today }, roommate), 404);
      await read(submit("REQUEST", { date: today }, admin), 403);
      await read(submit("REQUEST", { date: day }, other), 409);
      await read(submit("REQUEST", { date: today }, other));
      assert.deepEqual((await current()).checkout, {
        date: today,
        confirmed: false,
      });
      await read(
        submit("CONFIRM", { date: today }, mine, original.updatedAt),
        409,
      );
      await read(submit("CONFIRM", { date: today }, other), 404);
      await read(submit("CANCEL", { reason: "Đổi lịch" }, other));
      assert.equal((await current()).checkout, null);
      await read(submit("CONFIRM", { date: tomorrow }));
      const report = {
        reason: "Kết thúc thuê",
        inspection: "Đã giao chìa khóa",
      };
      await read(submit("HANDOVER", report), 409);
      await read(submit("CANCEL", { reason: "Rút" }, other), 409);
      await read(submit("CANCEL", { reason: "Đổi ngày" }));
      await read(submit("REQUEST", { date: today }, other));
      await read(submit("CONFIRM", { date: today }));
      assert.equal((await current()).status, "ACTIVE");
      const next = await db.contract.create({
        data: {
          code: "NEXT-9C",
          unitId: unit.id,
          startDate: new Date(today),
          status: "SCHEDULED",
          createdById: owner.id,
          unitSnapshot: {},
          landlordSnapshot: {},
          depositRequired: 0,
          paymentDueDay: 5,
          rentTiming: "PREPAID",
          rentProration: "ACTUAL_DAYS",
        },
      });
      await read(
        post(path, {
          action: "CANCEL",
          reason: "Trùng",
          updatedAt: (
            await db.contract.findUnique({ where: { id: d.id } })
          ).updatedAt.toISOString(),
        }),
        409,
      );
      await db.contract.update({
        where: { id: next.id },
        data: { status: "CANCELLED" },
      });
      await read(submit("HANDOVER", report), 409);
      let meter = await db.meter.findFirst({
        where: { unitId: unit.id, type: "WATER" },
      });
      if (!meter)
        meter = await db.meter.create({
          data: {
            unitId: unit.id,
            type: "WATER",
            installedAt: new Date(day),
            initialValue: 0,
          },
        });
      await db.meterReading.create({
        data: {
          contractId: d.id,
          meterId: meter.id,
          readingType: "MOVE_OUT",
          readingAt: new Date(),
          submittedValue: 30,
          approvedValue: 30,
          source: "LANDLORD",
          status: "APPROVED",
          submittedById: owner.id,
          approvedById: owner.id,
          approvedAt: new Date(),
        },
      });
      const stamp = (await current()).updatedAt;
      const finish = () => submit("HANDOVER", report, mine, stamp);
      await checkout.test(
        "14D · open repair blocks handover until owner takes responsibility",
        async () => {
          // Hold the same lock as a resident submitting a repair while handover starts.
          const { ticket, concurrent } = await db.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM "Contract" WHERE id=${d.id}::uuid FOR UPDATE`;
            const concurrent = finish();
            const ticket = await tx.maintenanceRequest.create({
              data: {
                contractId: d.id,
                reportedById: user.id,
                title: "Sửa khóa",
                description: "Kẹt",
                category: "OTHER",
                location: "UNIT",
              },
            });
            return { ticket, concurrent };
          });
          await read(concurrent, 409);
          const url = "/maintenance/" + ticket.id;
          const input = {
            action: "TAKE_OVER",
            reason: "Chủ trọ xử lý sau khi nhận lại phòng",
            updatedAt: ticket.updatedAt.toISOString(),
          };
          const take = (token = mine, data = input) =>
            call(url, token, "PATCH", data);
          await read(take(other), 404);
          await read(take(mine, { ...input, reason: " " }), 400);
          const results = await Promise.all([take(), take()]);
          assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
          const after = (await read(call("/maintenance", mine))).find(
            (r) => r.id === ticket.id,
          );
          assert.equal(after.status, "OPEN");
          assert.equal(after.takenOver, true);
          assert.equal(after.blocksHandover, false);
          assert.equal(after.canTakeOver, false);
          const log = await db.auditLog.findFirstOrThrow({
            where: { entityId: ticket.id, action: "MAINTENANCE_TAKE_OVER" },
          });
          assert.equal(log.reason, input.reason);
          const disputed = await db.maintenanceRequest.create({
            data: {
              contractId: d.id,
              reportedById: user.id,
              title: "Trần nhà",
              description: "Nứt",
              category: "OTHER",
              location: "UNIT",
              status: "RESOLVED",
              resolvedAt: new Date(),
              totalCost: 90000,
              tenantCost: 20000,
              costStatus: "DISPUTED",
              responsibility: "DISPUTED",
            },
          });
          await read(finish(), 409);
          const accepted = await read(
            call("/maintenance/" + disputed.id, mine, "PATCH", {
              ...input,
              updatedAt: disputed.updatedAt.toISOString(),
            }),
          );
          await read(
            call(
              "/leases/" + d.id + "/maintenance/" + disputed.id + "/cost",
              mine,
              "PATCH",
              {
                action: "PROPOSE",
                updatedAt: accepted.updatedAt,
                totalCost: "90000",
                tenantCost: "20000",
                reason: "Thu lại",
              },
            ),
            409,
          );
          const cleared = await db.maintenanceRequest.findUniqueOrThrow({
            where: { id: disputed.id },
          });
          assert.equal(cleared.tenantCost.toFixed(), "0");
          assert.equal(cleared.costStatus, "NOT_REQUIRED");
          assert.equal(cleared.responsibility, "LANDLORD");
        },
      );
      const results = await Promise.all([finish(), finish()]);
      assert.equal(results.filter((r) => r.ok).length, 1);
      assert.ok(results.every((r) => [200, 404, 409].includes(r.status)));
      const [record] = await read(call("/handovers", mine));
      assert.equal(record.inspection, report.inspection);
      assert.equal(record.deposit, "3000000");
      assert.equal(record.status, "DRAFT");
      const ongoing = (await read(call("/maintenance", mine))).find(
        (r) => r.contractId === d.id && r.status === "OPEN",
      );
      let version = ongoing.updatedAt;
      for (const action of ["ACKNOWLEDGE", "START", "RESOLVE"]) {
        const result = await read(
          call("/maintenance/" + ongoing.id, mine, "PATCH", {
            action,
            updatedAt: version,
            ...(action === "RESOLVE" ? { note: "Đã sửa xong" } : {}),
          }),
        );
        version = result.updatedAt;
      }
      assert.equal(
        (
          await db.maintenanceRequest.findUniqueOrThrow({
            where: { id: ongoing.id },
          })
        ).status,
        "RESOLVED",
      );
      assert.equal(record.date, today);
      assert.deepEqual(await read(call("/handovers", other)), []);
      assert.deepEqual(await read(call("/tenancy", other)), []);
      assert.equal(await current(), undefined);
      assert.equal(
        await db.auditLog.count({
          where: { entityId: d.id, action: "MOVE_OUT_HANDOVER" },
        }),
        1,
      );
      assert.ok(
        await db.notification.count({
          where: { userId: owner.id, type: "MOVE_OUT" },
        }),
      );
    },
  );
  for (const paid of [true, false])
    await t.test(
      "9D · " + (paid ? "refund and dispute" : "partial offset and exception"),
      async (scenario) => {
        const start = new Date("2024-03-01"),
          last = new Date("2024-04-01"),
          end = new Date("2024-04-16");
        const resident = await db.resident.findFirstOrThrow({
          where: { ownerId: owner.id, userId: user.id },
        });
        const deposit = paid ? 3000000 : 700000;
        const contract = await db.contract.create({
          data: {
            code: "SET-" + paid,
            unitId: unit.id,
            startDate: start,
            actualMoveInDate: start,
            actualMoveOutDate: end,
            status: "TERMINATED",
            createdById: owner.id,
            unitSnapshot: {},
            landlordSnapshot: {},
            depositRequired: deposit,
            paymentDueDay: 5,
            rentTiming: "PREPAID",
            rentProration: "ACTUAL_DAYS",
          },
        });
        const contractId = contract.id;
        if (paid)
          await db.contractMember.create({
            data: {
              contractId,
              residentId: resident.id,
              role: "PRIMARY",
              moveInDate: start,
              confirmedById: user.id,
              confirmedAt: start,
              confirmationStatus: "CONFIRMED",
            },
          });
        const rate = await db.contractRentPeriod.create({
          data: {
            contractId,
            effectiveFrom: start,
            monthlyRent: 3000000,
            confirmedAt: start,
          },
        });
        await db.depositTransaction.create({
          data: {
            contractId,
            type: "RECEIVED",
            amount: deposit,
            transactionDate: start,
            recordedById: owner.id,
          },
        });
        await db.contractSettlement.create({
          data: {
            contractId,
            handoverDate: end,
            createdById: owner.id,
            handedOverAt: end,
            settlementSnapshot: {
              deposit: String(deposit),
              handedOverBy: owner.id,
            },
          },
        });
        const path = "/leases/" + contractId + "/settlement";
        const view = (token = mine) => read(call(path, token));
        const act = async (action, token = mine, extra = {}, expected = 200) =>
          read(
            post(
              path,
              { revision: (await view()).revision, action, ...extra },
              token,
            ),
            expected,
          );
        assert.equal((await view()).blockers.length, 2);
        await act("PROPOSE", mine, {}, 409);
        await read(call(path, other), 404);
        const bill = async (period, amount) =>
          db.invoice.create({
            data: {
              contractId,
              type: "PERIODIC",
              billingPeriod: period,
              dueDate: period,
              issueStatus: "ISSUED",
              issuedAt: period,
              createdById: owner.id,
              code: randomUUID(),
              payerSnapshot: { id: resident.id },
              propertySnapshot: {},
              subtotal: amount,
              discountTotal: 0,
              totalAmount: amount,
              ...(period === last
                ? {
                    invoiceItemAsInvoice: {
                      create: {
                        type: "RENT",
                        name: "Thuê",
                        rentPeriodId: rate.id,
                        periodStart: last,
                        periodEnd: new Date("2024-05-01"),
                        quantity: 1,
                        amount,
                        unitPrice: amount,
                      },
                    },
                  }
                : {}),
            },
          });
        const old = await bill(start, 300000),
          final = await bill(last, 3000000);
        const receipt = () =>
          db.payment.create({
            data: {
              contractId,
              confirmedById: owner.id,
              idempotencyKey: randomUUID(),
              code: randomUUID(),
              amount: 3000000,
              paidAt: last,
              type: "RECEIPT",
              method: "CASH",
              paymentAllocationAsPayment: {
                create: {
                  amount: 3000000,
                  invoiceId: final.id,
                  allocatedAt: last,
                  allocatedById: owner.id,
                },
              },
            },
          });
        const pendingClaim = await db.paymentClaim.create({
          data: {
            invoiceId: old.id,
            claimedAmount: 1000,
            submittedById: user.id,
          },
        });
        await act("PROPOSE", mine, {}, 409);
        await db.paymentClaim.update({
          where: { id: pendingClaim.id },
          data: {
            status: "REJECTED",
            reviewedById: owner.id,
            reviewedAt: new Date(),
            rejectionReason: "Kiểm thử",
          },
        });
        await act(
          "PROPOSE",
          mine,
          { cost: { amount: "3000001", reason: "Quá cọc", evidence: "BB" } },
          409,
        );
        const repair = paid
          ? await db.maintenanceRequest.create({
              data: {
                contractId,
                reportedById: user.id,
                title: "Vòi nước",
                description: "Bếp",
                category: "PLUMBING",
                location: "UNIT",
                status: "CLOSED",
                costStatus: "CONFIRMED",
                tenantCost: 120000,
                totalCost: 200000,
                costConfirmedById: user.id,
                costConfirmedAt: new Date(),
              },
            })
          : null;
        const exception = { reason: "Không liên hệ được", evidence: "BB-1" };
        if (paid) {
          await act("PROPOSE");
          const stale = await view(other);
          await receipt();
          await read(
            post(path, { action: "ACCEPT", revision: stale.revision }, other),
            409,
          );
          await act("PROPOSE");
          assert.ok(
            (await read(call("/tenancy/settlements", other))).includes(
              contractId,
            ),
          );
          await act("ACCEPT", mine, {}, 404);
          await act("DISPUTE", other, { reason: "Cần kiểm tra" });
          await act("FINALIZE", mine, {}, 409);
          await act("EXCEPTION", mine, exception, 409);
          await act("PROPOSE", mine, {
            cost: { amount: "200000", reason: "Khóa", evidence: "BB-2" },
          });
          await act("EXCEPTION", mine, exception, 409);
          await act("ACCEPT", other);
          await act("APPLY", mine, {}, 409);
        } else {
          await act("PROPOSE");
          await read(call(path, other), 404);
          await act("EXCEPTION", mine, exception);
        }
        const { revision, plan, stage } = await view();
        assert.equal(stage, "ACCEPTED");
        await act("FINALIZE", mine, {}, 409);
        assert.deepEqual(
          plan.bills.map((b) => b.offset),
          ["300000", paid ? "0" : "400000"],
        );
        assert.equal(plan.refund, paid ? "3880000" : "0");
        if (repair) assert.equal(plan.repairs[0].id, repair.id);
        assert.equal(plan.outstanding, paid ? "0" : "1100000");
        const apply = () =>
          post(path, {
            action: "APPLY",
            revision,
            ...(paid
              ? { refund: { method: "BANK_TRANSFER", reference: "GD-1" } }
              : {}),
          });
        const responses = await Promise.all([apply(), apply()]);
        assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
        assert.equal((await view()).stage, "APPLIED");
        await act("PROPOSE", mine, {}, 409);
        assert.equal(
          (
            await db.invoice.findUniqueOrThrow({ where: { id: final.id } })
          ).totalAmount.toFixed(),
          "3000000",
        );
        const debt = (await read(call("/debts", mine))).rows;
        assert.equal(debt.find((i) => i.id === old.id).payments.remaining, "0");
        assert.equal(
          debt.find((i) => i.id === final.id).payments.remaining,
          plan.outstanding,
        );
        if (repair) {
          assert.equal(
            await db.depositTransaction.count({
              where: {
                maintenanceRequestId: repair.id,
                type: "DEDUCTED",
                amount: 120000,
              },
            }),
            1,
          );
          assert.equal(
            (
              await db.maintenanceRequest.findUniqueOrThrow({
                where: { id: repair.id },
              })
            ).costStatus,
            "DEDUCTED_FROM_DEPOSIT",
          );
        }
        const beforeClose = await view();
        assert.equal(beforeClose.liquidation.debt, plan.outstanding);
        assert.equal(beforeClose.liquidation.balance, "0");
        assert.equal(beforeClose.liquidation.finalizedAt, null);
        if (!paid) {
          await act("FINALIZE", mine, {}, 409);
          const collect = (amount, reason) =>
            post("/invoices/" + final.id + "/receipts", {
              amount,
              reason,
              key: randomUUID(),
              method: "CASH",
            });
          await read(collect("1100000"), 409);
          await read(collect("1100001", "Thu nợ"), 409);
          const additional = await read(collect("1100000", "Thu nợ"));
          const locked = await db.payment.findUniqueOrThrow({
            where: { code: additional.code },
          });
          assert.equal(locked.note, "Thu nợ");
          await read(
            post("/payments/" + locked.id + "/reverse", { reason: "Sai" }),
            409,
          );
          assert.equal(
            (await read(call("/debts", mine))).rows.find(
              (i) => i.id === final.id,
            ).payments.remaining,
            "0",
          );
        }
        await scenario.test(
          "9E · only owner can close a settled lease once and both parties retain the record",
          async () => {
            if (paid) await act("FINALIZE", other, {}, 404);
            else
              await read(
                post(path, {
                  action: "FINALIZE",
                  revision: beforeClose.revision,
                }),
                409,
              );
            const extra = await db.depositTransaction.create({
              data: {
                contractId,
                recordedById: owner.id,
                amount: 1,
                type: "ADDITIONAL",
                transactionDate: new Date(),
              },
            });
            await act("FINALIZE", mine, {}, 409);
            await db.depositTransaction.create({
              data: {
                contractId,
                recordedById: owner.id,
                amount: 1,
                type: "REVERSAL",
                transactionDate: new Date(),
                reversalOfId: extra.id,
              },
            });
            const ready = await view();
            assert.equal(ready.liquidation.debt, "0");
            assert.deepEqual(ready.blockers, []);
            const close = () =>
              post(path, { action: "FINALIZE", revision: ready.revision });
            const done = await Promise.all([close(), close()]);
            assert.deepEqual(done.map((r) => r.status).sort(), [200, 409]);
            const record = await view();
            assert.ok(record.liquidation.finalizedAt);
            assert.equal(record.plan.outstanding, plan.outstanding);
            assert.equal(
              (await read(call("/handovers", mine))).find(
                (h) => h.id === contractId,
              ).finalizedAt,
              record.liquidation.finalizedAt,
            );
            if (paid)
              assert.deepEqual(
                (await view(other)).liquidation,
                record.liquidation,
              );
            else await read(call(path, other), 404);
            await act("FINALIZE", mine, {}, 409);
            await act("PROPOSE", mine, {}, 409);
            await read(
              post("/invoices/" + final.id + "/receipts", {
                amount: "1",
                key: randomUUID(),
                method: "CASH",
              }),
              409,
            );
            const row = await db.contractSettlement.findUniqueOrThrow({
              where: { contractId },
            });
            assert.equal(row.status, "COMPLETED");
            assert.equal(
              await db.auditLog.count({
                where: { entityId: row.id, action: "SETTLEMENT_FINALIZE" },
              }),
              1,
            );
            assert.deepEqual((await view()).liquidation, record.liquidation);
          },
        );
        assert.equal(
          await db.payment.count({ where: { contractId, type: "REFUND" } }),
          paid ? 1 : 0,
        );
        assert.equal(
          await db.depositTransaction.count({
            where: { contractId, type: "REFUNDED" },
          }),
          paid ? 1 : 0,
        );
      },
    );
});
