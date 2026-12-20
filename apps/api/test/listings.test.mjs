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
        "rating",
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
      await marketTest.test(
        "13C · rating totals, anonymity, exclusions and pagination",
        async (reviewsTest) => {
          const path = detail + "/reviews";
          const before = await read(call(path));
          assert.equal(before.total, 0);
          assert.equal(before.averages.overallRating, null);
          assert.equal((await read(call(detail))).rating, null);
          await read(call(path + "?page=0"), 400);
          const lease = await db.contract.create({
            data: {
              unitId: unit.id,
              code: "reviews",
              createdById: owner.id,
              status: "ENDED",
              startDate: date(-70),
              actualMoveInDate: date(-70),
              actualMoveOutDate: date(-10),
              depositRequired: 0,
              rentTiming: "PREPAID",
              paymentDueDay: 5,
              rentProration: "ACTUAL_DAYS",
              unitSnapshot: {},
              landlordSnapshot: {},
            },
          });
          const seed = async (i, status = "PUBLISHED") => {
            const person = await db.user.create({
              data: {
                email: "review" + i + "@example.test",
                fullName: i === 0 ? "Tên bí mật" : "Nguyễn An",
                passwordHash: "unused",
              },
            });
            const resident = await db.resident.create({
              data: {
                ownerId: owner.id,
                userId: person.id,
                fullName: "Test",
                linkedAt: date(-70),
              },
            });
            const member = await db.contractMember.create({
              data: {
                contractId: lease.id,
                residentId: resident.id,
                moveInDate: date(-70),
                moveOutDate: date(-10),
                confirmationStatus: "CONFIRMED",
                confirmedAt: date(-70),
                confirmedById: person.id,
              },
            });
            return db.review.create({
              data: {
                propertyId: property.id,
                authorId: person.id,
                contractMemberId: member.id,
                verifiedAt: date(-8),
                verifiedStayDays: 60,
                overallRating: i === 0 ? 5 : 3,
                landlordRating: 4,
                securityRating: i === 0 ? 2 : 3,
                utilityTransparencyRating: 5,
                wifiRating: i === 0 ? null : 4,
                content:
                  i === 0
                    ? "Yên tĩnh Test 0901234567 abc@example.test"
                    : i === 1
                      ? null
                      : "Nhận xét " + i,
                isAnonymous: i === 0,
                status,
                createdAt: date(-8 + i),
              },
            });
          };
          const first = await seed(0);
          const one = await read(call(path));
          assert.equal(one.wifiCount, 0);
          assert.equal(one.averages.wifiRating, null);
          assert.equal(one.items[0].author, "Cư dân ẩn danh");
          const received = await read(call("/reviews/received", mine));
          assert.equal(received.items[0].author, "Cư dân ẩn danh");
          assert.doesNotMatch(
            JSON.stringify(received),
            /bí mật|authorId|contractMemberId|example.test/,
          );
          await read(
            call("/reviews/" + first.id + "/reply", mine, "PATCH", {
              updatedAt: received.items[0].updatedAt,
              reply: "Cảm ơn bạn",
            }),
          );
          assert.equal(
            (await read(call(path))).items[0].landlordReply,
            "Cảm ơn bạn",
          );
          assert.doesNotMatch(
            JSON.stringify(one),
            /bí mật|Test|0901|example|authorId|contract|propertyId|verifiedStayDays|isAnonymous/i,
          );
          const second = await seed(1);
          await seed(2, "HIDDEN");
          await seed(3, "REMOVED");
          await seed(4, "UNDER_REVIEW");
          const response = await call(path);
          assert.match(response.headers.get("cache-control"), /no-store/);
          const result = await read(response);
          assert.equal(result.total, 2);
          assert.equal(result.items.length, 2);
          assert.equal(result.items[0].author, "An");
          assert.equal(result.wifiCount, 1);
          assert.deepEqual(result.averages, {
            overallRating: 4,
            landlordRating: 4,
            securityRating: 2.5,
            utilityTransparencyRating: 5,
            wifiRating: 4,
          });
          assert.deepEqual((await market()).items[0].rating, {
            count: 2,
            overall: 4,
          });
          assert.deepEqual((await read(call(detail))).rating, {
            count: 2,
            overall: 4,
          });
          await db.review.update({
            where: { id: first.id },
            data: { status: "HIDDEN" },
          });
          assert.deepEqual((await market()).items[0].rating, {
            count: 1,
            overall: 3,
          });
          await db.review.update({
            where: { id: second.id },
            data: { removedAt: new Date() },
          });
          assert.equal((await read(call(path))).total, 0);
          await db.review.updateMany({
            where: { propertyId: property.id },
            data: { status: "PUBLISHED", removedAt: null },
          });
          await seed(5);
          assert.equal((await read(call(path))).items.length, 5);
          const page2 = await read(call(path + "?page=2"));
          assert.equal(page2.items.length, 1);
          assert.equal(page2.items[0].author, "Cư dân ẩn danh");
          assert.equal(page2.total, 6);
          await reviewsTest.test(
            "13E · report races, moderation and notices",
            async () => {
              const endpoint = "/reviews/" + first.id + "/reports";
              const queue = "/admin/review-reports";
              const report = (token) =>
                call(endpoint, token, "POST", {
                  reason: "SPAM",
                  description: "Mô tả riêng",
                });
              const list = async () => read(call(queue, admin));
              const resolve = (item, action, extra = {}) =>
                call(queue + "/" + item.id, admin, "PATCH", {
                  reviewVersion: item.review.updatedAt,
                  updatedAt: item.updatedAt,
                  action,
                  note: "Ghi chú nội bộ",
                  ...extra,
                });
              await read(report(null), 401);
              await read(report(admin), 403);
              await read(call(queue, other), 403);
              await read(
                call(endpoint, mine, "POST", { reason: "FAKE_LISTING" }),
                400,
              );
              const submitted = await Promise.all([report(mine), report(mine)]);
              assert.deepEqual(
                submitted.map((r) => r.status).sort(),
                [201, 409],
              );
              await read(report(other), 201);
              assert.equal((await read(call(path))).total, 6);
              const a = await list();
              assert.equal(a.total, 2);
              const overview = () => read(call("/admin/dashboard", admin));
              assert.equal((await overview()).reports.pending, 2);
              assert.equal(a.items[0].review.author.fullName, "Tên bí mật");
              await read(resolve(a.items[0], "KEEP", { note: " " }), 400);
              await read(
                resolve(a.items[0], "KEEP", {
                  reviewVersion: date(-30).toISOString(),
                }),
                409,
              );
              await read(resolve(a.items[0], "KEEP"));
              assert.equal((await list()).total, 1);
              assert.equal((await read(call(path))).total, 6);
              await read(report(mine), 201);
              const b = await list();
              const decisions = await Promise.all(
                b.items.map((r) => resolve(r, "HIDE")),
              );
              assert.deepEqual(
                decisions.map((r) => r.status).sort(),
                [200, 409],
              );
              assert.equal((await list()).total, 0);
              const summary = await overview();
              assert.deepEqual(summary.reports, {
                pending: 0,
                investigating: 0,
                resolved: 2,
                dismissed: 1,
              });
              assert.ok(
                summary.logs.recent.some(
                  (e) => e.action === "REVIEW_REPORT_HIDE",
                ),
              );
              assert.equal((await read(call(path))).total, 5);
              assert.equal((await market()).items[0].rating.count, 5);
              await read(report(other), 404);
              const notices = "/reviews/notices";
              const box = await read(call(notices, other));
              assert.equal(box.unread, 1);
              assert.doesNotMatch(
                JSON.stringify(box),
                /nội bộ|bí mật|Mô tả riêng|reporterId/,
              );
              const mark = (t) =>
                call(notices + "/" + box.items[0].id + "/read", t, "PATCH");
              await read(mark(mine), 404);
              await read(mark(other));
              await read(mark(other));
              assert.equal((await read(call(notices, other))).unread, 0);
              assert.equal(
                await db.notification.count({
                  where: { type: "REVIEW", userId: first.authorId },
                }),
                2,
              );
              assert.equal(
                await db.auditLog.count({
                  where: { action: "REVIEW_REPORT_HIDE" },
                }),
                2,
              );
            },
          );
        },
      );
      await db.listing.update({
        where: { id },
        data: { publishedAt: date(-31), expiresAt: date(-1) },
      });
      assert.equal((await market()).total, 0);
      await read(call(cover), 404);
      await read(call(detail + "/reviews"), 404);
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
  await t.test(
    "11E · private favorites, moderation, stale writes and hidden content",
    async () => {
      const fav = "/favorites/" + live.listings[0].slug;
      const list = (token) => read(call("/favorites", token));
      const review = "/admin/listings";
      await read(call(fav, null, "PUT"), 401);
      await read(call(review, other), 403);
      for (const r of await Promise.all([
        call(fav, other, "PUT"),
        call(fav, other, "PUT"),
      ]))
        await read(r);
      assert.equal((await list(other)).total, 1);
      assert.equal((await list(mine)).total, 0);
      assert.equal((await read(call(fav, other))).saved, true);
      const row = (await read(call(review, admin))).items[0];
      const url = review + "/" + row.id;
      const block = {
        action: "BLOCK",
        updatedAt: row.updatedAt,
        reason: "Sai thông tin",
      };
      await read(call(url, mine, "PATCH", block), 403);
      await read(call(url, admin, "PATCH", { ...block, reason: " " }), 400);
      const visit = await db.appointment.create({
        data: {
          listingId: row.id,
          requesterId: user.id,
          landlordId: owner.id,
          status: "CONFIRMED",
          startAt: new Date(Date.now() + 86400000),
          endAt: new Date(Date.now() + 88200000),
        },
      });
      await read(call(url, admin, "PATCH", block));
      await read(call(detail + "/reviews"), 404);
      assert.equal(
        (await db.appointment.findUniqueOrThrow({ where: { id: visit.id } }))
          .status,
        "CANCELLED",
      );
      assert.equal(
        await db.notification.count({
          where: {
            type: "APPOINTMENT",
            deduplicationKey: { startsWith: visit.id },
          },
        }),
        2,
      );
      await read(call(url, admin, "PATCH", block), 409);
      assert.equal((await market()).total, 0);
      for (const path of [
        detail,
        cover,
        detail + "/photos/0",
        detail + "/contact",
      ])
        await read(call(path, other), 404);
      assert.equal((await room()).listings[0].moderationReason, block.reason);
      assert.equal(
        (await read(call("/admin/dashboard", admin))).listings.blocked,
        1,
      );
      await read(post({ ...data, current: await current() }), 409);
      await read(call(fav, mine, "PUT"), 404);
      assert.deepEqual((await list(other)).items[0], {
        slug: row.slug,
        rent: null,
        title: null,
      });
      await read(call(fav, other, "DELETE"));
      await read(call(fav, other, "DELETE"));
      assert.equal((await list(other)).total, 0);
      const locked = (await read(call(review + "?status=BLOCKED", admin)))
        .items[0];
      assert.equal(
        (
          await read(
            call(url, admin, "PATCH", {
              updatedAt: locked.updatedAt,
              action: "UNBLOCK",
              reason: "Đã đối chiếu",
            }),
          )
        ).status,
        "PAUSED",
      );
      assert.equal((await market()).total, 0);
      assert.equal(
        await db.auditLog.count({
          where: {
            entityId: id,
            action: { in: ["LISTING_BLOCK", "LISTING_UNBLOCK"] },
          },
        }),
        2,
      );
      await read(post({ ...data, current: await current() }));
      assert.equal((await market()).total, 1);
    },
  );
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
  await t.test(
    "11E · expired during moderation, manual renewal and saved history",
    async () => {
      const adminPath = "/admin/listings";
      const row = (
        await read(
          call(
            adminPath + "?q=" + encodeURIComponent("Gần trường thứ hai"),
            admin,
          ),
        )
      ).items[0];
      const path = adminPath + "/" + row.id;
      const saved = "/favorites/" + row.slug;
      await read(call(saved, other, "PUT"));
      await read(
        call(path, admin, "PATCH", {
          action: "BLOCK",
          reason: "Kiểm tra",
          updatedAt: row.updatedAt,
        }),
      );
      const blocked = await db.listing.update({
        where: { id: row.id },
        data: { publishedAt: date(-31), expiresAt: date(-1) },
      });
      const response = await read(
        call(path, admin, "PATCH", {
          action: "UNBLOCK",
          reason: "Đã kiểm tra",
          updatedAt: blocked.updatedAt.toISOString(),
        }),
      );
      assert.equal(response.status, "EXPIRED");
      await read(call("/market/" + row.slug), 404);
      const expired = await db.listing.findUniqueOrThrow({
        where: { id: row.id },
      });
      const photos = await db.listingMedia.findMany({
        where: { listingId: row.id },
        orderBy: { sortOrder: "asc" },
      });
      await read(
        call("/owner/listings/" + expired.unitId, mine, "POST", {
          ...data,
          title: row.title,
          photos: photos.map((m) => m.mediaId),
          current: { id: row.id, updatedAt: expired.updatedAt.toISOString() },
        }),
      );
      const renewed = await db.listing.findUniqueOrThrow({
        where: { id: row.id },
      });
      assert.equal(renewed.status, "PUBLISHED");
      assert.equal(
        +renewed.expiresAt - Number(renewed.publishedAt),
        30 * 86400000,
      );
      assert.equal(
        (await read(call("/favorites", other))).items[0].title,
        row.title,
      );
      await read(call(saved, other, "DELETE"));
    },
  );
});
