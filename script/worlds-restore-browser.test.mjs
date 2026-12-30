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
    baseURL: preview, viewport: { width, height: 844 }, isMobile: width < 960, hasTouch: width < 960,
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

test("Desktop Home, PLACEZ Posts, A–Z and Help use the 2.0 shell", options, async t => {
  const page = await phone(t, 1440);
  await page.setViewportSize({width:1440,height:900});
  await page.route("**/map-assets/**", route => route.abort());
  await open(page, "/");
  await page.getByRole("heading", {name:"Portland, in person."}).waitFor();
  assert.equal(await page.locator(".home-stat-strip").count(), 0);

  const now = new Date().toISOString();
  const gig = {id:91201, title:"Fixture lighting gig", description:"A local production shift",
    status:"LIVE", postType:"HIRING", createdAt:now};
  const mizzed = {id:91202, title:"Fixture connection", body:"We met at a show", status:"ACTIVE", createdAt:now};
  await page.route("**/api/gigs", route => route.fulfill({json:[gig]}));
  await page.route("**/api/missed-connections", route => route.fulfill({json:[mizzed]}));
  await open(page, "/directory");
  const switcher = page.getByRole("group", {name:"PLACEZ content"});
  const posts = switcher.getByRole("button", {name:"Posts",exact:true});
  assert.equal(await posts.evaluate(el => getComputedStyle(el).textTransform), "uppercase");
  await posts.click();
  await page.getByRole("button",{name:"Open " + gig.title,exact:true}).waitFor();
  await page.getByRole("button", {name:"MIZZED CONNECTION",exact:true}).click();
  await page.getByRole("button",{name:"Open " + mizzed.title,exact:true}).waitFor();
  await switcher.getByRole("button", {name:"Discover",exact:true}).click();
  await page.getByRole("tablist",{name:"Place categories"}).waitFor();

  await open(page, "/directory/a-z");
  await page.getByRole("heading",{name:"Every place, A to Z"}).waitFor();
  const redirect = await page.request.get("/help?source=bookmark", {maxRedirects:0});
  assert.equal(redirect.status(),301);
  assert.equal(redirect.headers().location,"/hub/help?source=bookmark");
  await open(page, "/help?source=bookmark#guide");
  assert.equal(new URL(page.url()).pathname,"/hub/help");
  assert.equal(new URL(page.url()).search,"?source=bookmark");
  assert.equal(new URL(page.url()).hash,"#guide");
  await page.getByRole("link",{name:"Back to Hub"}).waitFor();
});

for (const [width, height] of [[320, 568], [390, 844], [430, 932]]) {
  test("Signed-out Home opens a half drawer with its welcome at " + width, options, async t => {
    const page = await phone(t, width);
    await page.setViewportSize({width, height});
    await open(page, "/");
    const sheet = page.locator(".mobile-home__sheet");
    const grip = sheet.locator(".mobile-home__grip");
    const labels = page.locator(".mobile-world-dock__title, .mobile-world-dock__drum span[data-side]");
    await sheet.getByRole("heading", {name:"Portland, in person."}).waitFor();
    assert.equal(await sheet.getAttribute("data-stop"), "half");
    const globeLogo = page.locator('.mobile-home__globe img[alt="Zaylist"]');
    const drawerLogo = sheet.getByRole("img", { name: "Zaylist", exact: true });
    const slogan = page.locator(".mobile-home__globe svg[aria-label]");
    async function checkGlobeBrand() {
      await globeLogo.waitFor();
      await slogan.waitFor();
      const logo = await globeLogo.boundingBox();
      const art = await slogan.boundingBox();
      assert.ok(art.y > logo.y + logo.height, "The tagline sits below the logo");
      assert.ok(art.y + art.height <= (await sheet.boundingBox()).y, "The drawer clears the tagline");
      assert.equal(await drawerLogo.count(), 0);
    }
    await checkGlobeBrand();
    assert.deepEqual(
      await labels.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).textTransform)),
      Array(2).fill("uppercase"),
    );
    assert.equal(await grip.getAttribute("data-grip-lift"), "true");
    assert.equal(await grip.getAttribute("data-ui-cue"), null);
    assert.equal(await grip.evaluate(el => getComputedStyle(el).outlineStyle), "none");
    assert.equal(await grip.locator("span").evaluate(el=>getComputedStyle(el).animationName), "none");
    await grip.press("ArrowUp");
    assert.equal(await sheet.getAttribute("data-stop"), "full");
    await drawerLogo.waitFor();
    await sheet.getByText("They took down our flyers. Zaylist is our fuck you back.").waitFor();
    await globeLogo.waitFor({ state: "hidden" });
    await grip.press("Escape");
    assert.equal(await sheet.getAttribute("data-stop"), "peek");
    await checkGlobeBrand();
    await grip.press("Enter");
    assert.equal(await sheet.getAttribute("data-stop"), "half");
    await checkGlobeBrand();
    await sheet.getByRole("button", {name:"Next world"}).tap();
    const placez = sheet.getByRole("article", { name: "Placez" });
    await placez.locator(".world-tour__art").waitFor();
    await placez.getByText("Local businesses for us or by us. Coffee before a date. Dinner before the orgy.").waitFor();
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
    return route.fulfill({json:{resources:[resource],page:1,totalPages:1,total:1,zip:"97215",
      fetchedAt:"2026-12-24T18:00:00Z",stale:false,type:query.get("type")}});
  });
  await open(page,"/?drawer=needz");
  const drawer = page.locator("#home-drawer");
  await drawer.getByRole("button",{name:/Food & groceries/i}).tap();
  const food = drawer.getByRole("region",{name:"Food Finder"});
  const input = food.getByLabel("ZIP code");
  await input.fill("972");
  await food.getByRole("button",{name:/^find food$/i}).tap();
  await food.getByRole("alert").waitFor();
  assert.equal(await input.getAttribute("aria-invalid"),"true");
  await input.fill("97215");
  await food.getByRole("button",{name:"Find food"}).tap();
  await food.getByRole("link",{name:"Order online"}).waitFor();
  await page.evaluate(() => document.fonts.ready);
  const name = food.locator(".nz-food-result h3");
  const lines = await name.evaluate(node => node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight));
  assert.ok(lines > 1.8 && lines < 2.2, "Expected two lines, got " + lines);
  // Check the result card separately from its closed pickup dialog.
  assert.equal(await food.locator('a[href="https://preview.invalid/order"]:not(dialog a)').count(),1);
  assert.equal(await food.locator('a[href="https://preview.invalid/order"]:visible').count(),1);
  await food.getByRole("button",{name:/^SNAP$/i}).tap();
  await food.getByRole("link",{name:"Washington Basic Food"}).waitFor();
  await food.getByText(/SNAP provides monthly/).waitFor();
  assert.equal(await food.evaluate(el => el.scrollWidth > el.clientWidth + 1),false);
  await input.fill("97216");
  assert.equal(await name.count(),0);
  assert.ok(!page.url().includes("97215"));
});
