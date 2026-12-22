import { randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { adminFixture } from "./admin-fixture.mjs";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("Phase 11A · listings", { timeout: 90000 }, async (t) => {
  const mediaDir = await mkdtemp(join(tmpdir(), "listing-photos-"));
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
    description: "Gần trường Test 0901 234 567",
    askingRent: "3200000",
    askingDeposit: null,
    availableFrom: today,
    photos,
  };
  await read(call(path, admin), 403);
  await read(post(data, other), 404);
  assert.equal((await room()).photos.length, 3);
  await read(post({ ...data, photos: photos.slice(1) }), 400);
  await read(post({ ...data, photos: [...photos, photos[0]] }), 400);
  await read(post({ ...data, photos: [...photos, randomUUID()] }), 400);
  const { id } = await read(post({ ...data, action: "SAVE", photos: [] }));
  const current = async () => ({
    id,
    updatedAt: (await room()).listings[0].updatedAt,
  });
  await read(call("/market"), 404);
  const publish = { ...data, current: await current() };
  assert.deepEqual(
    (await Promise.all([post(publish), post(publish)]))
      .map((r) => r.status)
      .sort(),
    [200, 409],
  );
  const live = await room();
  assert.equal(live.rent, "3000000");
  assert.equal(live.listings[0].askingRent, "3200000");
  assert.deepEqual(live.listings[0].photos, photos);
  assert.equal(
    (
      await db.roomShareMedia.findFirst({
        where: { roomShareId: id, isCover: true },
      })
    ).mediaId,
    photos[0],
  );
  const detail = "/room-shares/" + live.listings[0].slug;
  const expiresAt = null;
  assert.match(live.listings[0].slug, /^share-/);
  assert.equal(live.listings[0].expiresAt, null);
  const shared = await read(call(detail));
  assert.ok(
    !("point" in shared || "rating" in shared || "distanceKm" in shared),
  );
  await read(call("/market/" + live.listings[0].slug), 404);
  await read(call("/room-shares"), 404);
  assert.doesNotMatch(shared.description, /Test|0901/);
  await read(call(detail + "/reviews"), 404);
  await read(call("/favorites/" + live.listings[0].slug, other), 404);
  await read(post({ action: "PAUSE", ...(await current()) }));
  await read(call(detail), 404);
  await read(call(detail + "/photos/0"), 404);
  await read(call(detail + "/contact", other), 404);

  await read(post({ ...data, current: await current() }));
  assert.equal((await room()).listings[0].expiresAt, expiresAt);
  await read(call(detail), 404);
  const fresh = (await room()).listings[0];
  assert.notEqual(fresh.slug, live.listings[0].slug);
  await read(call("/room-shares/" + fresh.slug));
  await db.roomShare.update({
    where: { id },
    data: { slug: "thue-" + randomUUID(), expiresAt: date(30) },
  });
  const legacy = (await room()).listings[0];
  await read(call("/room-shares/" + legacy.slug), 404);
  await read(post({ ...data, current: await current() }));
  await read(call("/room-shares/" + legacy.slug), 404);
  await read(call("/room-shares/" + (await room()).listings[0].slug));
  await read(post({ action: "CLOSE", ...(await current()) }));
  assert.equal((await room()).listings[0].status, "CLOSED");
  const c = await db.contract.create({
    data: {
      code: "C-11",
      unitId: unit.id,
      createdById: owner.id,
      startDate: date(-60),
      actualMoveInDate: date(-60),
      status: "ACTIVE",
      endDate: date(31),
      unitSnapshot: {},
      landlordSnapshot: {},
      depositRequired: 0,
      rentTiming: "PREPAID",
      rentProration: "ACTUAL_DAYS",
      paymentDueDay: 3,
    },
  });
  const update = (data) => db.contract.update({ where: { id: c.id }, data });
  await read(post(data), 409);
  await update({ endDate: date(30) });
  assert.equal((await room()).earliest, date(30).toISOString().slice(0, 10));
  await read(post(data), 400);
  await update({ endDate: date(-1) });
  await read(post(data), 409);
  await update({ endDate: null });
  await read(post(data), 409);
  await update({ confirmedMoveOutDate: date(10) });
  await read(
    post({ ...data, availableFrom: date(10).toISOString().slice(0, 10) }),
  );
  assert.equal((await room()).listings.length, 2);
  const next =
    "/room-shares/" +
    (await db.roomShare.findFirstOrThrow({ where: { status: "PUBLISHED" } }))
      .slug;
  await read(call(next));
  await update({ confirmedMoveOutDate: null });
  await read(call(next), 404);
});
