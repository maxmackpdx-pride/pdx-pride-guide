import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";
import test from "node:test";
import {join} from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const preview = process.env.ZAYLIST_LOCAL_PREVIEW;
const options = {skip:!preview && "Set ZAYLIST_LOCAL_PREVIEW to the local built app", timeout:90_000};
const legacy = 'header.site-header, nav.z-mobile-dock, [data-mode-switcher], .map-room-drawer, #discovery-drawer, .drawer-toggle';

async function phone(t, width = 390) {
  assert.ok(["127.0.0.1","localhost"].includes(new URL(preview).hostname));
  const browser = await chromium.launch({
    executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args:["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({baseURL:preview,viewport:{width,height:844},
    isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
  await isolateMobilePreview(page);
  page.setDefaultTimeout(15_000);
  return page;
}

const open = async (page, path) => {
  const response = await page.goto(path,{waitUntil:"domcontentloaded"});
  assert.equal(response.status(),200,path);
};
const card = page => page.locator("#pzrDetail[open]");
async function expectPlace(page, name) {
  await card(page).waitFor();
  assert.equal(await card(page).locator("h2").textContent(),name);
  assert.equal(await page.locator(legacy).count(),0);
}

test("map drawer opens the exact listing and restores camera, filter and scroll with close or Back", options, async t => {
  const page = await phone(t);
  await open(page, "/placez/map?mode=mapz&lat=45.523&lng=-122.65&zoom=13&pitch=12&bearing=19");
  const canvas = page.locator(".zaylist-maps-root canvas.maplibregl-canvas");
  await canvas.waitFor();
  const input = page.locator("#pzSearch");
  await input.waitFor();
  if (process.env.V9_SCREENSHOTS) {
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:join(process.env.V9_SCREENSHOTS,"placez-U134-390.png")});
  }
  await input.fill("a");
  const target = page.locator(".pzr-card").nth(5);
  await target.scrollIntoViewIfNeeded();
  const id = await target.getAttribute("data-pzr-id");
  const name = await target.locator(".pzr-name").textContent();
  await page.evaluate(() => document.fonts.ready);
  const original = await canvas.elementHandle();
  const body = page.locator(".mobile-home__body");
  for (const back of [false,true]) {
    await target.locator(".pzr-card-open").scrollIntoViewIfNeeded();
    const scroll = await body.evaluate(el => el.scrollTop);
    assert.ok(scroll > 0);
    const source = page.url();
    await target.locator(".pzr-card-open").tap();
    await expectPlace(page, name);
    assert.equal(new URL(page.url()).pathname.split("/")[2], id);
    if (back) await page.goBack();
    else await card(page).locator(".pzr-d-close").tap();
    await input.waitFor();
    assert.equal(await input.inputValue(),"a");
    assert.equal(page.url(),source);
    assert.equal(await original.evaluate(el => el.isConnected),true);
    assert.ok(Math.abs(await body.evaluate(el => el.scrollTop) - scroll) < 2);
    assert.equal(await page.locator(legacy).count(),0);
  }
  const source = page.url();
  const scroll = await body.evaluate(el => el.scrollTop);
  await page.locator('.mobile-world-dock [aria-haspopup="dialog"]').tap();
  await page.locator(".world-picker").getByRole("button", { name:"Hub", exact:true }).tap();
  await page.locator(".world-tour").waitFor();
  await page.goBack();
  await input.waitFor();
  assert.equal(page.url(),source);
  assert.equal(await original.evaluate(el => el.isConnected),true);
  assert.equal(await input.inputValue(),"a");
  assert.ok(Math.abs(await body.evaluate(el => el.scrollTop) - scroll) < 2);
});

test("directory bookmarks and Scenez links retain exact records even across refresh", {...options,timeout:290_000}, async t => {
  const page = await phone(t,320);
  // This path starts six mobile WebGL views when the runner uses software rendering.
  page.setDefaultTimeout(58_000);
  const venue = (await (await page.request.get("/api/directory")).json()).find(row => row.type === "bar" && row.status !== "CLOSED");
  assert.ok(venue);
  for (const path of ["/directory/" + venue.id + "/venue?type=cafe&q=coffee", "/directory?place=" + venue.id]) {
    await open(page,path);
    await expectPlace(page,venue.name);
    assert.equal((await page.reload({waitUntil:"domcontentloaded"})).status(),200);
    await expectPlace(page,venue.name);
    await card(page).locator(".pzr-d-close").tap();
    await card(page).waitFor({state:"hidden"});
    await page.locator("#pzSearch").waitFor();
    assert.equal(await page.locator("#pzSearch").inputValue(),new URL(path,preview).searchParams.get("q") || "");
    assert.ok(await page.locator(".pzr-links").evaluate(el => el.scrollWidth <= el.clientWidth));
  }
  // Exercise an exact, permitted public scene-to-venue relationship. The
  // isolated seed doesn't promise any specific scene owns an active venue.
  const scene = (await (await page.request.get("/api/communities")).json()).find(row => row.visibility !== "private");
  const path = "/api/communities/" + encodeURIComponent(scene.slug);
  await page.route(url => url.pathname === path, async route => {
    const response = await route.fetch();
    const data = await response.json();
    await route.fulfill({response,json:{...data,sourcePlaceId:venue.id}});
  });
  await open(page, "/scenez?q=" + encodeURIComponent(scene.name));
  await page.locator(".bdis-summary").first().tap();
  const linked = page.getByRole("link",{name:/^View linked place$/i});
  await linked.tap();
  await expectPlace(page, venue.name);
  await page.goBack();
  await linked.waitFor();
  assert.equal(await page.locator(".bdis-scene-detail h2").textContent(),scene.name);
  assert.equal(await page.locator(legacy).count(),0);
});

test("About opens bare Outzide, preserving the source on Back", options, async t => {
  const page = await phone(t);
  await open(page,"/about");
  await page.locator(".site-footer").getByRole("button",{name:"Explore",exact:true}).tap();
  const outzide = page.locator('.site-footer a[href="/outzide"]');
  await outzide.tap();
  await page.locator('.mobile-home[data-full-map="outzide"]').waitFor();
  assert.equal(await page.locator(legacy).count(),0);
  await page.goBack();
  await outzide.waitFor();
});

test("Outzide pan and pinch move real terrain markers without replacing the drawer", options, async t => {
  const page = await phone(t);
  await open(page,"/outzide");
  await page.locator(".outz-new-canvas .maplibregl-marker").first().waitFor({state:"attached"});
  const sheet = await page.locator(".mobile-home__sheet").elementHandle();
  const session = await page.context().newCDPSession(page);
  const markers = () => [...document.querySelectorAll(".outz-new-canvas .maplibregl-marker")]
    .map(el => el.style.transform).join("|");
  for (const pinch of [false,true]) {
    const before = await page.evaluate(markers);
    assert.ok(before);
    for (let step = 0; step <= 8; step++) {
      const touchPoints = pinch
        ? [{x:110+step*6, y:226, id:0}, {x:280-step*6, y:226, id:1}]
        : [{x:195+step*8, y:226+step*3, id:0}];
      await session.send("Input.dispatchTouchEvent",{type:step ? "touchMove" : "touchStart",touchPoints});
    }
    await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await page.waitForFunction(previous => {
      const positions = [...document.querySelectorAll(".outz-new-canvas .maplibregl-marker")]
        .map(el => el.style.transform).join("|");
      return positions && positions !== previous;
    },before);
    assert.ok(await sheet.evaluate(el => el.isConnected));
    assert.equal(await page.locator(legacy).count(),0);
  }
});

// Tucker, Dec 21 2026: no map switcher row and no map search on any map,
// Outzide included. The drawer switches worlds.
test("standalone desktop map bookmarks show no map switcher and no map search", options, async t => {
  const page = await phone(t,1180);
  for (const [path,ready] of [["/outzide",".outz-map-gear"],["/placez/map","header.site-header"]]) {
    await open(page,path);
    await page.locator(ready).first().waitFor({state:"attached"});
    assert.equal(await page.locator("[data-mode-switcher]").count(),0);
    assert.equal(await page.locator('[data-testid="site-search-trigger"]').count(),0);
    assert.equal(await page.locator(".mobile-home[data-full-map]").count(),0);
  }
});

test("a shared Afterz invitation opens its exact room and a guest cannot enter an unknown gathering", options, async t => {
  const page = await phone(t);
  const id = "expired+invitation_a-42";
  const request = page.waitForResponse(response =>
    new URL(response.url()).pathname === "/api/afterz/gatherings/" + encodeURIComponent(id));
  await open(page, "/map?mode=afterz&tab=invites&gathering=" + encodeURIComponent(id) + "#afterz");
  const response = await request;
  assert.ok([400,401,403,404,410].includes(response.status()));
  const room = page.locator('.mobile-home[data-full-map="afterz"] .afterz-invite-sheet');
  await room.getByRole("alert").waitFor();
  assert.equal(await room.locator(".afterz-room").count(),0);
  assert.equal(await page.locator(legacy).count(),0);
  await room.getByRole("button",{name:"Back to Afterz"}).tap();
  await page.getByRole("button",{name:"Sign in to see your invites"}).waitFor();
  const url = new URL(page.url());
  assert.equal(url.searchParams.has("gathering"),false);
  assert.equal(url.searchParams.get("mode"),"afterz");
  assert.equal(url.searchParams.get("tab"),"invites");
  assert.equal(url.hash,"#afterz");
});

test("a direct venue marker closes to the same map and camera", options, async t => {
  const page = await phone(t);
  const venue = await (await page.request.get("/api/directory/30")).json();
  await open(page, "/placez/map?mode=mapz&item=venue-30&zoom=13&lat=45.52&lng=-122.65");
  const marker = page.locator(".mapz-map-object");
  await marker.waitFor();
  assert.ok(await marker.evaluate((el,name) => el.innerText.toLowerCase().includes(name.toLowerCase())
    || [...el.querySelectorAll("[aria-label]")].some(child => child.getAttribute("aria-label") === name),
    venue.name));
  assert.equal(await page.locator(legacy).count(),0);
  const canvas = await page.locator("canvas.maplibregl-canvas").elementHandle();
  await page.locator(".mapz-map-close").tap();
  await page.locator("#pzSearch").waitFor();
  assert.ok(await canvas.evaluate(el => el.isConnected));
  const params = new URL(page.url()).searchParams;
  assert.equal(params.has("item"),false);
  assert.equal(params.get("zoom"),"13");
  assert.equal(params.get("lat"),"45.52");
  assert.equal(params.get("lng"),"-122.65");
});
