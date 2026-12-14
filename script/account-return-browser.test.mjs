import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const base = process.env.ZAYLIST_LOCAL_PREVIEW;
const navigation = { waitUntil: "domcontentloaded" };

test("mobile account links preserve the source drawer and history", {
  timeout: 260_000, skip: !base && "Set ZAYLIST_LOCAL_PREVIEW to a local build with a disposable database",
}, async t => {
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  t.after(() => browser.close());
  const context = await browser.newContext({
    baseURL: base, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    reducedMotion: "reduce", serviceWorkers: "block",
  });
  const html = await context.request.get("/", { maxRedirects: 0 });
  assert.equal(html.status(), 200);
  assert.match(await html.text(), /window\.__PDX_LOCAL_PREVIEW__=1/);
  const username = "return" + randomBytes(6).toString("hex");
  const signup = await context.request.post("/api/auth/register", {
    maxRedirects: 0, data: {
      username, email: username + "@preview.invalid", password: randomBytes(20).toString("hex"),
      agreedToCommunityStandards: true,
    },
  });
  assert.equal(signup.status(), 200);
  const profile = await (await context.request.get("/api/auth/session")).json();
  assert.equal(profile.username, username);
  await context.addInitScript(id => {
    for (const key of ["welcome", "skip"]) localStorage.setItem("zaylist:whats-new:2.0:" + id + ":" + key, "1");
  }, profile.id);
  const page = await context.newPage();
  await isolateMobilePreview(page);
  page.setDefaultTimeout(40_000);
  const errors = [];
  page.on("pageerror", e => errors.push([page.url(), e.message]));
  const drawer = page.locator("#home-drawer");
  const back = drawer.locator(".z2-account-return");
  const updates = "/b?drawer=hub&tab=updates";
  const checkShell = async () => {
    assert.equal(await page.locator(".mobile-world-dock").count(), 1);
    assert.equal(await page.locator("header.site-header,nav.z-mobile-dock,.site-hub-mobile-bar,.production-chrome").count(), 0);
  };
  const settings = async () => {
    await drawer.locator(".hub-settings__prefs").waitFor();
    assert.equal(new URL(page.url()).searchParams.get("section"), "settings");
    await checkShell();
  };

  for (const help of [false, true]) await t.test("Hub Updates via " + (help ? "Help" : "Alert settings"), async () => {
    assert.equal((await page.goto(updates, navigation)).status(), 200);
    const tab = drawer.getByRole("button", { name: /^Updates/ });
    await drawer.locator(".hub-reader").waitFor();
    assert.equal(await tab.getAttribute("aria-pressed"), "true");
    const link = drawer.getByRole("link", { name: help ? "Help" : "Alert settings", exact: true });
    await link.tap();
    if (help) {
      await drawer.getByRole("heading", { name: /How to use your Zay/ }).waitFor();
      await checkShell();
      await drawer.getByText("Open your hub", { exact: true }).tap();
    } else {
      await settings();
      await back.tap();
    }
    await drawer.locator(".hb-tabs").waitFor();
    assert.equal(page.url(), new URL(updates, base).href);
    assert.equal(await tab.getAttribute("aria-pressed"), "true");
  });

  await t.test("profile notification settings return to the same scrolled Needz drawer in one Back", async () => {
    const path = "/b?drawer=needz";
    assert.equal((await page.goto(path, navigation)).status(), 200);
    await drawer.getByLabel("Service area").waitFor();
    await page.evaluate(() => document.fonts.ready);
    const source = await drawer.elementHandle();
    await drawer.evaluate(node => { node.scrollTop = 140; });
    await page.getByRole("button", { name: /^Open profile menu/ }).tap();
    assert.equal(await page.getByRole("menuitem", { name: "Hub admin" }).count(), 0);
    await page.getByRole("menuitem", { name: "Settings & access" }).tap();
    const top = await source.evaluate(node => node.scrollTop);
    assert.ok(top > 0);
    await page.getByRole("menuitem", { name: "Notification settings" }).tap();
    await settings();
    await page.goBack(navigation);
    await drawer.getByLabel("Service area").waitFor();
    assert.equal(page.url(), new URL(path, base).href);
    await page.waitForFunction(({ node, top }) =>
      node === document.getElementById("home-drawer") && node.scrollTop === top, { node: source, top });
    await checkShell();
  });
  await t.test("signed-out notification bookmark keeps the login gate and returns to Hub", async () => {
    await context.clearCookies();
    assert.equal((await page.goto("/settings/notifications", navigation)).status(), 200);
    await drawer.getByRole("button", { name: "LOG IN / JOIN" }).waitFor();
    await checkShell();
    assert.equal(await drawer.locator(".hub-settings__prefs").count(), 0);
    await back.tap();
    await page.waitForURL(url => url.searchParams.get("drawer") === "hub");
    await drawer.getByRole("button", { name: /^Sign up for Zaylist$/i }).waitFor();
    await checkShell();
  });
  assert.deepEqual(errors, []);
});
