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
      await page.getByRole("link", { name: "Tạo tài khoản" }).waitFor();
      await widths(page);
      assert.equal(await page.locator('a[href^="/tin/"]').count(), 0);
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
      if (role === "landlord") {
        await page.goto(base + "/listings");
        await page.getByRole("button", { name: /A02/ }).first().click();
        const link = page
          .getByRole("link", { name: "Xem trang phòng" })
          .first();
        const activate = page.getByRole("button", {
          name: "Tạo liên kết riêng",
        });
        await link.or(activate).first().waitFor();
        if (await activate.isVisible()) {
          console.log(
            "A02 chưa bật liên kết. Kiểm tra quyền riêng tư của mẫu cũ.",
          );
          assert.equal(await link.count(), 0);
        } else {
          const guest = await browser.newPage({
            viewport: { width: 375, height: 840 },
          });
          try {
            await guest.goto(base + (await link.getAttribute("href")));
            await guest
              .getByRole("heading", { name: /Phòng mẫu A02/ })
              .first()
              .waitFor();
            await widths(guest);
          } finally {
            await guest.close();
          }
        }
      }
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
