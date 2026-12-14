import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const preview = process.env.ZAYLIST_LOCAL_PREVIEW;
const options = { skip: !preview && "Set ZAYLIST_LOCAL_PREVIEW to the local built app", timeout: 90_000 };
const legacy = "header.site-header, nav.z-mobile-dock";

async function phone(t) {
  assert.ok(["127.0.0.1", "localhost"].includes(new URL(preview).hostname));
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ baseURL: preview, viewport: {width: 390, height: 844},
    isMobile: true, hasTouch: true, reducedMotion: "reduce", serviceWorkers: "block" });
  await isolateMobilePreview(page);
  page.setDefaultTimeout(15_000);
  return page;
}

for (const entry of ["/scenez", "/?drawer=scenez"]) {
  test(`Scenez from ${entry} keeps the selected scene and restores search and scroll on Back`, options, async t => {
    const page = await phone(t);
    assert.equal((await page.goto(entry, { waitUntil: "domcontentloaded" })).status(), 200);
    const source = page.url();
    const search = page.getByRole("searchbox", {name: "Search scenes"});
    const body = page.locator(".mobile-home__body");
    const card = page.locator(".bdis-summary").nth(5);
    const heading = page.locator(".bdis-scene-detail h2");
    const close = page.getByRole("button", {name: "Back to scenes"});
    await search.fill("a");
    await card.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const name = await card.locator("strong").textContent();
    const checkDetail = async () => {
      await heading.waitFor();
      assert.equal(await heading.textContent(), name);
      assert.equal(await page.locator(legacy).count(), 0);
    };
    for (const browserBack of [true, false]) {
      await card.scrollIntoViewIfNeeded();
      const scroll = await body.evaluate(el => el.scrollTop);
      assert.ok(scroll > 0);
      await card.tap();
      await checkDetail();
      assert.notEqual(page.url(), source, "Opening a scene must create a distinct location");
      if (browserBack) await page.goBack();
      else await close.tap();
      await search.waitFor();
      assert.equal(page.url(), source);
      assert.equal(await search.inputValue(), "a");
      assert.ok(Math.abs(await body.evaluate(el => el.scrollTop) - scroll) < 2);
      assert.equal(await heading.count(), 0);
      assert.equal(await page.locator(legacy).count(), 0);
    }
    await page.goForward();
    await checkDetail();
    const shared = page.url();
    const workspace = await page.getByRole("link", {name: "Full scene page"}).getAttribute("href");
    assert.equal(workspace, "/z/" + encodeURIComponent(new URL(shared).searchParams.get("community")));
    assert.equal((await page.reload({waitUntil: "domcontentloaded"})).status(), 200);
    await checkDetail();
    await page.goto("about:blank");
    assert.equal((await page.goto(shared, {waitUntil: "domcontentloaded"})).status(), 200);
    await checkDetail();
    await close.tap();
    await search.waitFor();
    assert.equal(page.url(), source);
    assert.equal(await heading.count(), 0);
    const next = page.locator(".bdis-scene").first();
    const nextName = await next.locator("strong").textContent();
    assert.notEqual(nextName, name);
    await next.locator(".bdis-action").tap();
    await heading.waitFor();
    assert.equal(await heading.textContent(), nextName);
    await page.keyboard.press("Escape");
    await search.waitFor();
    assert.equal(page.url(), source);
  });
}

test("Eventz Back restores the exact scene or full community page that opened the meetup", options, async t => {
  const page = await phone(t);
  const scene = (await (await page.request.get("/api/communities")).json()).find(row => row.visibility === "public");
  const event = await (await page.request.get("/api/events/-901000")).json();
  const url = "/events/-901000/the-locker-room";
  // The isolated seed has no guaranteed upcoming meetup. Supply only its
  // association, using real scene, event and document responses.
  await page.route(path => path.pathname === "/api/communities/" + encodeURIComponent(scene.slug), async route => {
    const response = await route.fetch();
    const data = await response.json();
    await route.fulfill({response, json: {...data, events: {...data.events, upcoming: [{...event, url}]},
      related: [...data.related, {type: "event", id: event.id, name: event.title, url}]}});
  });
  async function checkReturn(link) {
    await link.waitFor();
    const source = page.url();
    await link.tap();
    const detail = page.locator(".ezb-detail");
    await detail.getByRole("heading", {name: event.title, exact: true}).waitFor();
    assert.equal(new URL(page.url()).pathname, url);
    await detail.getByRole("button", {name: "Back", exact: true}).tap();
    await detail.waitFor({state: "hidden"});
    assert.equal(page.url(), source);
    await link.waitFor();
    assert.equal(await page.locator(legacy).count(), 0);
  }
  assert.equal((await page.goto("/scenez?q=" + encodeURIComponent(scene.name))).status(), 200);
  await page.locator(".bdis-summary").first().tap();
  await checkReturn(page.locator(".bdis-scene-detail a").filter({hasText: event.title}));
  assert.equal(await page.locator(".bdis-scene-detail h2").textContent(), scene.name);
  await page.getByRole("link", {name: "Full scene page"}).tap();
  const upcoming = page.getByRole("button", {name: /Upcoming events/});
  await upcoming.tap();
  assert.equal(new URL(page.url()).pathname, "/z/" + scene.slug);
  await checkReturn(page.locator(".z-community-event").filter({hasText: event.title}));
  await checkReturn(page.locator(".z-community-panel a").filter({hasText: event.title}));
  assert.equal(await upcoming.getAttribute("aria-current"), "page");
  await page.goBack();
  assert.equal(await page.locator(".bdis-scene-detail h2").textContent(), scene.name);
  assert.equal(await page.locator(legacy).count(), 0);
});
