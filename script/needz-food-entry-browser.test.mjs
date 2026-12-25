import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;

for (const [width, path] of [
  [402, "/b/?drawer=needz&cat=food&zip=97215"],
  [1366, "/needz?need=food&zip=97215"],
]) test("Needz accepts a ZIP prefill privately and waits for submit at " + width, {
  timeout: 90_000,
  skip: (!baseURL || process.env.LOCAL_PREVIEW !== "1") && "Needs an isolated local preview",
}, async t => {
  assert.match(baseURL, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--disable-background-networking", "--disable-webgl"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    baseURL, viewport: { width, height: 874 }, isMobile: width === 402,
    reducedMotion: "reduce", serviceWorkers: "block",
  });
  page.setDefaultTimeout(15_000);
  await isolateMobilePreview(page);
  const sent = [];
  await page.route("**/api/food-resources?*", route => {
    const url = new URL(route.request().url());
    sent.push(Object.fromEntries(url.searchParams));
    return route.fulfill({ json: {
      resources: [], totalPages: 1, total: 0, page: 1, type: "groceries",
      zip: "97215", stale: false, fetchedAt: "2026-12-23T14:30:00Z", sourceUrl: "https://example.invalid",
    } });
  });
  await page.goto(path, { waitUntil: "domcontentloaded" });
  const food = page.getByRole("region", { name: "Food Finder" });
  await food.waitFor();
  await page.waitForURL(url => !url.searchParams.has("zip"));
  await page.evaluate(() => document.fonts.ready);
  const input = food.getByLabel("ZIP code");
  assert.equal(await input.inputValue(), "97215");
  assert.deepEqual(sent, []);
  assert.doesNotMatch(await food.getByRole("link", { name: /are you safe/i }).getAttribute("href"), /zip|97215/);
  await food.getByRole("button", { name: /^find food$/i }).click();
  await food.getByText(/try another food type/i).waitFor();
  assert.deepEqual(sent, [{ zip: "97215", type: "groceries", page: "1" }]);
  await input.fill("98660");
  assert.equal(await food.getByText(/try another food type/i).count(), 0);
  assert.equal(sent.length, 1);
  assert.doesNotMatch(page.url(), /zip|98660|97215/);
});
