import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { adminFixture } from "./admin-fixture.mjs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import sharp from "sharp";
test("Phase 7B–7D · meters", { timeout: 90000 }, async (t) => {
  const mediaDir = await mkdtemp(join(tmpdir(), "meter-photos-"));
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
  const board = "/properties/" + property.id + "/readings";
  const period = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Ho_Chi_Minh",
  })
    .format(new Date())
    .slice(0, 7);
  const tenancy = "/tenancy/" + c.id + "/readings";
  const getBoard = (month = period) =>
    read(call(board + "?period=" + month, mine));
  const review = (entry, action, value, reason, actor = mine) =>
    call("/readings/" + entry.id + "/review", actor, "POST", {
      action,
      value,
      reason,
      updatedAt: entry.updatedAt,
    });
  const water = async () => (await getBoard()).find((r) => r.type === "WATER");
  await t.test(
    "7C · same property batch is atomic, approved versions are preserved",
    async () => {
      await db.contractService.create({
        data: {
          contractId: c.id,
          name: "Nước",
          category: "WATER",
          billingMethod: "METERED",
          unitPrice: "12000",
          unitLabel: "m³",
          prorationPolicy: "NOT_APPLICABLE",
          billingTiming: "POSTPAID",
          effectiveFrom: day,
        },
      });
      const m = (await sheet()).meters.find((m) => m.type === "WATER");
      await read(
        send(
          {
            kind: "MOVE_IN",
            value: "1",
            at: "2024-01-02T12:00:00+07:00",
            contractId: c.id,
            updatedAt: m.updatedAt,
          },
          "/" + m.id + "/marks",
        ),
        201,
      );
      const month = "2024-01";
      const items = (await getBoard(month)).map(
        ({ meterId, contractId, updatedAt, type }) => ({
          meterId,
          contractId,
          updatedAt,
          value: type === "WATER" ? "11" : "1240",
        }),
      );
      const batch = (items) =>
        call(board, mine, "POST", {
          period: month,
          at: "2024-01-03T18:00:00+07:00",
          items,
        });
      await read(batch([items[0], { ...items[1], value: "0" }]), 409);
      assert.equal(
        await db.meterReading.count({ where: { readingType: "PERIODIC" } }),
        0,
      );
      await read(batch(items), 201);
      await read(batch(items), 409);
      const old = (await getBoard(month)).find((r) => r.type === "WATER").entry;
      await read(review(old, "CORRECT", "10"), 400);
      const replacement = await read(
        review(old, "CORRECT", "10", "Kiểm tra lại"),
        201,
      );
      assert.equal(
        (await db.meterReading.findUnique({ where: { id: replacement.id } }))
          .supersedesId,
        old.id,
      );
      assert.equal(
        (await db.meterReading.findUnique({ where: { id: old.id } })).status,
        "SUPERSEDED",
      );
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
  await t.test(
    "7C · private photo, simultaneous submission, rejection, resubmission and adjustment",
    async () => {
      await read(call(tenancy, other), 404);
      const resident = await db.resident.create({
        data: { ownerId: owner.id, userId: user.id, fullName: "An" },
      });
      await db.contractMember.create({
        data: {
          residentId: resident.id,
          contractId: c.id,
          moveInDate: day,
          confirmationStatus: "CONFIRMED",
          confirmedAt: new Date(),
          confirmedById: user.id,
        },
      });
      const png = await sharp({
        create: { width: 50, height: 50, channels: 3, background: "blue" },
      })
        .png()
        .toBuffer();
      const submit = (r, bytes = png) => {
        const form = new FormData();
        for (const key of ["meterId", "contractId", "updatedAt"])
          form.set(key, r[key]);
        form.set("period", period);
        form.set("value", "18.125");
        if (bytes)
          form.set(
            "file",
            new Blob([bytes], { type: "image/png" }),
            "proof.png",
          );
        return call("/tenancy/readings", other, "POST", form);
      };
      const current = (await read(call(tenancy, other))).rows.find(
        (r) => r.type === "WATER",
      );
      await read(submit(current, null), 400);
      await read(submit(current, Buffer.from("invalid")), 400);
      const attempts = await Promise.all([submit(current), submit(current)]);
      assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 409]);
      assert.equal((await readdir(mediaDir)).length, 1);
      const first = (await water()).entry;
      const photo = "/readings/" + first.id + "/photo";
      assert.equal(
        (await call(photo, mine)).headers.get("content-type"),
        "image/webp",
      );
      assert.equal((await call(photo, other)).status, 200);
      await db.user.update({
        where: { id: closed.id },
        data: { status: "ACTIVE" },
      });
      const roommate = await login(closed);
      const secondProfile = await db.resident.create({
        data: { ownerId: owner.id, userId: closed.id, fullName: "Bình" },
      });
      await db.contractMember.create({
        data: {
          residentId: secondProfile.id,
          contractId: c.id,
          moveInDate: day,
          confirmationStatus: "CONFIRMED",
          confirmedAt: new Date(),
          confirmedById: closed.id,
        },
      });
      const shared = (await read(call(tenancy, roommate))).rows.find(
        (r) => r.type === "WATER",
      );
      assert.equal(shared.entry.status, "PENDING");
      assert.equal(shared.entry.photo, false);
      await read(call(photo, roommate), 404);
      const electricity = (await read(call(tenancy, roommate))).rows.find(
        (r) => r.type === "ELECTRICITY",
      );
      assert.equal(electricity.blocked, "Đã chốt trả phòng");
      await read(submit(electricity), 409);
      await read(call(photo, admin), 403);
      await read(review(first, "APPROVE", "19", "x", other), 404);
      await read(review(first, "REJECT"), 400);
      await read(review(first, "REJECT", undefined, "Ảnh mờ"), 201);
      assert.equal((await water()).entry.reason, "Ảnh mờ");
      await read(submit(await water()), 201);
      const second = (await water()).entry;
      await read(review(second, "APPROVE", "19"), 400);
      await read(review(second, "APPROVE", "9", "Sai"), 409);
      await read(review(second, "APPROVE", "19", "Đọc lại ảnh"), 201);
      await read(review(second, "REJECT", undefined, "test"), 409);
      const approved = (await water()).entry;
      assert.equal(approved.approved, "19");
      assert.equal(approved.submitted, "18.125");
      await db.contractMember.updateMany({
        where: { residentId: resident.id },
        data: { confirmationStatus: "DISPUTED" },
      });
      await read(call(photo, other), 404);
    },
  );
  const usage = "/properties/" + property.id + "/usage";
  const report = (period) => read(call(usage + "?period=" + period, mine));
  const byWater = async (period) =>
    (await report(period)).rows.find((r) => r.type === "WATER");
  await t.test(
    "7D · owner boundaries, approved corrections, replacement, reset and handback",
    async () => {
      await read(call(usage + "?period=2024-01", other), 404);
      await read(call(usage + "?period=2024-01", admin), 403);
      await read(call(usage + "?period=2024-13", mine), 400);
      const jan = await report("2024-01");
      assert.equal(jan.electricity, "164");
      assert.equal(jan.water, "9");
      const power = jan.rows.find((r) => r.type === "ELECTRICITY");
      assert.equal(new Set(power.segments.map((s) => s.meterId)).size, 3);
      assert.deepEqual(
        power.segments.map((s) => s.quantity),
        ["33.567", "5.433", "40", "65", "20"],
      );
      assert.equal((await byWater("2024-02")).status, "BLOCKED");
      assert.equal((await byWater(period)).quantity, null);
    },
  );
  await t.test("7D · rate boundary and overlapping settlement", async () => {
    const old = await db.contractService.findFirst({
      where: { contractId: c.id, category: "ELECTRICITY" },
    });
    const boundary = new Date("2024-01-03");
    await db.contractService.update({
      where: { id: old.id },
      data: { effectiveTo: boundary },
    });
    await db.contractService.create({
      data: {
        contractId: c.id,
        category: "ELECTRICITY",
        name: "Điện",
        unitLabel: "kWh",
        unitPrice: "3200.0001",
        effectiveFrom: boundary,
        billingMethod: "METERED",
        billingTiming: "POSTPAID",
        prorationPolicy: "NOT_APPLICABLE",
      },
    });
    const power = (await report("2024-01")).rows.find(
      (r) => r.type === "ELECTRICITY",
    );
    assert.equal(power.segments[0].unitPrice, "3000");
    assert.equal(power.segments[1].unitPrice, "3200.0001");
    const invoice = await db.invoice.create({
      data: {
        code: "usage",
        contractId: c.id,
        type: "FINAL_SETTLEMENT",
        issueStatus: "DRAFT",
        billingPeriod: new Date("2024-01-01"),
        dueDate: boundary,
        subtotal: "0",
        discountTotal: "0",
        totalAmount: "0",
        createdById: owner.id,
      },
    });
    await db.invoiceItem.create({
      data: {
        invoiceId: invoice.id,
        type: "ELECTRICITY",
        name: "Điện",
        quantity: "1",
        unitPrice: "1",
        amount: "1",
        startReadingId: power.segments[0].startId,
        endReadingId: power.segments[0].endId,
      },
    });
    assert.equal((await report("2024-01")).electricity, "0");
    await db.invoice.update({
      where: { id: invoice.id },
      data: { issueStatus: "VOID", voidReason: "Test", voidedAt: new Date() },
    });
    assert.equal((await report("2024-01")).electricity, "164");
  });
  await t.test(
    "7D · exact threshold, stale confirmation, single confirmation, correction and zero usage",
    async () => {
      const meterId = (await water()).meterId;
      const values = ["11", "12", "13", "14", "16", "16"];

      for (const [i, v] of values.entries()) {
        const billingPeriod = new Date(Date.UTC(2024, i + 1, 1));
        await db.meterReading.create({
          data: {
            meterId,
            contractId: c.id,
            readingType: "PERIODIC",
            billingPeriod,
            readingAt: new Date(Date.UTC(2024, i + 2, 0, 12)),
            submittedValue: v,
            approvedValue: v,
            approvedById: owner.id,
            approvedAt: new Date(),
            submittedById: owner.id,
            source: "LANDLORD",
            status: "APPROVED",
          },
        });
      }
      const threshold = await byWater("2024-06");
      assert.equal(threshold.average, "1");
      assert.equal(threshold.spike, false);
      assert.equal((await byWater("2024-07")).quantity, "0");
      const correct = async (month, value) => {
        const current = (await getBoard(month)).find(
          (r) => r.type === "WATER",
        ).entry;
        await read(review(current, "CORRECT", value, "Test"), 201);
      };
      await correct("2024-07", "18");
      await correct("2024-06", "16.001");
      const spike = await byWater("2024-06");
      assert.equal(spike.status, "REVIEW");
      const confirm = (r) =>
        call(usage + "/confirm", mine, "POST", {
          period: r.period,
          type: r.type,
          contractId: r.contractId,
          revision: r.revision,
        });
      await read(confirm(threshold), 409);
      const both = await Promise.all([confirm(spike), confirm(spike)]);
      assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
      assert.equal((await byWater("2024-06")).confirmed, true);
      await correct("2024-06", "17");
      assert.equal((await byWater("2024-06")).status, "REVIEW");
    },
  );
  await t.test(
    "7D · two leases, vacant interval and first-of-month handback",
    async () => {
      const room = await db.unit.create({
        data: {
          propertyId: property.id,
          code: "B02",
          area: 18,
          maxOccupants: 2,
          suggestedRent: 1,
        },
      });
      const device = await db.meter.create({
        data: {
          unitId: room.id,
          type: "ELECTRICITY",
          installedAt: day,
          initialValue: "0",
        },
      });
      for (const [code, start, end, initial, final] of [
        ["B1", "2025-03-02", "2025-03-14", "10", "40"],
        ["B2", "2025-03-18", "2025-04-01", "52", "68"],
      ]) {
        const from = new Date(start),
          to = new Date(end);
        const contract = await db.contract.create({
          data: {
            unitId: room.id,
            code,
            createdById: owner.id,
            status: "ENDED",
            unitSnapshot: {},
            landlordSnapshot: {},
            startDate: from,
            endDate: to,
            actualMoveInDate: from,
            actualMoveOutDate: to,
            depositRequired: 0,
            rentTiming: "PREPAID",
            paymentDueDay: 5,
            rentProration: "ACTUAL_DAYS",
          },
        });
        await db.contractService.create({
          data: {
            contractId: contract.id,
            name: "Điện",
            category: "ELECTRICITY",
            billingMethod: "METERED",
            unitPrice: 3000,
            unitLabel: "kWh",
            billingTiming: "POSTPAID",
            prorationPolicy: "NOT_APPLICABLE",
            effectiveFrom: from,
            effectiveTo: to,
          },
        });
        for (const [readingType, readingAt, value] of [
          ["MOVE_IN", from, initial],
          ["MOVE_OUT", to, final],
        ]) {
          await db.meterReading.create({
            data: {
              meterId: device.id,
              contractId: contract.id,
              readingType,
              readingAt,
              submittedValue: value,
              approvedValue: value,
              status: "APPROVED",
              source: "LANDLORD",
              approvedAt: new Date(),
              approvedById: owner.id,
              submittedById: owner.id,
            },
          });
        }
      }
      const march = await report("2025-03");
      assert.deepEqual(
        march.rows.filter((r) => r.room === "B02").map((r) => r.quantity),
        ["30", "16"],
      );
      assert.equal(march.electricity, "46");
      assert.equal(
        (await report("2025-04")).rows.some((r) => r.room === "B02"),
        false,
      );
    },
  );
});
