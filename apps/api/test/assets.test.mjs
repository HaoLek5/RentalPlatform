import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import sharp from "sharp";
import { adminFixture } from "./admin-fixture.mjs";

test(
  "Phase 5C · options and private galleries",
  { timeout: 90000 },
  async (t) => {
    const server = createServer().listen(0, "127.0.0.1");
    await once(server, "listening");
    const port = server.address().port;
    server.close();
    const mediaDir = await mkdtemp(join(tmpdir(), "rental-media-"));
    t.after(() => rm(mediaDir, { recursive: true, force: true }));
    const { db, api, origin, bootstrap, password, owner, user, pending } =
      await adminFixture(t, port, { mediaDir, ruleCodes: "PETS" });
    const call = (path, token, method = "GET", data) => {
      const multipart = data instanceof FormData;
      return fetch(api + path, {
        method,
        headers: {
          origin,
          ...(multipart ? {} : { "Content-Type": "application/json" }),
          "X-Rental-Client": "web",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        body: multipart ? data : JSON.stringify(data),
      });
    };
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
    const get = (path) => read(call(path, mine));
    const post = (path, data) => read(call(path, mine, "POST", data), 201);
    const p = await post("/properties", {
      name: "Nhà A",
      type: "BOARDING_HOUSE",
      addressLine: "12 Ngõ Thử Nghiệm",
      provinceCode: "01",
      wardCode: "00004",
      defaultRentTiming: "POSTPAID",
    });
    const parent = "/properties/" + p.id;
    const template = { area: "20", maxOccupants: 2, suggestedRent: "5000000" };
    const room = await post(parent + "/units", { ...template, code: "A1" });
    const child = "/units/" + room.id;
    const option = async (group, code) =>
      (
        await db.masterOption.create({
          data: { group, code, name: code, createdById: pending.id },
        })
      ).id;
    const pets = await option("RULE", "PETS"),
      strict = await option("RULE", "QUIET"),
      lift = await option("BUILDING_AMENITY", "LIFT"),
      bed = await option("FURNITURE", "BED"),
      space = await option("SPACE", "LOFT");
    const options = (path) => get(path + "/options");
    const patch = (
      path,
      { updatedAt, propertyUpdatedAt },
      include = [],
      remove = [],
      exclude = [],
    ) =>
      call(path + "/options", mine, "PATCH", {
        updatedAt,
        propertyUpdatedAt,
        add: [
          ...include.map((id) => ({ id, effect: "INCLUDE" })),
          ...exclude.map((id) => ({ id, effect: "EXCLUDE" })),
        ],
        remove,
      });
    const pick = (o, id) => o.items.find((i) => i.id === id);
    const set = (id, isActive, isHidden = false) =>
      db.masterOption.update({ where: { id }, data: { isActive, isHidden } });
    await t.test("Owner scoped routes and Swagger", async () => {
      const docs = await (await fetch(api + "/docs-json")).json();
      for (const path of [parent, child])
        for (const suffix of ["/options", "/media"]) {
          for (const [token, status] of [
            [null, 401],
            [other, 404],
            [admin, 403],
          ])
            await read(call(path + suffix, token), status);
          assert.ok(
            docs.paths["/api" + path.replace(/\/[\da-f-]+$/, "/{id}") + suffix]
              ?.patch,
          );
        }
    });
    await t.test(
      "Inheritance, allowed exclusions and removing the parent rule",
      async () => {
        const start = await options(parent);
        await read(patch(parent, start, [bed]), 409);
        const selected = await read(patch(parent, start, [lift, pets, strict]));
        await read(patch(parent, start, [], [lift]), 409);
        const inherited = await options(child);
        assert.ok(
          pick(inherited, lift).effective && pick(inherited, pets).canExclude,
        );
        await read(patch(child, inherited, [], [], [strict]), 400);
        await read(patch(child, inherited, [], [], [lift]), 409);
        await read(patch(child, inherited, [lift]), 409);
        const changed = await read(patch(child, inherited, [bed], [], [pets]));
        assert.equal(pick(changed, pets).effective, false);
        assert.equal(pick(changed, bed).local, "INCLUDE");
        await read(patch(parent, selected, [], [pets]), 409);
        const noPets = await read(
          patch(parent, await options(parent), [], [pets]),
        );
        await read(patch(parent, noPets, [pets]));
        const restored = await options(child);
        assert.ok(
          pick(restored, pets).effective && !pick(restored, pets).local,
        );
        assert.equal(pick(restored, bed).local, "INCLUDE");
      },
    );
    await t.test(
      "Disabled and hidden links survive unrelated edits, no re-adding",
      async () => {
        await set(bed, false);
        const off = await options(child);
        assert.equal(pick(off, bed).state, "INACTIVE");
        assert.ok(pick(off, bed).effective);
        await set(bed, false, true);
        const after = await read(patch(child, off, [space]));
        assert.equal(pick(after, bed).state, "HIDDEN");
        assert.ok(!pick(after, bed).effective);
        assert.equal(pick(after, bed).local, "INCLUDE");
        assert.ok(!(await get("/master-options")).some((o) => o.id === bed));
        const removed = await read(patch(child, after, [], [bed]));
        await set(bed, false);
        await read(patch(child, removed, [bed]), 409);
      },
    );
    await t.test(
      "Room copy verifies active choices again at commit",
      async () => {
        const source = await get(child);
        const batch = {
          template,
          codes: ["A2"],
          copyFrom: { id: room.id, updatedAt: source.updatedAt },
          preview: true,
        };
        const url = parent + "/units/batch";
        const result = await post(url, batch);
        assert.deepEqual(
          result.copied.map((v) => v.id),
          [space],
        );
        batch.preview = false;
        batch.copyFrom.optionIds = [space];
        await set(space, false);
        await read(call(url, mine, "POST", batch), 409);
        assert.equal(await db.unit.count(), 1);
        await set(space, true);
        await post(url, batch);
        assert.equal(
          await db.unitOption.count({ where: { optionId: space } }),
          2,
        );
      },
    );
    const jpeg = await sharp({
      create: { width: 64, height: 40, channels: 3, background: "green" },
    })
      .withExif({ IFD0: { Artist: "private" } })
      .jpeg()
      .toBuffer();
    assert.ok((await sharp(jpeg).metadata()).exif);
    const upload = (path, updatedAt, bytes = jpeg, token = mine) => {
      const f = new FormData();
      f.append("updatedAt", updatedAt);
      f.append("file", new Blob([bytes], { type: "image/jpeg" }), "photo.jpg");
      return call(path + "/media", token, "POST", f);
    };
    const edit = (path, g, ids, coverId) =>
      call(path + "/media", mine, "PATCH", {
        updatedAt: g.updatedAt,
        ids,
        coverId,
      });
    const detach = (path, g, id) =>
      read(
        call(path + "/media/" + id, mine, "DELETE", { updatedAt: g.updatedAt }),
      );
    await t.test(
      "Private links, content validation, metadata removal and failed write cleanup",
      async () => {
        const empty = await get(child + "/media");
        await read(upload(child, empty.updatedAt, Buffer.from("invalid")), 400);
        await read(upload(child, empty.updatedAt, jpeg, other), 404);
        const gallery = await read(upload(child, empty.updatedAt), 201);
        assert.equal(gallery.items.length, 1);
        assert.ok(gallery.items[0].isCover && !gallery.items[0].storageKey);
        const suffix = "/media/" + gallery.items[0].id;
        for (const [token, status] of [
          [null, 401],
          [other, 404],
          [admin, 403],
        ])
          await read(call(child + suffix, token), status);
        await read(call(parent + suffix, mine), 404);
        const file = await call(child + suffix, mine);
        assert.equal(file.headers.get("content-type"), "image/webp");
        const meta = await sharp(
          Buffer.from(await file.arrayBuffer()),
        ).metadata();
        assert.equal(meta.exif, undefined);
        assert.equal(meta.width, 64);
        await read(upload(child, empty.updatedAt), 409);
        assert.equal((await readdir(mediaDir)).length, 1);
      },
    );
    await t.test(
      "Complete reorder, competing covers, detach preserves a second link",
      async () => {
        const a = await read(
          upload(parent, (await get(parent + "/media")).updatedAt),
          201,
        );
        const b = await read(upload(parent, a.updatedAt), 201);
        const [one, two] = b.items.map((i) => i.id);
        const unrelated = (await get(child + "/media")).items[0].id;
        await read(edit(parent, b, [one, unrelated], one), 409);
        await read(edit(parent, b, [one, one], one), 400);
        const writes = await Promise.all(
          [one, two].map((id) => edit(parent, b, [two, one], id)),
        );
        assert.deepEqual(writes.map((r) => r.status).sort(), [200, 409]);
        const current = await get(parent + "/media");
        assert.equal(current.items[0].id, two);
        assert.equal(current.items.filter((i) => i.isCover).length, 1);
        const cover = current.items.find((i) => i.isCover).id;
        await db.unitMedia.create({
          data: { unitId: room.id, mediaId: cover, sortOrder: 1 },
        });
        const after = await detach(parent, current, cover);
        assert.ok(after.items[0].isCover);
        assert.equal((await call(child + "/media/" + cover, mine)).status, 200);
        await read(call(parent + "/media/" + cover, mine), 404);
        await detach(parent, after, after.items[0].id);
        assert.equal((await readdir(mediaDir)).length, 2);
        assert.ok(
          (await db.mediaAsset.findUnique({ where: { id: after.items[0].id } }))
            .deletedAt,
        );
      },
    );
  },
);
