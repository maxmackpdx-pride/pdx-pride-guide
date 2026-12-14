import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
const boardActions = [
  ["My Hoüz", "Browse available rooms", "houz", "Rooms"],
  ["My Hoüz", "Meet people looking for a room", "houz", "Looking"],
  ["My Hoüz", "Find a group starting a household", "houz", "Forming"],
  ["Gigz", "See who’s hiring", "gigz", "Find work"],
  ["Gigz", "Find talent for your event", "gigz", "Talent"],
  ["Gigz", "Browse all gigs", "gigz", null],
  ["Glitz", "Find free stuff on Giftz", "boardz", "Giving"],
  ["Glitz", "Shop secondhand on Sellz", "boardz", "Sellz"],
  ["Glitz", "See what people need", "boardz", "In search of"],
];

test("Guest tour board links open the requested feed and Back restores the slide", {
  timeout: 120_000, skip: !baseURL && "Set ZAYLIST_LOCAL_PREVIEW to a local build",
}, async t => {
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname));
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    reducedMotion: "reduce", serviceWorkers: "block",
  });
  await isolateMobilePreview(page);
  page.setDefaultTimeout(12_000);
  assert.equal((await page.goto("/", { waitUntil: "domcontentloaded" })).status(), 200);
  await page.locator('[data-stop="half"] .world-tour').waitFor();
  await page.locator(".mobile-home__grip").press("ArrowUp");
  await page.locator('[data-stop="full"] .world-tour').waitFor();
  const drawer = page.locator("#home-drawer");
  const slide = drawer.locator(".world-tour article[aria-hidden=false]");
  for (const [title, action, world, filter] of boardActions) {
    for (let i = 0; i < 13 && await slide.getAttribute("aria-label") !== title; i++) {
      await drawer.getByRole("button", { name: "Next world", exact: true }).tap();
    }
    const link = slide.getByRole("link", { name: action, exact: true });
    await link.tap();
    await drawer.locator('[data-market="' + world + '"]').waitFor();
    assert.equal(await page.locator("header.site-header, nav.z-mobile-dock, .site-hub-mobile-bar").count(), 0);
    if (filter) {
      assert.equal(await drawer.getByRole("button", { name: filter, exact: true }).getAttribute("aria-pressed"), "true", action);
    } else {
      assert.equal(await drawer.getByRole("heading", { name: "Gigz board" }).count(), 1, action);
    }
    await page.goBack({ waitUntil: "domcontentloaded" });
    await link.waitFor();
    assert.equal(await slide.getAttribute("aria-label"), title, action);
  }
});
