import { SMTPServer } from "smtp-server";
import { simpleParser } from "mailparser";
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
  const letters = [];
  const smtp = new SMTPServer({
    disabledCommands: ["AUTH", "STARTTLS"],
    authOptional: true,
    onData(stream, session, done) {
      simpleParser(stream).then((m) => {
        letters.push(m.text);
        done();
      }, done);
    },
  });
  await new Promise((r) => smtp.listen(0, "127.0.0.1", r));
  t.after(() => smtp.close());
  const { db, api, origin, bootstrap, password, owner, user, pending } =
    await adminFixture(t, port, {
      mediaDir,
      smtpPort: smtp.server.address().port,
    });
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
  let endpoint = "/appointments/" + listing.slug;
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
      assert.equal(row.roomShareId, listing.id);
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
        where: { roomShareId: listing.id },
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
  const inbox = "/owner/appointments";
  const list = async (token = mine, status = "PENDING") =>
    read(call(inbox + "?status=" + status, token));
  const decide = (row, token = mine, action = "CONFIRM") =>
    call(inbox + "/" + row.id, token, "PATCH", {
      action,
      updatedAt: row.updatedAt,
    });
  await t.test(
    "12B · ownership, expiration, rejection and rebooking",
    async () => {
      await read(call(inbox, admin), 403);
      assert.equal((await list(other)).total, 0);
      const [expired] = (await list(mine, "EXPIRED")).items;
      await read(decide(expired), 409);
      const [row] = (await list()).items;
      assert.equal(row.phone, "0901234567");
      assert.equal(row.unit, "A01");
      await read(decide(row, other), 404);
      await read(decide(row, admin), 403);
      await read(decide({ ...row, updatedAt: new Date(0).toISOString() }), 409);
      assert.equal(
        (await read(decide(row, mine, "REJECT"))).status,
        "REJECTED",
      );
      assert.equal(
        (await read(call(endpoint, other))).rejectedStart,
        row.startAt,
      );
      assert.equal((await list(mine, "REJECTED")).items[0].phone, null);
      await read(decide(row), 409);
      await read(request({ startAt: start(2, "20:00") }), 201);
      const [retry] = (await list()).items;
      assert.equal((await read(decide(retry))).status, "CONFIRMED");
      assert.equal(
        (await read(call(endpoint, other))).current.status,
        "CONFIRMED",
      );
      assert.equal((await list(mine, "CONFIRMED")).total, 2);
      assert.equal(
        await db.auditLog.count({
          where: {
            action: { in: ["APPOINTMENT_CONFIRM", "APPOINTMENT_REJECT"] },
            actorId: owner.id,
          },
        }),
        2,
      );
    },
  );
  await t.test(
    "12D private calendar, confirmed address and single outcome",
    async () => {
      const row = (await read(call(endpoint, other))).current;
      const url = "/viewings/" + row.id;
      const calendar = "/viewings/calendar?from=" + today;
      await read(call(calendar), 401);
      await read(call(calendar, admin), 403);
      await read(call(calendar + "x", other), 400);
      for (const [token, role] of [
        [mine, "LANDLORD"],
        [other, "REQUESTER"],
      ]) {
        const events = await read(call(calendar, token));
        const event = events.find((e) => e.id === row.id);
        assert.equal(event.role, role);
        assert.deepEqual(Object.keys(event).sort(), [
          "endAt",
          "id",
          "role",
          "startAt",
          "status",
          "title",
        ]);
        assert.ok(
          !(
            await read(
              call(
                "/viewings/calendar?from=" + date(3).toISOString().slice(0, 10),
                token,
              ),
            )
          ).some((e) => e.id === row.id),
        );
      }
      const address = url + "/address";
      await read(call(address, mine), 404);
      await read(call(address, admin), 403);
      const response = await call(address, other);
      assert.match(response.headers.get("cache-control"), /no-store/);
      assert.match((await read(response)).address, /^Test/);
      const mark = (token, updatedAt) =>
        call(url + "/result", token, "PATCH", {
          action: "COMPLETED",
          updatedAt,
        });
      await read(mark(other, row.updatedAt), 404);
      await read(mark(mine, row.updatedAt), 409);
      const old = await db.appointment.update({
        where: { id: row.id },
        data: {
          startAt: new Date(start(-1, "09:00")),
          endAt: new Date(start(-1, "09:30")),
        },
      });
      const results = await Promise.all([
        mark(mine, old.updatedAt),
        mark(mine, old.updatedAt),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      await read(call(address, other), 404);
      assert.equal((await list(mine, "COMPLETED")).items[0].id, row.id);
      assert.equal(
        await db.auditLog.count({
          where: {
            entityId: row.id,
            action: "APPOINTMENT_COMPLETED",
            actorId: owner.id,
          },
        }),
        1,
      );
    },
  );
  await t.test(
    "12B · concurrent confirmations across reversed roles",
    async () => {
      const site = await db.property.create({
        data: {
          ownerId: user.id,
          name: "Khu thứ hai",
          type: "BOARDING_HOUSE",
          addressLine: "Test",
          provinceCode: "01",
          wardCode: "00004",
          defaultRentTiming: "PREPAID",
        },
      });
      const second = await db.unit.create({
        data: {
          propertyId: site.id,
          code: "B",
          area: 21,
          maxOccupants: 2,
          suggestedRent: 3000000,
        },
      });
      const images = [];
      for (let i = 0; i < 3; i++) {
        const media = await db.mediaAsset.create({
          data: {
            uploaderId: user.id,
            storageKey: randomUUID() + ".webp",
            sizeBytes: 10n,
            mimeType: "image/webp",
          },
        });
        await db.unitMedia.create({
          data: { unitId: second.id, mediaId: media.id, sortOrder: i },
        });
        images.push(media.id);
      }
      const { id } = await read(
        call(path + "/" + second.id, other, "POST", {
          ...data,
          photos: images,
        }),
      );
      const reverse = await db.roomShare.findUniqueOrThrow({ where: { id } });
      await db.user.update({
        where: { id: owner.id },
        data: { phone: "0901113333" },
      });
      await read(request(body), 201);
      await read(
        call("/appointments/" + reverse.slug, mine, "POST", body),
        201,
      );
      const [a] = (await list()).items,
        [b] = (await list(other)).items;
      const results = await Promise.all([decide(a), decide(b, other)]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      assert.equal(
        await db.appointment.count({
          where: { startAt: new Date(body.startAt), status: "CONFIRMED" },
        }),
        1,
      );
      const loser = results[0].ok ? b : a;
      await read(decide(loser, results[0].ok ? other : mine), 409);
      await read(decide(loser, results[0].ok ? other : mine, "REJECT"));
    },
  );
  await t.test(
    "12C · proposals, concurrent decisions, expiry and cancellation",
    async () => {
      const { expireViewings } = await import("../dist/appointments/expiry.js");
      const person = await db.user.create({
        data: {
          fullName: "Khách đổi giờ",
          email: randomUUID() + "@example.com",
          passwordHash: (
            await db.user.findUniqueOrThrow({
              where: { id: user.id },
              select: { passwordHash: true },
            })
          ).passwordHash,
          emailVerifiedAt: new Date(),
          phone: "0912223333",
        },
      });
      const who = await login(person);
      const initial = await read(
        request({ startAt: start(4, "08:00") }, who),
        201,
      );
      const current = async () => (await read(call(endpoint, who))).current;
      const act = (r, token, action, extra = {}) =>
        call("/viewings/" + r.id, token, "PATCH", {
          action,
          updatedAt: r.updatedAt,
          ...extra,
        });
      const move = (r, token, time) =>
        act(r, token, "PROPOSE", { startAt: start(4, time) });
      const answer = (r, token, action) =>
        act(r, token, action, { proposalId: r.change.id });
      await read(move(initial, other, "09:00"), 404);
      await read(move(initial, who, "09:00"), 403);
      await read(move(initial, mine, "09:00"));
      let row = await current();
      assert.equal(row.change.byMe, false);
      await read(decide(row), 409);
      await read(answer(row, mine, "ACCEPT"), 403);
      await read(answer(row, who, "ACCEPT"));
      row = await current();
      assert.equal(row.status, "CONFIRMED");
      assert.equal(row.startAt, start(4, "09:00"));
      await read(move(row, who, "09:00"), 400);
      const race = await Promise.all([
        move(row, who, "10:00"),
        move(row, who, "10:00"),
      ]);
      assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
      row = await current();
      assert.equal(row.startAt, start(4, "09:00"));
      await read(move(row, mine, "11:00"), 409);
      await read(answer(row, mine, "DECLINE"));
      assert.equal((await current()).startAt, row.startAt);
      await read(move(await current(), mine, "11:00"));
      row = await current();
      await read(answer(row, who, "WITHDRAW"), 403);
      await read(answer(row, mine, "WITHDRAW"));
      await read(move(await current(), who, "10:00"));
      row = await current();
      await db.appointmentReschedule.update({
        where: { id: row.change.id },
        data: { createdAt: new Date(Date.now() - 25 * 3600000) },
      });
      await read(answer(row, mine, "ACCEPT"), 409);
      await expireViewings(db);
      assert.equal(
        (
          await db.appointmentReschedule.findUniqueOrThrow({
            where: { id: row.change.id },
          })
        ).status,
        "EXPIRED",
      );
      assert.equal((await current()).startAt, start(4, "09:00"));
      await read(move(await current(), who, "11:00"));
      row = await current();
      const secondForConflict = await db.user.create({
        data: {
          fullName: "Khách trùng giờ",
          email: randomUUID() + "@example.com",
          passwordHash: person.passwordHash,
          emailVerifiedAt: new Date(),
        },
      });
      const collision = await db.appointment.create({
        data: {
          roomShareId: listing.id,
          landlordId: owner.id,
          requesterId: secondForConflict.id,
          status: "CONFIRMED",
          startAt: new Date(start(4, "11:00")),
          endAt: new Date(start(4, "11:30")),
          confirmedAt: new Date(),
        },
      });
      await read(answer(row, mine, "ACCEPT"), 409);
      await db.appointment.update({
        where: { id: collision.id },
        data: { status: "CANCELLED" },
      });
      await read(answer(row, mine, "ACCEPT"));
      row = await current();
      assert.equal(row.startAt, start(4, "11:00"));
      await read(act(row, who, "CANCEL", { reason: " " }), 400);
      await read(move(row, mine, "12:00"));
      row = await current();
      await read(act(row, who, "CANCEL", { reason: "Đã tìm được phòng" }));
      assert.equal(await current(), null);
      const history = (await read(call("/viewings", who))).items[0];
      assert.equal(history.status, "CANCELLED");
      assert.equal(history.change.status, "CANCELLED");
      assert.equal(history.cancellationReason, "Đã tìm được phòng");
      const again = await read(
        request({ startAt: start(4, "13:00") }, who),
        201,
      );
      await db.appointment.update({
        where: { id: again.id },
        data: { createdAt: new Date(Date.now() - 25 * 3600000) },
      });
      await expireViewings(db);
      assert.equal(
        (await db.appointment.findUniqueOrThrow({ where: { id: again.id } }))
          .status,
        "EXPIRED",
      );
    },
  );
  const additional = async (time) => {
    const person = await db.user.create({
      data: {
        fullName: "Khách xem",
        email: randomUUID() + "@example.com",
        passwordHash: (
          await db.user.findUniqueOrThrow({
            where: { id: user.id },
            select: { passwordHash: true },
          })
        ).passwordHash,
        emailVerifiedAt: new Date(),
        phone: "0911112222",
      },
    });
    await read(request({ startAt: start(3, time) }, await login(person)), 201);
    return (await list()).items[0];
  };
  await t.test(
    "12B · conflicting decisions on a single request have one audit entry",
    async () => {
      const row = await additional("10:00");
      const results = await Promise.all([
        decide(row),
        decide(row, mine, "REJECT"),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      assert.equal(
        await db.auditLog.count({
          where: {
            entityId: row.id,
            action: { in: ["APPOINTMENT_CONFIRM", "APPOINTMENT_REJECT"] },
          },
        }),
        1,
      );
    },
  );
  await t.test("12D no-show stays final and audited", async () => {
    const row = await additional("14:00");
    await read(decide(row));
    const old = await db.appointment.update({
      where: { id: row.id },
      data: {
        startAt: new Date(start(-1, "10:00")),
        endAt: new Date(start(-1, "10:30")),
      },
    });
    const mark = (updatedAt) =>
      call("/viewings/" + row.id + "/result", mine, "PATCH", {
        action: "NO_SHOW",
        updatedAt,
      });
    assert.equal((await read(mark(old.updatedAt))).status, "NO_SHOW");
    await read(mark((await list(mine, "NO_SHOW")).items[0].updatedAt), 409);
    assert.equal(
      await db.auditLog.count({
        where: { entityId: row.id, action: "APPOINTMENT_NO_SHOW" },
      }),
      1,
    );
  });
  await t.test(
    "15B · phone deduplication, address privacy and guest confirmation",
    async () => {
      const path = "/guest-viewings/" + listing.slug;
      const payload = {
        guestName: "Nguyễn An",
        guestPhone: "+84 912 345 678",
        startAt: start(12, "13:30"),
      };
      const responses = await Promise.all([
        call(path, null, "POST", payload),
        call(path, null, "POST", {
          ...payload,
          guestName: "Khách khác",
          guestPhone: "0912345678",
        }),
      ]);
      assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
      const row = await read(
        responses.find((r) => r.ok),
        201,
      );
      const lookup = (guestPhone = payload.guestPhone) =>
        call("/guest-viewings/receipt/" + row.id, null, "POST", { guestPhone });
      await read(lookup("0900000000"), 404);
      assert.equal((await read(lookup(), 201)).address, null);
      const saved = await db.appointment.findUniqueOrThrow({
        where: { id: row.id },
      });
      assert.equal(saved.requesterId, null);
      assert.equal(saved.guestPhone, "0912345678");
      await assert.rejects(
        db.appointment.update({
          where: { id: row.id },
          data: { requesterId: user.id },
        }),
      );
      await assert.rejects(
        db.appointment.update({
          where: { id: row.id },
          data: { guestPhone: null },
        }),
      );
      await read(decide(row));
      assert.equal((await read(lookup(), 201)).address, "Test");
      for (let i = 0; i < 5; i++) await read(lookup(), 201);
      await read(lookup(), 429);
    },
  );
  await t.test(
    "No booking, confirmation or private read on a paused listing",
    async () => {
      const yes = await additional("11:30");
      await read(decide(yes));
      const waiting = await additional("11:00");
      await read(
        post({ action: "PAUSE", id: listing.id, updatedAt: listing.updatedAt }),
      );
      await read(request(body), 404);
      await read(call(endpoint, other), 404);
      await read(decide(waiting), 409);
      const state = async (id) =>
        (await db.appointment.findUniqueOrThrow({ where: { id } })).status;
      assert.equal(await state(yes.id), "CONFIRMED");
      await db.roomShare.update({
        where: { id: listing.id },
        data: { expiresAt: new Date(Date.now() - 1) },
      });
      const ref = async () => ({
        id: listing.id,
        updatedAt: (await room()).listings[0].updatedAt,
      });
      await read(post({ ...data, current: await ref() }));
      await read(request(body), 404);
      endpoint = "/appointments/" + (await room()).listings[0].slug;
      const history = await read(call("/viewings", other));
      assert.ok(history.items.length > 0);
      assert.ok(history.items.every((r) => !("slug" in r)));
      assert.equal(await state(waiting.id), "EXPIRED");
      assert.equal(await state(yes.id), "CONFIRMED");
      const pending = await additional("12:30");
      await read(
        call("/viewings/" + pending.id, mine, "PATCH", {
          action: "PROPOSE",
          updatedAt: pending.updatedAt,
          startAt: start(3, "16:30"),
        }),
      );
      await read(post({ action: "CLOSE", ...(await ref()) }));
      assert.equal(await state(yes.id), "CANCELLED");
      assert.equal(await state(pending.id), "CANCELLED");
      assert.equal(
        (
          await db.appointmentReschedule.findFirstOrThrow({
            where: { appointmentId: pending.id },
          })
        ).status,
        "CANCELLED",
      );
      assert.equal(
        await db.auditLog.count({
          where: { entityId: yes.id, action: "APPOINTMENT_AUTO_CANCEL" },
        }),
        1,
      );
    },
  );
  await t.test(
    "12E private inbox, idempotent read and local email",
    async () => {
      const base = "/viewings/notices";
      await read(call(base, admin), 403);
      await read(call(base), 401);
      const box = await read(call(base, mine));
      assert.ok(box.unread > 0);
      const first = box.items[0];
      assert.equal(first.data, undefined);
      const mark = (t) => call(base + "/" + first.id + "/read", t, "PATCH");
      await read(mark(other), 404);
      await read(mark(mine));
      await read(mark(mine));
      assert.equal((await read(call(base, mine))).unread, box.unread - 1);
      for (
        let i = 0;
        i < 120 && !letters.some((s) => s?.includes("/my-viewings"));
        i++
      )
        await new Promise((r) => setTimeout(r, 150));
      assert.ok(letters.some((s) => s?.includes("/appointments")));
      assert.ok(letters.some((s) => s?.includes("/my-viewings")));
      assert.ok(
        letters.every((s) => !s.includes("Test") && !s.includes("0911112222")),
      );
    },
  );
});
