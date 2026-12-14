import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const preview = process.env.ZAYLIST_LOCAL_PREVIEW;
const options = { timeout: 150000, skip: !preview && "Requires a local production build" };
const legacy = "header.site-header, nav.z-mobile-dock";

async function phone(t, width = 390) {
  assert.ok(["127.0.0.1", "localhost"].includes(new URL(preview).hostname));
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    baseURL: preview, viewport: { width, height: 844 }, isMobile: true, hasTouch: true,
    reducedMotion: "reduce", serviceWorkers: "block",
  });
  page.setDefaultTimeout(15000);
  await isolateMobilePreview(page);
  return page;
}

async function open(page, path) {
  const res = await page.goto(path, { waitUntil: "domcontentloaded" });
  assert.equal(res.status(), 200);
  await page.locator(".mobile-world-dock").waitFor();
  assert.equal(await page.locator(legacy).count(), 0);
}

async function localUser(page) {
  assert.equal(process.env.ZAYLIST_DISPOSABLE_DB, "1");
  const html = await page.request.get("/", { maxRedirects: 0 });
  assert.match(await html.text(), /window\.__PDX_LOCAL_PREVIEW__=1/);
  const username = "qa_" + randomBytes(5).toString("hex");
  const response = await page.request.post("/api/auth/register", { maxRedirects: 0, data: {
    username, email: username + "@preview.invalid", password: randomBytes(18).toString("hex"),
    agreedToCommunityStandards: true,
  } });
  assert.equal(response.status(), 200);
  const profile = await (await page.request.get("/api/auth/session")).json();
  assert.equal(profile.username, username);
  await page.addInitScript(id => {
    for (const key of ["welcome", "skip"]) localStorage.setItem("zaylist:whats-new:2.0:" + id + ":" + key, "1");
  }, profile.id);
  return username;
}

test("Scenez tabs preserve room, board post, active membership and old chat links", options, async t => {
  const page = await phone(t);
  const slug = await localUser(page);
  const group = await page.request.post("/api/communities", { data: {
    name: "Book club " + slug, slug: slug.replace("_", "-"), description: "Read together in Portland.", visibility: "private",
  } });
  assert.equal(group.status(), 201);
  const scene = await group.json();
  const title = "Monthly reading list " + slug;
  const post = await page.request.post("/api/communities/" + scene.slug + "/posts", { data: { title, body: "Books for next month." } });
  assert.equal(post.status(), 201);
  await open(page, "/scenez");
  const tabs = page.getByRole("group", {name:"Scenez", exact:true}).getByRole("button");
  await tabs.first().waitFor();
  assert.deepEqual(await tabs.allTextContents(), ["Featured","Directory","Board"]);
  assert.equal(await tabs.first().getAttribute("aria-pressed"), "true");
  await page.locator(".bdis-summary").first().waitFor();
  assert.equal(await page.locator(".bdis-summary").filter({hasText:scene.name}).count(), 0);
  await tabs.nth(1).tap();
  await page.getByLabel("Scene type").waitFor();
  await page.getByRole("searchbox", {name:"Search scenes"}).fill(scene.name);
  await page.locator(".bdis-summary").filter({hasText:scene.name}).waitFor();
  await tabs.last().tap();
  const entry = page.locator(".bdis-summary").filter({hasText:title});
  await entry.tap();
  const selected = page.getByRole("region", {name:"Selected post"});
  await selected.waitFor();
  assert.ok((await selected.innerText()).includes("Books for next month."));
  assert.equal((await page.reload({waitUntil:"domcontentloaded"})).status(), 200);
  await selected.waitFor();
  await page.goBack();
  await entry.waitFor();
  await open(page,"/?drawer=scenez&tab=chats");
  await page.locator('[aria-label="Scene board"] button[aria-pressed=true]').filter({hasText:"Club chats"}).waitFor();
  await open(page,"/scenez?tab=news");
  await page.locator('[aria-label="Scene board"] button[aria-pressed=true]').filter({hasText:"Following"}).waitFor();
});

for (const [width, height] of [[320, 568], [390, 844]]) {
  test("Signed-out Home opens a half drawer with its welcome at " + width, options, async t => {
    const page = await phone(t, width);
    await page.setViewportSize({width, height});
    await open(page, "/");
    const sheet = page.locator(".mobile-home__sheet");
    const grip = sheet.locator(".mobile-home__grip");
    await sheet.getByRole("heading", {name:"Our nights. Our people."}).waitFor();
    assert.equal(await sheet.getAttribute("data-stop"), "half");
    const slogan = page.locator(".mobile-home__globe svg[aria-label]");
    await slogan.waitFor();
    const art = await slogan.boundingBox();
    assert.ok(art.y + art.height <= (await sheet.boundingBox()).y);
    assert.equal(await grip.getAttribute("data-ui-cue"), "grip");
    assert.equal(await grip.locator("span").evaluate(el=>getComputedStyle(el).animationName), "none");
    await grip.press("ArrowUp");
    assert.equal(await sheet.getAttribute("data-stop"), "full");
    await grip.press("Escape");
    assert.equal(await sheet.getAttribute("data-stop"), "peek");
    await grip.press("Enter");
    assert.equal(await sheet.getAttribute("data-stop"), "half");
  });
}

test("Mobile Home uses handwritten copy without counters and both avatar menus honor the configured Stripe link", options, async t => {
  const page = await phone(t);
  const config = await (await page.request.get("/api/site/tip-links")).json();
  for (const member of [false,true]) {
    if (member) await localUser(page);
    await open(page,"/");
    await page.getByRole("img", {name:"Not your daddy's Craigslist.",exact:true}).waitFor();
    assert.equal(await page.locator('.mobile-home__stage [aria-label$="new users within 90 days"]').count(),0);
    await page.locator(member ? '[aria-label^="Open profile menu"]' : '[aria-label^="Join, sign in"]').first().tap();
    await page.locator(".mobile-lip-account").waitFor();
    const donate = page.locator(".mobile-lip-account a").filter({hasText:"Donate"});
    if (config.stripePaymentLink) {
      await donate.waitFor();
      assert.equal(await donate.getAttribute("href"), config.stripePaymentLink);
      assert.equal(await donate.getAttribute("target"), "_blank");
    } else {
      await page.waitForLoadState("load");
      assert.equal(await donate.count(), 0);
    }
  }
});

for (const width of [390,320]) test("Needz food and provider titles at " + width, options, async t => {
  const page = await phone(t,width);
  const resource = {
    name:"Portland Community Kitchen and Neighborhood Grocery Pickup Center", id:"fixture",
    address:"Portland", hours:[], categories:["Free groceries"], serviceArea:"", notes:"",
    website:"https://preview.invalid/order", onlineUrl:"https://preview.invalid/order", onlineLabel:"Order online",
  };
  // Fixture only the external data source. Express serves every document.
  await page.route("**/api/food-resources?*", route => {
    const query = new URL(route.request().url()).searchParams;
    assert.equal(query.get("zip"),"97215");
    return route.fulfill({json:{resources:[resource],page:1,totalPages:1,total:1,zip:"97215",type:query.get("type")}});
  });
  await open(page,"/?drawer=needz");
  const drawer = page.locator("#home-drawer");
  await drawer.getByRole("button",{name:/Food & groceries/i}).tap();
  const food = drawer.getByRole("region",{name:"Food Finder"});
  const input = food.getByLabel("ZIP code");
  await input.fill("972");
  assert.equal(await input.evaluate(node => node.validity.valid),false);
  await input.fill("97215");
  await food.getByRole("button",{name:"Find food"}).tap();
  await food.getByRole("link",{name:"Order online"}).waitFor();
  await page.evaluate(() => document.fonts.ready);
  const name = food.locator(".bdis-food-stop h3");
  const lines = await name.evaluate(node => node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight));
  assert.ok(lines > 1.8 && lines < 2.2, "Expected two lines, got " + lines);
  assert.equal(await food.locator('a[href="https://preview.invalid/order"]').count(),1);
  await food.getByRole("button",{name:"Use SNAP"}).tap();
  await food.getByRole("link",{name:"Washington Basic Food"}).waitFor();
  await food.getByText(/SNAP provides monthly/).waitFor();
  assert.equal(await food.evaluate(el => el.scrollWidth > el.clientWidth + 1),false);
  await input.fill("97216");
  assert.equal(await name.count(),0);
  assert.ok(!page.url().includes("97215"));
});
