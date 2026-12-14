import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
test("Needz provider cards and guided results return to the same search, scroll and guide", {
  skip: !baseURL && "Set ZAYLIST_LOCAL_PREVIEW to the built app",
  timeout: 120_000,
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
  page.setDefaultTimeout(22_000);
  const navigation = { waitUntil: "domcontentloaded" };
  const drawer = page.locator("#home-drawer");
  const search = drawer.getByRole("searchbox", { name: "Search services or organizations" });
  const close = page.getByRole("button", { name: "Close resource" });
  const dialog = page.getByRole("dialog");
  const area = drawer.getByRole("combobox", { name: "Service area" });
  assert.equal((await page.goto("/?drawer=needz", navigation)).status(), 200);
  const source = page.url();
  await area.selectOption("OR");
  await search.fill("Portland");
  const card = drawer.locator(".bdis-service > button:first-child").nth(7);
  await card.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const name = await card.locator("strong").innerText();
  const provider = dialog.getByRole("heading", { name, exact: true });
  await card.scrollIntoViewIfNeeded();
  const scroll = await drawer.evaluate(node => node.scrollTop);
  assert.ok(scroll > 0);
  await card.tap();
  await provider.waitFor();
  const selected = page.url();
  assert.ok(new URL(selected).searchParams.get("resource"), "Opening a provider must select its ID");
  assert.equal(new URL(selected).searchParams.has("q"), false, "Do not copy private searches to shared links");
  for (const browserBack of [true, false]) {
    if (browserBack) await page.goBack();
    else await close.tap();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(page.url(), source);
    assert.equal(await search.inputValue(), "Portland");
    assert.equal(await area.inputValue(), "OR");
    assert.ok(Math.abs(await drawer.evaluate(node => node.scrollTop) - scroll) <= 2);
    await page.goForward();
    await provider.waitFor();
  }
  assert.equal((await page.reload(navigation)).status(), 200);
  await provider.waitFor();
  await page.goto("about:blank");
  assert.equal((await page.goto(selected, navigation)).status(), 200);
  await provider.waitFor();
  await close.tap();
  await search.waitFor();
  assert.equal(page.url(), source);
  assert.equal((await page.goto("/needz", navigation)).status(), 200);
  await drawer.locator(".ng-menu button").first().tap();
  const guide = drawer.locator(".needz-guides h2");
  const title = await guide.innerText();
  await drawer.getByRole("button", { name: "Provider details" }).first().tap();
  await close.waitFor();
  assert.ok(new URL(page.url()).searchParams.get("resource"));
  await close.tap();
  await drawer.locator(".ng-back").waitFor();
  assert.equal(await guide.innerText(), title);

  const communities = await (await page.request.get("/api/communities")).json();
  const community = communities.find(row => row.visibility === "public");
  assert.ok(community);
  await search.fill(community.name);
  // A warm visit resolves the community after the dialog has already
  // focused. Replacing that dialog can trigger an immediate Back on WebKit.
  await page.evaluate(() => {
    document.addEventListener("focusin", function remember(event) {
      const dialog = event.target.closest('[role="dialog"]');
      if (!dialog) return;
      dialog.dataset.initialProviderFocus = "true";
      document.removeEventListener("focusin", remember, true);
    }, true);
  });
  await drawer.locator(".bdis-service").getByText(community.name, { exact: true }).tap();
  await dialog.getByRole("heading", { name: community.name, exact: true }).waitFor();
  assert.equal(await dialog.getAttribute("data-initial-provider-focus"), "true");
  assert.ok(await dialog.evaluate(node => node.contains(document.activeElement)));
  assert.equal(new URL(page.url()).searchParams.get("community"), community.slug);
  await page.goBack();
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await search.inputValue(), community.name);
  assert.equal(await page.locator("header.site-header, nav.z-mobile-dock").count(), 0);
});
