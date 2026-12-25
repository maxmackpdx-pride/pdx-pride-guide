import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import jsQR from "jsqr";
import { chromium } from "playwright";

const base = process.env.ZAYLIST_LOCAL_PREVIEW;
test(
  "desktop QR sign-in requires a signed-in phone and desktop confirmation",
  {
    skip: (!base || process.env.LOCAL_PREVIEW !== "1") && "Local preview only",
    timeout: 180000,
  },
  async (t) => {
    assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):[0-9]+$/);
    const browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1", "--disable-background-networking",
        "--disable-gpu",
        "--disable-webgl",
        "--disable-dev-shm-usage",
      ],
    });
    const pages = [];
    t.after(async () => {
      if (t.passed === false)
        for (const page of pages)
          t.diagnostic(
            (await page.locator("body").innerText())
              .slice(-380)
              .replace(/\d{6,}/g, "[digits]"),
          );
      await browser.close();
    });
    async function page(width) {
      const context = await browser.newContext({
        baseURL: base,
        viewport: { width, height: 874 },
        isMobile: width < 500,
        reducedMotion: "reduce",
        serviceWorkers: "block",
        timezoneId: "America/Los_Angeles",
      });
      await context.route("**/*", (r) =>
        r
          .request()
          .url()
          .startsWith(base + "/") || r.request().url().startsWith("data:")
          ? r.continue()
          : r.abort(),
      );
      const p = await context.newPage();
      p.setDefaultTimeout(35000);
      pages.push(p);
      return p;
    }
    const desktop = await page(1280);
    const phone = await page(320);
    const username = "v9pair" + Date.now().toString().slice(-8);
    const data = {
      username,
      displayName: username,
      email: username + "@preview.invalid",
      password: randomUUID(),
      agreedToCommunityStandards: true,
    };
    const registration = await phone.request.post("/api/auth/register", {
      data,
      headers: { Origin: base },
    });
    assert.ok(registration.ok());
    await desktop.goto("/b?drawer=hub", { waitUntil: "domcontentloaded" });
    await desktop
      .getByRole("button", { name: /join, sign in or learn/i })
      .click();
    await desktop
      .locator(".site-profile-menu__item")
      .filter({ hasText: /^sign in$/i })
      .first()
      .click();
    const start = desktop.getByRole("button", {
      name: /log in with your phone/i,
    });
    const style = await start.evaluate((el) => {
      const s = getComputedStyle(el);
      return [
        s.fontFamily,
        s.fontWeight,
        s.textTransform,
        parseFloat(s.letterSpacing) / parseFloat(s.fontSize),
      ];
    });
    assert.match(style[0], /Barlow Semi Condensed/);
    assert.deepEqual(style.slice(1), ["700", "uppercase", 0.06]);
    await start.click();
    const image = desktop.locator(".device-desktop img");
    await image.waitFor();
    const pixels = await image.evaluate(async (img) => {
      await img.decode();
      const canvas = document.createElement("canvas");
      const w = (canvas.width = img.naturalWidth),
        h = (canvas.height = img.naturalHeight);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return { w, h, rgba: Array.from(ctx.getImageData(0, 0, w, h).data) };
    });
    const qr = jsQR(Uint8ClampedArray.from(pixels.rgba), pixels.w, pixels.h);
    assert.ok(qr && qr.data.startsWith(base + "/pair-device#"));
    const digits = await desktop.locator(".device-desktop strong").innerText();
    assert.match(digits, /^\d{6}$/);
    await phone.goto(qr.data, { waitUntil: "domcontentloaded" });
    const approve = phone.getByRole("button", { name: /approve computer/i });
    await approve.waitFor();
    assert.equal(new URL(phone.url()).hash, "");
    assert.ok(await approve.isDisabled());
    for (const width of [402, 320]) {
      await phone.setViewportSize({ width, height: 874 });
      assert.ok(
        await phone.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      );
      if (process.env.V9_SCREENSHOTS)
        await phone.screenshot({
          path: join(
            process.env.V9_SCREENSHOTS,
            "device-approval-" + width + ".png",
          ),
        });
    }
    await phone.getByLabel(/six digits/i).fill(digits);
    await approve.click();
    await phone.getByText(/finish logging in/i).waitFor();
    const finish = desktop.getByRole("button", {
      name: /log in on this computer/i,
    });
    await finish.waitFor();
    assert.equal(
      await (await desktop.request.get("/api/auth/session")).json(),
      null,
    );
    await finish.click();
    await desktop.locator(".pdx-auth-panel").waitFor({ state: "hidden" });
    assert.equal(
      (await (await desktop.request.get("/api/auth/session")).json()).username,
      username,
    );
    assert.equal(
      (await (await phone.request.get("/api/auth/session")).json()).username,
      username,
    );
  },
);
