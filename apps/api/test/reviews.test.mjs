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
    const { api, origin } = await adminFixture(t, port);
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
  },
);
