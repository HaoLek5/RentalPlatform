import { randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { adminFixture } from "./admin-fixture.mjs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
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
  const market = (params = "") => read(call("/market" + params));
  assert.equal((await market()).total, 0);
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
      await db.listingMedia.findFirst({
        where: { listingId: id, isCover: true },
      })
    ).mediaId,
    photos[0],
  );
  const detail = "/market/" + live.listings[0].slug;
  const cover = detail + "/cover";
  await t.test(
    "11B · public filters, safe card, cover and expiry",
    async (marketTest) => {
      const result = await market(
        "?province=01&ward=00004&minRent=3200000&maxArea=20&people=2&type=BOARDING_HOUSE&sort=asc&by=" +
          today,
      );
      assert.equal(result.total, 1);
      assert.deepEqual(Object.keys(result.items[0]).sort(), [
        "area",
        "available",
        "distanceKm",
        "maxOccupants",
        "point",
        "provinceName",
        "rent",
        "slug",
        "title",
        "type",
        "wardName",
      ]);
      assert.equal((await market("?maxRent=3199999")).total, 0);
      assert.equal((await market("?people=3")).total, 0);
      assert.equal((await market("?page=2")).items.length, 0);
      await read(call("/market?minRent=45&maxRent=1"), 400);
      await read(call("/market?ward=00004"), 400);
      const option = await db.masterOption.create({
        data: {
          code: "WIFI11",
          group: "BUILDING_AMENITY",
          name: "Wifi",
          createdById: pending.id,
        },
      });
      const filter = "?options=" + option.id;
      assert.equal((await market(filter)).total, 0);
      await db.propertyOption.create({
        data: { propertyId: property.id, optionId: option.id },
      });
      assert.equal((await market(filter)).total, 1);
      await db.masterOption.update({
        where: { id: option.id },
        data: { isHidden: true, isActive: false },
      });
      assert.equal((await market(filter)).total, 0);
      const asset = await db.mediaAsset.findUniqueOrThrow({
        where: { id: photos[0] },
      });
      await writeFile(join(mediaDir, asset.storageKey), "sample");
      assert.equal(await (await call(cover)).text(), "sample");
      await marketTest.test(
        "11C · public detail, image scope and authenticated phone",
        async () => {
          const page = await read(call(detail));
          assert.deepEqual(page.photos, [0, 1, 2]);
          assert.equal(page.rent, "3200000");
          assert.equal(page.deposit, null);
          assert.deepEqual(page.fees, []);
          assert.deepEqual(page.options, []);
          assert.doesNotMatch(
            JSON.stringify(page),
            /Test|0901|phone|addressLine|storageKey|ownerId/,
          );
          assert.equal(
            await (await call(detail + "/photos/0")).text(),
            "sample",
          );
          await read(call(detail + "/photos/3"), 404);
          await read(call(detail + "/contact"), 401);
          await db.user.update({
            where: { id: owner.id },
            data: { phone: "0901234567" },
          });
          const response = await call(detail + "/contact", other);
          assert.match(response.headers.get("cache-control"), /no-store/);
          assert.deepEqual(await read(response), { phone: "0901234567" });
        },
      );
      await db.listing.update({
        where: { id },
        data: { publishedAt: date(-31), expiresAt: date(-1) },
      });
      assert.equal((await market()).total, 0);
      await read(call(cover), 404);
      await db.listing.update({
        where: { id },
        data: {
          publishedAt: new Date(live.listings[0].publishedAt),
          expiresAt: new Date(live.listings[0].expiresAt),
        },
      });
    },
  );
  await t.test("11D · campus, approximate point and radius", async () => {
    const near = "?campus=hcmut-ltk&sort=distance";
    assert.equal((await market(near)).items[0].distanceKm, null);
    assert.equal((await market(near + "&radius=10")).total, 0);
    await read(call("/market?radius=1"), 400);
    await read(call("/market?sort=distance"), 400);
    await read(call("/market?campus=invalid"), 400);
    await read(call("/market" + near + "&radius=4"), 400);
    await db.property.update({
      where: { id: property.id },
      data: { latitude: 10.7734, longitude: 106.6608 },
    });
    const [item] = (await market(near + "&radius=1")).items;
    assert.deepEqual(item.point, { lat: 10.775, lon: 106.66 });
    assert.deepEqual((await read(call(detail))).point, item.point);
    assert.ok(item.distanceKm > 0.19 && item.distanceKm < 0.21);
    assert.equal((await market("?campus=hcmus-nvc&radius=2")).total, 0);
    assert.equal((await market("?campus=hcmus-nvc&radius=3")).total, 1);
  });
  const { expiresAt, publishedAt } = live.listings[0];
  assert.equal(Date.parse(expiresAt) - Date.parse(publishedAt), 30 * 86400000);
  await read(post({ action: "PAUSE", ...(await current()) }));
  await read(call(detail), 404);
  await read(call(detail + "/photos/0"), 404);
  await read(call(detail + "/contact", other), 404);
  assert.equal((await market()).total, 0);
  await read(call(cover), 404);
  await read(post({ ...data, current: await current() }));
  assert.equal((await room()).listings[0].expiresAt, expiresAt);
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
  assert.equal((await market()).total, 1);
  assert.equal((await market("?by=" + today)).total, 0);
  await update({ confirmedMoveOutDate: null });
  assert.equal((await market()).total, 0);
  await update({ confirmedMoveOutDate: date(10) });
  await t.test(
    "11B · sort and paginate without duplicate listings",
    async () => {
      const shared = [photos[0]];
      for (let i = 0; i < 2; i++) {
        const { id: mediaId } = await db.mediaAsset.create({
          data: {
            uploaderId: owner.id,
            storageKey: randomUUID() + ".webp",
            sizeBytes: 10n,
            mimeType: "image/webp",
          },
        });
        await db.propertyMedia.create({
          data: { propertyId: property.id, mediaId, sortOrder: 3 + i },
        });
        shared.push(mediaId);
      }
      for (let i = 0; i < 12; i++) {
        const second = await db.unit.create({
          data: {
            propertyId: property.id,
            code: "B" + i,
            area: 25,
            maxOccupants: 3,
            suggestedRent: 2500000,
          },
        });
        await read(
          call(path + "/" + second.id, mine, "POST", {
            ...data,
            photos: shared,
            askingRent: String(2500000 + i),
          }),
        );
      }
      const first = await market("?sort=asc"),
        last = await market("?sort=asc&page=2");
      assert.equal(first.total, 13);
      assert.equal(first.items.length, 12);
      assert.equal(first.items[0].rent, "2500000");
      assert.equal(last.items[0].rent, "3200000");
      assert.equal(
        new Set([...first.items, ...last.items].map((r) => r.slug)).size,
        13,
      );
      assert.equal((await market("?sort=desc")).items[0].rent, "3200000");
      const secondSite = await db.property.create({
        data: {
          ownerId: owner.id,
          name: "Khu khác",
          type: "BOARDING_HOUSE",
          addressLine: "Test",
          provinceCode: "01",
          wardCode: "00004",
          defaultRentTiming: "PREPAID",
          latitude: 10.7629,
          longitude: 106.6822,
        },
      });
      const otherUnit = await db.unit.create({
        data: {
          propertyId: secondSite.id,
          code: "Z01",
          area: 25,
          maxOccupants: 3,
          suggestedRent: 2500000,
        },
      });
      const otherMedia = [];
      for (let i = 0; i < 3; i++) {
        const { id: mediaId } = await db.mediaAsset.create({
          data: {
            uploaderId: owner.id,
            storageKey: randomUUID() + ".webp",
            sizeBytes: 10n,
            mimeType: "image/webp",
          },
        });
        await db.unitMedia.create({
          data: { unitId: otherUnit.id, mediaId, sortOrder: i },
        });
        otherMedia.push(mediaId);
      }
      await read(
        call(path + "/" + otherUnit.id, mine, "POST", {
          ...data,
          photos: otherMedia,
          title: "Gần trường thứ hai",
        }),
      );
      const near = "?campus=hcmus-nvc&sort=distance";
      assert.equal((await market(near)).items[0].title, "Gần trường thứ hai");
      assert.equal((await market(near + "&radius=1")).total, 1);
      assert.equal((await market(near + "&radius=3")).total, 14);
      assert.equal((await market(near + "&radius=3&page=2")).items.length, 2);
    },
  );
});
