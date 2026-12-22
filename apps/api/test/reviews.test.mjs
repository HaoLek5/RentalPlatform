import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";

import { adminFixture } from "./admin-fixture.mjs";

test(
  "15B · public reviews and moderation are retired",
  { timeout: 90000 },
  async (t) => {
    const server = createServer().listen(0, "127.0.0.1");
    await once(server, "listening");
    const port = server.address().port;
    server.close();
    const fixture = await adminFixture(t, port);
    const { api, origin } = fixture;
    for (const url of [
      "/reviews/mine",
      "/reviews/eligibility",
      "/reviews/notices",
      "/admin/review-reports",
      "/admin/listings",
      "/favorites",
      "/market",
    ]) {
      assert.equal(
        (
          await fetch(api + url, {
            headers: { origin, "X-Rental-Client": "web" },
          })
        ).status,
        404,
        url,
      );
    }
    const [result] = await fixture.db
      .$queryRaw`SELECT to_regnamespace('archive') IS NULL AND to_regclass('public."ResidentInvitation"') IS NULL AND NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public' AND ((table_name='Resident' AND column_name IN ('linkedAt','userId')) OR (table_name='User' AND column_name='preferredMode'))) AS removed`;
    assert.equal(result.removed, true);
  },
);
