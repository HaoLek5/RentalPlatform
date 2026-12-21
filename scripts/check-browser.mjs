import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
if (
  !existsSync(".local/sample/data/postmaster.pid") ||
  process.env.NODE_ENV === "production"
)
  throw Error("Start pnpm review:sample first");
const accounts = JSON.parse(
  readFileSync(".local/sample/accounts.json", "utf8"),
);
const base = "http://localhost:3000";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const failures = [];
async function widths(page) {
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 840 });
    await page.evaluate(() => document.fonts.ready);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
      page.url() + " at " + width + "px",
    );
  }
}
async function check(role) {
  const page = await browser.newPage({ viewport: { width: 375, height: 840 } });
  page.setDefaultTimeout(20000);
  page.on("response", (r) => {
    if (
      r.status() >= 400 &&
      !(r.status() === 401 && r.url().includes("/auth/refresh"))
    )
      failures.push([new URL(r.url()).pathname, r.status()]);
  });
  page.on("pageerror", (e) => failures.push([role, e.name]));
  try {
    if (role === "public") {
      await page.goto(base);
      const link = page
        .locator('a[href^="/tin/phong-mau-vuon-xanh-a02"]')
        .first();
      await link.waitFor();
      await widths(page);
      await link.click();
      await page.waitForURL("**/tin/phong-mau-vuon-xanh-a02*");
      await page
        .getByRole("heading", { name: /Phòng mẫu A02/ })
        .first()
        .waitFor();
      await page.waitForFunction(() =>
        Array.from(document.images).some((i) => i.naturalWidth === 960),
      );
      await widths(page);
      return;
    }
    const { email, password } = accounts[role];
    assert.equal(email, role + "@sample.test");
    await page.goto(base + "/login");
    await page.locator("[name=email]").fill(email);
    await page.locator("[name=password]").fill(password);
    await page.locator("form button:not([type=button])").click();
    await page.waitForURL(role === "admin" ? "**/admin" : "**/account");
    if (role === "admin") {
      const heading = page.getByText("Tổng quan hệ thống");
      await heading.waitFor();
      await widths(page);
      for (const [target, url] of [
        [/Tin đăng còn hạn/, "listings"],
        [/Xem báo cáo/, "review-reports"],
        [/Xem nhật ký/, "audit-logs"],
        [/hoạt động ·/, "users"],
      ]) {
        const done = page.waitForResponse((r) =>
          r.url().includes("/admin/" + url),
        );
        await page.getByRole("button", { name: target }).click();
        assert.equal((await done).status(), 200);
        await page
          .getByRole("button", { name: "Tổng quan", exact: true })
          .click();
        await heading.waitFor();
      }
    } else {
      for (const [path, match] of role === "landlord"
        ? [
            ["dashboard", "Sửa vòi nước"],
            ["finance", "3.200.000"],
            ["contracts", "HD-MAU-A01"],
            ["maintenance", "Sửa vòi nước"],
          ]
        : [["tenancy", "HD-MAU-A01"]]) {
        await page.goto(base + "/" + path);
        await page
          .getByText(match, { exact: false })
          .first()
          .waitFor({ state: "attached" });
        await widths(page);
      }
    }
  } finally {
    await page.close();
  }
}
try {
  for (const role of ["public", "admin", "landlord", "tenant"]) {
    await check(role);
    assert.deepEqual(failures, []);
    console.log(role, "1280px + 375px OK");
  }
} finally {
  await browser.close();
}
