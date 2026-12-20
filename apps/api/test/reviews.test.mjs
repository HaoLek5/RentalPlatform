import { randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { localDay, reviewEligibility } from "@rent/shared";
import { adminFixture } from "./admin-fixture.mjs";

test("13A · review eligibility", { timeout: 90000 }, async (t) => {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  server.close();
  const { db, api, origin, bootstrap, password, owner, user, pending } =
    await adminFixture(t, port);
  const today = Date.parse(localDay());
  const date = (n) => new Date(today + n * 86400000);
  const iso = (n) => date(n).toISOString().slice(0, 10);
  const login = async ({ email }) =>
    (
      await (
        await fetch(api + "/auth/login", {
          method: "POST",
          headers: {
            origin,
            "X-Rental-Client": "web",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ email, password }),
        })
      ).json()
    ).data.accessToken;
  await db.user.update({
    where: { id: pending.id },
    data: { emailVerifiedAt: new Date() },
  });
  bootstrap(pending.email);
  const mine = await login(user),
    landlord = await login(owner),
    admin = await login(pending);
  const get = (token, suffix = "") =>
    fetch(api + "/reviews/eligibility" + suffix, {
      headers: {
        origin,
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
    });
  const rows = async (token = mine, suffix = "") => {
    const response = await get(token, suffix);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    const { data } = await response.json();
    assert.deepEqual(data, reviewEligibility.parse(data));
    return data;
  };
  const place = (name, ownerId = owner.id) =>
    db.property.create({
      data: {
        ownerId,
        name,
        type: "BOARDING_HOUSE",
        addressLine: "Private",
        provinceCode: "01",
        wardCode: "00004",
        defaultRentTiming: "PREPAID",
      },
    });
  const resident = await db.resident.create({
    data: {
      ownerId: owner.id,
      userId: user.id,
      fullName: "Test",
      linkedAt: new Date(),
    },
  });
  const stay = async (p, from, to, member = {}, lease = {}) => {
    const unit = await db.unit.create({
      data: {
        propertyId: p.id,
        code: randomUUID(),
        area: 20,
        maxOccupants: 2,
        suggestedRent: 3000000,
      },
    });
    const contract = await db.contract.create({
      data: {
        code: randomUUID(),
        unitId: unit.id,
        createdById: p.ownerId,
        status: to == null ? "ACTIVE" : "ENDED",
        startDate: date(from),
        actualMoveInDate: date(from),
        actualMoveOutDate: to == null ? null : date(to),
        depositRequired: 0,
        rentTiming: "PREPAID",
        paymentDueDay: 5,
        rentProration: "ACTUAL_DAYS",
        unitSnapshot: {},
        landlordSnapshot: {},
        ...lease,
      },
    });
    return db.contractMember.create({
      data: {
        contractId: contract.id,
        residentId: resident.id,
        moveInDate: date(from),
        role: "MEMBER",
        confirmationStatus: "CONFIRMED",
        confirmedAt: date(from),
        confirmedById: user.id,
        ...member,
      },
    });
  };
  const p = await place("Khu A");
  await t.test(
    "JWT, role, unconfirmed stays, wrong account and own property",
    async () => {
      assert.equal((await get()).status, 401);
      assert.equal((await get(admin)).status, 403);
      for (const confirmationStatus of [
        "INVITED",
        "UNCONFIRMED",
        "DISPUTED",
        "REJECTED",
      ])
        await stay(p, -70, null, { confirmationStatus });
      for (const status of ["DRAFT", "SCHEDULED", "CANCELLED", "ACTIVE"])
        await stay(p, -70, null, {}, { status, actualMoveInDate: null });
      await stay(p, -70, null, { confirmedById: owner.id });
      await stay(await place("Self", user.id), -70, null);
      assert.deepEqual(await rows(), []);
      assert.deepEqual(await rows(landlord, "?userId=" + user.id), []);
    },
  );
  await t.test(
    "Vietnam confirmation day, 29/30 and overlapping stays across units",
    async () => {
      const m = await stay(p, -90, null, {
        confirmedAt: new Date(iso(-29) + "T00:01:00+07:00"),
      });
      assert.deepEqual(await rows(), [
        {
          propertyId: p.id,
          propertyName: p.name,
          verifiedStayDays: 29,
          deadline: null,
          status: "INSUFFICIENT",
        },
      ]);
      await stay(p, -30, -15, { role: "PRIMARY" });
      await stay(p, -40, -25, { moveInDate: date(-30) });
      const [r] = await rows();
      assert.equal(r.verifiedStayDays, 30);
      assert.equal(r.status, "ELIGIBLE");
      assert.deepEqual(await rows(landlord), []);
      await db.review.create({
        data: {
          propertyId: p.id,
          authorId: user.id,
          contractMemberId: m.id,
          overallRating: 4,
          landlordRating: 4,
          securityRating: 5,
          utilityTransparencyRating: 4,
          verifiedAt: new Date(),
          verifiedStayDays: 30,
          status: "REMOVED",
          removedAt: new Date(),
        },
      });
      assert.equal((await rows())[0].status, "EXISTING");
    },
  );
  await t.test(
    "gaps, early checkout, 180-day inclusive deadline and separate properties",
    async () => {
      const b = await place("Khu B");
      await stay(b, -250, -235);
      await stay(
        b,
        -200,
        -180,
        {},
        { status: "TERMINATED", actualMoveInDate: date(-195) },
      );
      const c = await place("Khu C");
      await stay(c, -230, null, { moveOutDate: date(-181) });
      const d = await place("Khu D");
      await stay(d, -7, null);
      const result = await rows();
      const find = (p) => result.find((r) => r.propertyId === p.id);
      assert.equal(find(b).verifiedStayDays, 30);
      assert.equal(find(b).deadline, iso(0));
      assert.equal(find(b).status, "ELIGIBLE");
      assert.equal(find(c).verifiedStayDays, 49);
      assert.equal(find(c).status, "EXPIRED");
      assert.equal(find(d).verifiedStayDays, 7);
      assert.equal(find(d).status, "INSUFFICIENT");
    },
  );
  await t.test(
    "13B enforce eligibility, create once, isolate private data and record each edit",
    async (t) => {
      const request = (path, token = mine, method = "GET", data) =>
        fetch(api + "/reviews/" + path, {
          method,
          headers: {
            origin,
            "Content-Type": "application/json",
            "X-Rental-Client": "web",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify(data),
        });
      const body = {
        overallRating: 4,
        landlordRating: 5,
        securityRating: 3,
        utilityTransparencyRating: 4,
        isAnonymous: true,
        content: "  Không gian yên tĩnh  ",
      };
      const create = (id, data = body, token = mine) =>
        request("property/" + id, token, "POST", data);
      const own = async (token = mine) => {
        const r = await request("mine", token);
        assert.equal(r.status, 200);
        assert.match(r.headers.get("cache-control"), /no-store/);
        return (await r.json()).data;
      };
      const places = await rows();
      const getId = (name) =>
        places.find((r) => r.propertyName === name).propertyId;
      const id = getId("Khu B");
      for (const change of [
        { overallRating: 0 },
        { landlordRating: 6 },
        { securityRating: null },
        { utilityTransparencyRating: 2.5 },
        { wifiRating: 0 },
        { isAnonymous: "true" },
        { content: "a".repeat(2001) },
        { authorId: owner.id },
        { verifiedStayDays: 90 },
      ]) {
        assert.equal((await create(id, { ...body, ...change })).status, 400);
      }
      assert.equal((await create(id, body, landlord)).status, 403);
      assert.equal((await create(id, body, admin)).status, 403);
      assert.equal((await create(getId("Khu C"))).status, 403);
      assert.equal((await create(getId("Khu D"))).status, 403);
      assert.equal((await create(p.id)).status, 409);
      const results = await Promise.all([create(id), create(id)]);
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
      assert.deepEqual(await own(landlord), []);
      const current = async () =>
        (await own()).find((r) => r.propertyId === id);
      const review = await current();
      assert.equal(review.wifiRating, null);
      assert.equal(review.content, body.content.trim());
      assert.equal(review.isAnonymous, true);
      assert.equal(review.authorId, undefined);
      assert.equal(review.contractMemberId, undefined);
      assert.equal(review.canEdit, true);
      assert.equal(
        (
          await request(review.id + "/reports", mine, "POST", {
            reason: "OTHER",
          })
        ).status,
        404,
      );
      assert.equal(
        (await (await request("notices", landlord)).json()).data.unread,
        1,
      );
      const saved = await db.review.findUniqueOrThrow({
        where: { id: review.id },
        include: { contractMember: true },
      });
      assert.equal(saved.verifiedStayDays, 30);
      assert.equal(saved.contractMember.confirmedById, user.id);
      const edit = (data, token = mine) =>
        request(review.id, token, "PATCH", data);
      const change = {
        ...body,
        updatedAt: review.updatedAt,
        content: "Sửa lần đầu",
        wifiRating: 5,
        isAnonymous: false,
      };
      assert.equal((await edit(change, landlord)).status, 404);
      const edits = await Promise.all([edit(change), edit(change)]);
      assert.deepEqual(edits.map((r) => r.status).sort(), [200, 409]);
      const updated = await current();
      assert.equal(updated.wifiRating, 5);
      assert.equal(updated.isAnonymous, false);
      assert.equal(
        (await edit({ ...change, updatedAt: updated.updatedAt })).status,
        200,
      );
      assert.equal(
        (
          await edit({
            ...change,
            updatedAt: updated.updatedAt,
            content: " ",
            wifiRating: null,
          })
        ).status,
        200,
      );
      const history = await db.reviewRevision.findMany({
        where: { reviewId: review.id },
        orderBy: { revisionNumber: "asc" },
      });
      assert.equal(history.length, 2);
      assert.equal(history[0].previousSnapshot.content, review.content);
      assert.equal(history[0].previousSnapshot.isAnonymous, true);
      assert.equal(history[1].previousSnapshot.wifiRating, 5);
      assert.equal((await current()).content, null);
      assert.equal(
        await db.auditLog.count({
          where: { entityId: review.id, action: "REVIEW_EDIT" },
        }),
        2,
      );
      await t.test(
        "13D · private reply, withdrawal, restore and expiry",
        async () => {
          const inbox = async (token = landlord) =>
            (await (await request("received", token)).json()).data;
          const reply = (updatedAt, text, token = landlord) =>
            request(review.id + "/reply", token, "PATCH", {
              updatedAt,
              reply: text,
            });
          const visibility = (r, action, token = mine) =>
            request(r.id + "/visibility", token, "PATCH", {
              action,
              updatedAt: r.updatedAt,
            });
          const v = await current();
          assert.equal((await request("received", admin)).status, 403);
          assert.equal((await inbox(mine)).total, 0);
          assert.equal((await inbox()).total, 1);
          assert.equal((await reply(v.updatedAt, " ", landlord)).status, 400);
          assert.equal((await reply(v.updatedAt, "Cảm ơn", mine)).status, 404);
          const responses = await Promise.all([
            reply(v.updatedAt, "Cảm ơn"),
            reply(v.updatedAt, "Cảm ơn"),
          ]);
          assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
          const next = await current();
          assert.equal(next.landlordReply, "Cảm ơn");
          assert.equal(
            (await reply(next.updatedAt, "Cảm ơn 0901111111")).status,
            200,
          );
          assert.equal(
            await db.auditLog.count({
              where: { entityId: review.id, action: "REVIEW_REPLY_EDIT" },
            }),
            1,
          );
          const posted = await current();
          assert.doesNotMatch(posted.landlordReply, /0901111111/);
          assert.equal(
            (await visibility(posted, "REMOVE", landlord)).status,
            404,
          );
          assert.equal((await visibility(v, "REMOVE")).status, 409);
          assert.equal((await visibility(posted, "REMOVE")).status, 200);
          assert.equal((await inbox()).total, 0);
          const removed = await current();
          assert.equal(removed.status, "REMOVED");
          assert.equal(
            (await reply(removed.updatedAt, "Không hợp lệ")).status,
            404,
          );
          assert.equal((await create(id)).status, 409);
          assert.equal((await visibility(removed, "RESTORE")).status, 200);
          const restored = await current();
          assert.equal(restored.landlordReply, posted.landlordReply);
          assert.equal(restored.editUntil, posted.editUntil);
          assert.equal(restored.status, "PUBLISHED");
          assert.equal((await visibility(restored, "REMOVE")).status, 200);
          await db.contract.update({
            where: { id: saved.contractMember.contractId },
            data: { actualMoveOutDate: date(-181) },
          });
          assert.equal(
            (await visibility(await current(), "RESTORE")).status,
            409,
          );
          await db.contract.update({
            where: { id: saved.contractMember.contractId },
            data: { actualMoveOutDate: date(-180) },
          });
          await db.review.update({
            where: { id: review.id },
            data: { hiddenReason: "Kiểm duyệt" },
          });
          assert.equal(
            (await visibility(await current(), "RESTORE")).status,
            409,
          );
          await db.review.update({
            where: { id: review.id },
            data: { hiddenReason: null },
          });
          assert.equal(
            (await visibility(await current(), "RESTORE")).status,
            200,
          );
          const anonymous = (await own()).find((r) => r.propertyId === p.id);
          assert.equal((await visibility(anonymous, "RESTORE")).status, 409);
        },
      );
      for (const status of ["HIDDEN", "REMOVED", "UNDER_REVIEW", "PUBLISHED"]) {
        await db.review.update({
          where: { id: review.id },
          data: {
            status,
            ...(status === "PUBLISHED" ? { createdAt: date(-31) } : {}),
          },
        });
        const locked = await current();
        assert.equal(locked.canEdit, false);
        assert.equal(
          (await edit({ ...change, updatedAt: locked.updatedAt })).status,
          409,
        );
      }
      assert.equal(
        await db.reviewRevision.count({ where: { reviewId: review.id } }),
        2,
      );
    },
  );
});
