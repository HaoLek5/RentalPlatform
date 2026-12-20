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
});
