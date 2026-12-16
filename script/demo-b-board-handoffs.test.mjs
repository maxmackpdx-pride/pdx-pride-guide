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
  const mapSetting = page.getByRole("group", { name: "Map location (optional)" });
  await mapSetting.getByText("Location withheld", { exact: true }).waitFor();
  await mapSetting.getByRole("button", { name: "Choose map location" }).tap();
  const location = mapSetting.getByLabel("Location disclosure");
  await location.selectOption("buckman");
  await mapSetting.getByText("Area only · Buckman", { exact: true }).waitFor();
  assert.equal(await page.locator("dialog.board-pin-picker, .board-location-picker canvas").count(), 0);
  await mapSetting.getByRole("button", { name: "Use this location" }).tap();
  await mapSetting.getByText("Area only · Buckman", { exact: true }).waitFor();

  const publish = page.getByRole("button", { name: "Post it", exact: true });
  assert.equal(await publish.isEnabled(), false);
  await page.getByRole("checkbox", { name: /I agree/ }).check();
  const created = page.waitForResponse(r => r.url().endsWith("/api/missed-connections") && r.request().method() === "POST");
  await publish.tap();
  const response = await created;
  assert.ok(response.ok(), await response.text());
  assert.deepEqual(response.request().postDataJSON().mapLocation, { areaId: "buckman", days: 7 });
  const { id } = await response.json();
  assert.ok(id > 0);
  const published = await page.evaluate(async () => {
    const response = await fetch("/api/board-map-locations", { credentials: "omit", cache: "no-store" });
    return { cache: response.headers.get("Cache-Control"), pins: await response.json() };
  });
  assert.match(published.cache, /no-store/);
  const pin = published.pins.find(row => row.board === "mizzed" && row.postId === id);
  assert.deepEqual(
    [pin?.disclosure, pin?.areaId, pin?.label, pin?.lat, pin?.lng],
    ["area-only", "buckman", "Buckman", 45.519, -122.646],
  );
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

test("Glitz filters and both composers share Pet Play while Artitz stays locked to Art", options, async t => {
  const { page } = await phone(t, true);
  for (const [board, endpoint, width] of [["giftz", "gifting", 390], ["sellz", "sellz", 320]]) {
    await page.setViewportSize({ width, height: 844 });
    const title = "Blue hood " + board;
    const category = "Pet Play · Hoods";
    const listing = await page.request.post("/api/" + endpoint, { data: {
      title, price: "12", description: "Blue neoprene hood in good condition, local pickup.",
      category, pickupPreference: "Public meetup", neighborhood: "Portland",
      photoUrls: ["/brand/tour/rev4/glitz.webp"], acceptRules: true,
    } });
    assert.ok(listing.ok(), await listing.text());
    assert.equal((await listing.json()).category, category);
    await visit(page, board === "giftz" ? "/?drawer=boardz" : "/?drawer=boardz&board=sellz", "boardz");
    if (board === "giftz") await page.locator('.mbm-segments [data-metal="giftz"]').tap();
    const filter = page.getByRole("combobox", { name: "Listing category" });
    await filter.waitFor();
    assert.deepEqual(await page.locator(".mbm-segments button").allTextContents(), ["Artitz", "Giftz", "Sellz", "Your listings"]);
    assert.doesNotMatch(await page.locator(".mbm").innerText(), /Explore the market/i);
    const result = page.locator(".mbm-product", { hasText: title });
    for (const group of ["Kink, Fetish & Circuit Wear", "Pet Play", category]) {
      await filter.selectOption(group);
      await result.waitFor();
    }
    await result.locator("a").tap();
    await page.locator(".mbm-detail h2", { hasText: title }).waitFor();
    await page.locator(".mbm-back button").tap();
    assert.equal(await filter.inputValue(), category);
    await filter.selectOption("Pet Supplies");
    await result.waitFor({ state: "detached" });
    const browseChoices = await filter.locator("option").allTextContents();
    await page.locator(".mbm-intro .mbm-metal").tap();
    const composer = page.locator(".mbuild").getByRole("combobox", { name: "Category", exact: true });
    await composer.waitFor();
    await composer.selectOption("Pet Play · Mitts and paws");
    assert.equal(await composer.inputValue(), "Pet Play · Mitts and paws");
    const options = await composer.locator("option").allTextContents();
    assert.ok(options.every(item => browseChoices.includes(item)));
    assert.ok(await composer.evaluate(el => el.getBoundingClientRect().right <= innerWidth + 1));
  }
  await visit(page, "/?drawer=boardz&board=artitz", "boardz");
  await page.locator(".mbm-intro .mbm-metal").tap();
  const art = page.locator(".mbuild").getByRole("combobox", { name: "Category", exact: true });
  await art.waitFor();
  assert.ok(await art.isDisabled());
  assert.equal(await art.inputValue(), "Art");
});

test("HAÜZ type colors stay on cards, details and the picker, and managed posting stays gated", options, async t => {
  const { page } = await phone(t, true);
  const kinds = [
    ["OFFERING", "Offering a room", "rgb(255, 140, 0)"],
    ["LOOKING", "Looking", "rgb(25, 227, 255)"],
    ["FORMING", "Forming a HAÜS", "rgb(43, 255, 0)"],
    ["MANAGED", "Managed property", "rgb(176, 107, 255)"],
  ];
  const color = locator => locator.evaluate(el => getComputedStyle(el).color);
  for (const [type, label, expected] of kinds) {
    const response = await page.request.post("/api/housing", { data: {
      type, headline: "Garden studio " + type, name: "Eastside",
      body: "A quiet street near the park.", photos: ["/brand/tour/rev4/our-hauz.webp"],
    } });
    if (type === "MANAGED") {
      assert.equal(response.status(), 403);
      continue;
    }
    assert.ok(response.ok(), await response.text());
    const { id } = await response.json();
    await visit(page, "/?drawer=houz", "houz");
    await page.locator('.mbm-brand img[alt="HAÜZ"]').waitFor();
    const card = page.locator('.mbm-room:has(a[href*="post=housing%3A' + id + '"])');
    const link = card.locator("a");
    const kicker = card.locator(".mbm-kicker");
    assert.equal(await kicker.textContent(), label);
    assert.equal(await color(kicker), expected);
    if (type !== "LOOKING") await card.locator("summary").tap();
    await link.tap();
    const detail = page.locator(".mbm-copy > .mbm-kicker");
    await detail.waitFor();
    assert.ok((await detail.textContent()).startsWith(label));
    assert.equal(await color(detail), expected);
    await page.locator(".mbm-back button").tap();
    await card.waitFor();
  }
  await page.getByRole("link", { name: "Post in HAÜZ" }).tap();
  for (const [, label, expected] of kinds) {
    const tile = page.locator(".mbuild-housing .hz-ask").getByText(label, { exact: true });
    assert.equal(await color(tile), expected);
  }
});

test("Outzide hearts show aggregate saves and Trail Mate carries the Buddy filter into the destination", {
  ...options,
  skip: options.skip || (process.env.ZAYLIST_DISPOSABLE_DB !== "1" && "Requires a disposable local preview DB"),
}, async t => {
  const { page } = await phone(t, true);
  const placeId = "rooster-rock";
  const totals = async () => (await (await page.request.get("/api/outz/board/counts")).json()).saved;
  const start = (await totals())[placeId] ?? 0;
  await visit(page, "/?drawer=outzide", "outzide");
  const spot = page.locator(".bdis-place", { hasText: "Rooster Rock" }).first();
  await spot.getByText(start + " saved", { exact: true }).waitFor();
  const save = spot.locator("[data-card-heart]");
  assert.equal((await save.boundingBox()).width, 44);
  await save.tap();
  await spot.getByText((start + 1) + " saved", { exact: true }).waitFor();
  await spot.getByRole("button", { name: /Buddies/ }).tap();
  const card = page.getByTestId("outz-destination-card");
  await card.getByText((start + 1) + " saved", { exact: true }).waitFor();
  const choices = card.getByLabel("Clothing preference");
  assert.deepEqual((await choices.locator("option").allTextContents()).slice(1), ["Nude-friendly", "Either way", "Keep it clothed"]);
  await choices.selectOption({label:"Either way"});
  const note = "An easy morning loop " + randomBytes(5).toString("hex");
  await card.getByLabel("Your destination post").fill(note);
  await card.getByRole("button", {name:"POST TO WALL"}).tap();
  await card.locator(".outz-wall-post", {hasText:note}).getByText("Either way", {exact:true}).waitFor();
  await card.getByRole("button", {name:"Close card", exact:true}).tap();
  await page.setViewportSize({width:320, height:740});
  await page.getByRole("button", {name:/^Trail Mate$/i}).tap();
  const filter = page.locator(".bdis").getByLabel("Filter by Buddy preference").first();
  await filter.selectOption({label:"Either way"});
  await spot.getByRole("link", {name:/Rooster Rock/}).tap();
  const inside = card.getByLabel("Filter by Buddy preference");
  assert.equal(await inside.inputValue(), "Either way");
  await card.locator(".outz-wall-post", {hasText:note}).waitFor();
  assert.equal(await card.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true);
  await inside.selectOption({label:"Keep it clothed"});
  await card.locator(".outz-wall-post", {hasText:note}).waitFor({state:"detached"});
  await card.getByRole("button", {name:"Unsave Rooster Rock"}).tap();
  await card.getByText(start + " saved", {exact:true}).waitFor();
  await card.getByRole("button", {name:"Close card", exact:true}).tap();
  assert.equal(await filter.inputValue(), "Either way");
  assert.equal((await totals())[placeId] ?? 0, start);
  assert.equal(await page.locator(legacy).count(), 0);
});
