import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
const navigation = { waitUntil: "domcontentloaded" };

test("World-name bookmarks and Scenez slugs resolve on the app server and in the router", {
  skip: !baseURL && "Use a local built Express server", timeout: 180_000,
}, async t => {
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname));
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    serviceWorkers: "block", reducedMotion: "reduce",
  });
  await isolateMobilePreview(page);
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const drawer = page.locator("#home-drawer:not([inert])");
  const currentRoom = async room => {
    await page.locator('.mobile-home[data-room="' + room + '"] #home-drawer:not([inert])').waitFor();
    assert.equal(await page.locator('header.site-header, nav.z-mobile-dock, [aria-label="Site mobile navigation"], .production-chrome').count(), 0);
    assert.equal(await page.locator(".mobile-home__sheet").count(), 1);
  };
  const absent = await page.request.get("/scenez/not-a-community/extra");
  assert.equal(absent.status(), 404);
  for (const alias of ["/darkroom", "/z/dark", "/z/darkroom", "/z/zaydark"]) {
    const result = await page.request.get(alias + "?ref=share", { maxRedirects: 0 });
    assert.equal(result.status(), 302);
    assert.equal(result.headers().location, "/b?ref=share&drawer=zaydark");
  }
  for (const [slug, room, button] of [
    ["placez", "placez"], ["afterz", "afterz", /^Invites$/i],
    ["zaydark", "zaydark", /^Nights$/i], ["ridez", "ridez", /I need a ride later/i],
    ["eventz", "eventz", /^This weekend/i], ["glitz", "boardz", /^Sellz$/i],
    ["our-hauz", "houz", /^Rooms$/i],
  ]) {
    const path = "/" + slug + "?drawer=hub&ref=a%2Bb&ref=second#section";
    const response = await page.goto(path, navigation);
    assert.equal(response.status(), 200, path);
    assert.equal((await response.request().redirectedFrom().response()).status(), 302);
    const result = new URL(page.url());
    assert.equal(result.pathname, "/b");
    assert.deepEqual(result.searchParams.getAll("drawer"), [slug === "glitz" ? "glitz" : room]);
    assert.deepEqual(result.searchParams.getAll("ref"), ["a+b", "second"]);
    assert.equal(result.hash, "#section");
    await currentRoom(room);
    if (button) await drawer.getByRole("button", { name: button }).waitFor();
    else await drawer.locator("#pzrFilter").waitFor();
  }

  await page.setViewportSize({ width: 320, height: 720 });
  const communities = await (await page.request.get("/api/communities")).json();
  const scene = communities.find(row => row.visibility !== "private");
  const path = "/scenez/" + scene.slug + "?ref=directory#posts";
  assert.equal((await page.goto(path, navigation)).status(), 200);
  assert.equal(page.url(), new URL("/z/" + scene.slug + "?ref=directory#posts", baseURL).href);
  assert.equal((await page.reload(navigation)).status(), 200);
  await currentRoom("scenez");
  await drawer.getByRole("heading", { name: scene.name, exact: true, level: 1 }).waitFor();

  // Simulate a router push to the alias, without requesting a new document.
  // Closing the drawer must skip the temporary URL.
  const source = page.url();
  await page.evaluate(() => history.pushState({ fromDrawer: true }, "", "/afterz?tab=invites#list"));
  await currentRoom("afterz");
  assert.equal(new URL(page.url()).searchParams.get("tab"), "invites");
  assert.equal(new URL(page.url()).hash, "#list");
  assert.equal(await page.evaluate(() => history.state?.fromDrawer), true);
  await drawer.getByRole("button", { name: /^Invites$/i, pressed: true }).waitFor();
  await page.getByRole("link", { name: /^Close Afterz$/i }).tap();
  await page.waitForURL(source);
  await currentRoom("scenez");
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto("/?drawer=eventz", navigation);
  await currentRoom("eventz");
  await page.getByRole("link", { name: /^Close Eventz$/i }).click();
  await page.waitForURL(url => url.pathname === "/" && !url.searchParams.has("drawer"));
  await page.locator(".mobile-home").waitFor();
  assert.equal(await page.locator("header.site-header, nav.z-mobile-dock, .production-chrome").count(), 0);
  assert.equal(await page.evaluate(() => history.state?.fromDrawer), undefined);
  await page.goto("/flyer-wall", navigation);
  await page.locator(".dbfw-grid").waitFor();
  assert.equal(await page.locator("header.site-header, nav.z-mobile-dock, .production-chrome").count(), 0);
  assert.deepEqual(errors, []);
});
