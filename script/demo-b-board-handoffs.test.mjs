import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
const options = { timeout: 120_000, skip: !baseURL && "Run against the built, isolated local preview." };
const legacy = 'header.site-header, nav.z-mobile-dock, [aria-label="Site mobile navigation"], .site-hub-mobile-bar, .production-chrome';

async function phone(t, member = false) {
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname));
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 },
    isMobile: true, hasTouch: true, reducedMotion: "reduce", serviceWorkers: "block" });
  const page = await context.newPage();
  await isolateMobilePreview(page);
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  t.after(async () => {
    if (t.passed === false) t.diagnostic(page.url() + " " + (await page.locator("body").innerText()).slice(-600));
    await browser.close();
    assert.deepEqual(errors, []);
  });
  if (member) await signUp(context);
  return { page };
}

async function signUp(context) {
  const preview = await context.request.get("/b/", { maxRedirects: 0 });
  assert.equal(preview.status(), 200);
  assert.match(await preview.text(), /window\.__PDX_LOCAL_PREVIEW__=1/);
  const username = "board" + randomBytes(6).toString("hex");
  const signup = await context.request.post("/api/auth/register", { maxRedirects: 0,
    data: { username, email: username + "@preview.invalid", password: randomBytes(20).toString("hex"),
      agreedToCommunityStandards: true } });
  assert.equal(signup.status(), 200);
  const profile = await (await context.request.get("/api/auth/session")).json();
  assert.equal(profile.username, username);
  await context.addInitScript(id => {
    for (const key of ["welcome", "skip"]) localStorage.setItem("zaylist:whats-new:2.0:" + id + ":" + key, "1");
  }, profile.id);

}

async function room(page, name) {
  await page.locator('.mobile-home[data-room="' + name + '"] #home-drawer').waitFor();
  assert.equal(await page.locator(legacy).count(), 0);
}

async function visit(page, path, name) {
  const response = await page.goto(path, { waitUntil: "domcontentloaded" });
  assert.equal(response.status(), 200);
  await room(page, name);
}

test("guest board links select the requested drawer and protect personal filters", options, async t => {
  const { page } = await phone(t);
  await visit(page, "/b/?drawer=gigz", "gigz");
  await page.getByRole("link", { name: /Gigz board/ }).tap();
  await page.locator(".mbm h3", { hasText: "Gigz board" }).waitFor();
  assert.equal((new URL(page.url())).searchParams.get("board"), "gigz");
  await room(page, "gigz");
  assert.equal((await page.reload({ waitUntil: "domcontentloaded" })).status(), 200);
  await page.locator(".mbm h3", { hasText: "Gigz board" }).waitFor();
  await page.goBack();
  await page.getByRole("link", { name: /Gigz board/ }).waitFor();
  await visit(page, "/boardz?board=mizzed", "mizzed");
  await page.locator(".mbm h3", { hasText: "Mizzed" }).waitFor();
  for (const filter of ["saved", "mine"]) {
    await visit(page, "/boardz?board=housing&" + filter + "=1", "houz");
    await page.getByRole("dialog", { name: /Log in/i }).waitFor();
    assert.equal(await page.locator(".mbm-product").count(), 0);
  }
});

test("Gigz All posts clears My posts and the previous feed filter", options, async t => {
  const { page } = await phone(t, true);
  await visit(page, "/?drawer=gigz", "gigz");
  const tabs = page.getByRole("navigation", { name: "Gigz", exact: true });
  for (const name of ["Talent", "Find work", "Saved"]) {
    await tabs.getByRole("button", { name, exact: true }).tap();
    await page.getByRole("button", { name: "My posts", exact: true }).tap();
    await page.getByRole("heading", { name: "My posts", exact: true }).waitFor();
    await page.getByRole("button", { name: "All posts", exact: true }).tap();
    assert.equal(await tabs.locator('[aria-pressed=true]').count(), 0, name);
    await page.getByRole("heading", { name: "Gigz board", exact: true }).waitFor();
  }
});

test("post a Mizzed, view that exact post and return to confirmation", options, async t => {
  const { page } = await phone(t, true);
  await visit(page, "/b/?drawer=mizzed", "mizzed");
  await page.getByRole("link", { name: /Post a Mizzed/ }).tap();
  const title = "The blue backpack";
  await page.getByPlaceholder(/Mesh top/).fill(title);
  await page.getByPlaceholder(/What happened/).fill("We talked about the city at the bookstore. Would love to meet again.");
  const publish = page.getByRole("button", { name: "Post it", exact: true });
  assert.equal(await publish.isEnabled(), false);
  await page.getByRole("checkbox", { name: /I agree/ }).check();
  const created = page.waitForResponse(r => r.url().endsWith("/api/missed-connections") && r.request().method() === "POST");
  await publish.tap();
  const response = await created;
  assert.ok(response.ok(), await response.text());
  const { id } = await response.json();
  assert.ok(id > 0);
  const action = page.getByRole("link", { name: /View your post/ });
  await action.tap();
  const card = page.locator('[data-board-post="mizzed:' + id + '"]');
  await card.getByText(/The blue backpack/i).first().waitFor();
  await room(page, "mizzed");
  await page.goBack();
  await action.waitFor();
  await visit(page, "/boardz?board=mizzed&post=" + id, "mizzed");
  await card.getByText(/The blue backpack/i).first().waitFor();
});

async function checkInlineCard(page, card, content) {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const back = card.getByRole("button", { name: /Back/ });
    for (const element of [card, content, back]) {
      const rect = await element.boundingBox();
      assert.ok(rect && rect.width > 0 && rect.x >= 0 && rect.x + rect.width <= width,
        "Card content outside " + width + "px viewport: " + JSON.stringify(rect));
      if (element === back) assert.ok(rect.width >= 44 && rect.height >= 44, "Back must be a full touch target");
    }
  }
}

test("an Outzide open plan opens by exact ID without becoming a market post", options, async t => {
  const { page } = await phone(t, true);
  const body = "Choosing a hike together";
  const response = await page.request.post("/api/outz/wall", {
    data: { placeId: "__openplans", postKind: "HIKE_BUDDY", body } });
  assert.ok(response.ok(), await response.text());
  const { id } = await response.json();
  assert.ok(id > 0);
  await visit(page, "/boardz?board=outz&post=outz%3A" + id, "outzide");
  const card = page.locator('[data-board-post="outz:' + id + '"]');
  await card.getByText(body).waitFor();
  assert.equal(await page.locator(".mbm").count(), 0);
  const article = card.locator("article.ab-detail-status");
  await checkInlineCard(page, article, article.getByRole("heading"));

  await visit(page, "/boardz?board=outz&post=outz%3A99999999", "outzide");
  const empty = page.locator('[data-board-post="outz:99999999"] .ab-detail-status');
  const message = empty.getByText("This post is no longer available");
  await message.waitFor();
  await checkInlineCard(page, empty, message);
  await empty.getByRole("button", { name: "Back to Outzide" }).tap();
  await page.waitForURL(url => !url.searchParams.has("post"));
  await room(page, "outzide");
  assert.equal(new URL(page.url()).searchParams.get("drawer"), "outzide");
  await page.setViewportSize({ width: 390, height: 844 });

  const note = "We chatted by the falls early Sunday morning.";
  const connection = await page.request.post("/api/outz/wall", {
    data: { placeId: "silver-falls", postKind: "MISSED_CONNECTION", body: note } });
  assert.ok(connection.ok(), await connection.text());
  const missed = (await connection.json()).id;
  await visit(page, "/boardz?board=outz&post=" + missed, "outzide");
  const source = page.getByRole("link", { name: /Open source card/ });
  await source.tap();
  await page.locator('.outz-wall-post[data-modal-initial-focus="true"]', { hasText: note }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get("wallPost"), String(missed));
  assert.equal(await page.locator(legacy).count(), 0);
  await page.goBack();
  await source.waitFor();
});

test("My posts and Saved in Our Haüz retain ownership and restore housing filters", options, async t => {
  const { page } = await phone(t, true);
  const headline = "Sunny eastside studio";
  const created = await page.request.post("/api/housing", {
    data: { type: "OFFERING", name: "Eastside", headline, body: "Room available in a quiet house near the park.",
      photos: ["/brand/tour/rev4/our-hauz.webp"], areas: ["Portland"] } });
  assert.ok(created.ok(), await created.text());
  const { id } = await created.json();
  assert.ok(id > 0);
  const neighbor = await page.context().browser().newContext({ baseURL });
  await signUp(neighbor);
  const other = await neighbor.request.post("/api/housing", {
    data: { type: "OFFERING", name: "Westside", headline: "Bright westside room",
      body: "One room with a garden view.", photos: ["/brand/tour/rev4/our-hauz.webp"] } });
  assert.ok(other.ok(), await other.text());
  const otherId = (await other.json()).id;
  await neighbor.close();
  const saved = await page.request.put("/api/boards/housing/posts/" + otherId + "/save");
  assert.ok(saved.ok(), await saved.text());
  await visit(page, "/b/?drawer=houz", "houz");
  const rooms = page.locator(".mbm-room");
  await rooms.first().waitFor();
  await page.getByRole("button", { name: "Rooms", exact: true }).tap();
  await page.getByRole("link", { name: "My posts" }).tap();
  await page.locator(".mbm-back h3", { hasText: "My posts" }).waitFor();
  await rooms.first().waitFor();
  assert.equal(await rooms.count(), 1);
  await rooms.first().locator("summary").tap();
  const link = rooms.first().getByRole("link", { name: /View listing/ });
  assert.equal(new URL(await link.getAttribute("href"), baseURL).searchParams.get("post"), "housing:" + id);
  await link.tap();
  await page.locator(".mbm-detail").waitFor();
  await page.locator(".mbm-back button").tap();
  await link.waitFor();
  await page.goBack();
  await page.getByRole("link", { name: "Saved" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Rooms", exact: true }).getAttribute("aria-pressed"), "true");
  await page.getByRole("link", { name: "Saved" }).tap();
  await page.locator(".mbm-back h3", { hasText: "Saved" }).waitFor();
  await rooms.first().waitFor();
  assert.equal(await rooms.count(), 1);
  await rooms.first().locator("summary").tap();
  assert.equal(new URL(await link.getAttribute("href"), baseURL).searchParams.get("post"), "housing:" + otherId);
});

test("Sellz listing options and Back preserve post identity and drawer scroll", options, async t => {
  const { page: guest } = await phone(t);
  const seller = await guest.context().browser().newContext({ baseURL });
  await signUp(seller);
  const item = await seller.request.post("/api/sellz", { data: { title: "Tall wooden stool",
    price: "12", description: "A wooden stool in good condition. Eastside pickup.",
    photoUrls: ["/brand/tour/rev4/glitz.webp"], acceptRules: true } });
  assert.ok(item.ok(), await item.text());
  const { id } = await item.json();
  await seller.close();
  await guest.setViewportSize({ width: 390, height: 640 });
  guest.setDefaultTimeout(12_000);
  await visit(guest, "/b/?drawer=boardz&board=sellz", "boardz");
  const product = guest.locator(".mbm-product a", { hasText: "Tall wooden stool" }).first();
  await product.scrollIntoViewIfNeeded();
  const drawer = guest.locator("#home-drawer");
  const before = await drawer.evaluate(e => e.scrollTop);
  assert.ok(before > 0);
  await product.tap();
  const title = guest.locator(".mbm-detail h2", { hasText: "Tall wooden stool" });
  await title.waitFor();
  assert.equal(new URL(guest.url()).searchParams.get("post"), "sellz:" + id);
  await guest.getByRole("link", { name: "Listing options" }).tap();
  await guest.locator('[data-board-post="sellz:' + id + '"]').getByText("Tall wooden stool").first().waitFor();
  await room(guest, "boardz");
  await guest.goBack();
  await title.waitFor();
  await guest.locator(".mbm-back button").tap();
  await product.waitFor();
  await guest.waitForFunction(before => Math.abs(document.getElementById("home-drawer").scrollTop - before) < 2, before);
});
