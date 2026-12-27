import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const preview = process.env.ZAYLIST_LOCAL_PREVIEW;
const options = { skip: !preview && "Set ZAYLIST_LOCAL_PREVIEW to the local built app", timeout: 90_000 };
const camera = { lat: 45.523, lng: -122.65, zoom: 14.5, pitch: 0, bearing: 19 };
const cameraQuery = new URLSearchParams(camera).toString();
const values = () => ["lat", "lng", "zoom", "pitch", "bearing"].map(key => Number(new URL(location.href).searchParams.get(key)));
const view = () => {
  const map = window.__mapReleaseDiagnostics?.snapshot();
  return map ? [map.center?.[1], map.center?.[0], map.zoom, map.pitch, map.bearing] : null;
};
function sameCamera(actual) {
  assert.ok(actual);
  Object.values(camera).forEach((value, i) => assert.ok(Math.abs(actual[i] - value) < 1e-6, `Camera component ${i}: ${actual[i]}`));
}

async function previewPage(t, width = 390) {
  assert.ok(["127.0.0.1", "localhost"].includes(new URL(preview).hostname));
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    baseURL: preview, viewport: {width,height:844}, isMobile:width < 960, hasTouch:width < 960, reducedMotion:"reduce", serviceWorkers:"block",
  });
  t.after(async () => {
    await page.context().close().finally(() => browser.close());
  });
  await isolateMobilePreview(page);
  // The test keeps the real renderer, event graph and native waypoint assets.
  // An empty style makes its WebGL load independent of the external tile CDN.
  await page.route(url => url.hostname === "basemaps.cartocdn.com" && url.pathname.endsWith("/style.json"),
    route => route.fulfill({json:{version:8,sources:{},layers:[]}}));
  page.setDefaultTimeout(15_000);
  return page;
}

async function choose(page, name, room) {
  await page.locator('.mobile-world-dock [aria-haspopup="dialog"]').tap();
  await page.locator(".world-picker").getByRole("button", { name, exact:true }).tap();
  await page.locator('.mobile-home[data-full-map="' + room + '"]').waitFor();
}

test("Placez, Needz, Eventz, Ridez and Glitz keep one canvas and honor drawer gestures and Back", options, async t => {
  const page = await previewPage(t);
  await page.route(url => url.pathname === "/api/needz/map-waypoints", route => route.fulfill({json:[{
    id:"synthetic-needz-waypoint", resource:"Prism Health", name:"Synthetic public clinic",
    coordinates:[-122.649,45.526], category:"health", accent:"var(--neon-cyan)", logo:"/mapz-map/icons/types/healthcare.svg",
  }]}));
  await page.route(url => url.pathname === "/api/ridez/waypoints", route => route.fulfill({json:[
    {eventId: 8001, occurrence:"2026-12-20", title:"Synthetic event", venue:"Synthetic public ride landmark", lat:45.526, lng:-122.6504, locationDisclosure:"public-exact"},
    {eventId: 8002, occurrence:"2026-12-20", title:"Synthetic stale ride", venue:"Synthetic stale ride", lat:45.52301, lng:-122.6504},
  ]}));
  await page.route(url => url.pathname === "/api/events/8001/occurrences/2026-12-20/planning", route => route.fulfill({json:{
    needs:null, rideNeeds:null, attending:false, homeArea:null, checked:false, onSiteWindow:false,
    poster:null, venue:"Synthetic public ride landmark", title:"Synthetic event", open:true, canPostGig:false, gigs:[], rides:null,
  }}));
  const response = await page.goto("/placez/map?mode=mapz&" + cameraQuery, { waitUntil: "domcontentloaded" });
  assert.equal(response.status(), 200);
  const canvas = page.locator(".zaylist-maps-root canvas.maplibregl-canvas");
  await canvas.waitFor();
  const original = await canvas.elementHandle();
  const checkCanvas = async () => {
    assert.ok(await original.evaluate(element => element.isConnected));
    assert.equal(await canvas.count(), 1);
    sameCamera(await page.evaluate(values));
    sameCamera(await page.evaluate(view));
    assert.equal(await page.locator('nav.z-mobile-dock, [data-mode-switcher], .drawer-toggle').count(), 0);
  };
  await page.locator("#pzSearch").waitFor();
  await choose(page, "Needz", "needz");
  const search = page.getByRole("searchbox", {name:"Search services or organizations"});
  await search.waitFor();
  const resource = page.locator('[data-entity-id="synthetic-needz-waypoint"]');
  await resource.waitFor({state:"attached"});
  await resource.locator('img[src$="/wp-needz-health.svg"]').waitFor();
  await checkCanvas();
  await search.fill("Marsha");
  await resource.waitFor({state:"detached"});
  await page.getByRole("button", {name:/Marsha.s Folx/}).first().tap();
  await page.getByRole("dialog", {name:"Marsha's Folx | Bradley Angle"}).waitFor();
  await page.getByText("Location withheld", {exact:true}).waitFor();
  assert.equal(await page.locator(".rg-map-toggle").count(),0);
  await page.goBack();
  await search.waitFor();
  assert.equal(await search.inputValue(),"Marsha");
  await checkCanvas();
  await search.fill("Prism");
  await resource.waitFor({state:"attached"});
  const sheet = page.locator(".mobile-home__sheet");
  const grip = page.locator(".mobile-home__grip");
  await grip.press("Enter");
  await page.waitForFunction(() => document.querySelector(".mobile-home__sheet")?.dataset.stop === "peek");
  await resource.tap();
  await page.getByRole("dialog",{name:"Prism Health",exact:true}).waitFor();
  await page.getByRole("button",{name:"Close resource"}).tap();
  await search.waitFor();
  assert.equal(await search.inputValue(),"Prism");
  await checkCanvas();
  const box = await grip.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const originalStop = await sheet.getAttribute("data-stop");
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+75,y-80,{steps:10});
  await page.mouse.up();
  assert.equal(await sheet.getAttribute("data-stop"), originalStop);
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x,y-180,{steps:12});
  await page.mouse.up();
  await page.waitForFunction(previous => document.querySelector(".mobile-home__sheet")?.dataset.stop !== previous, originalStop);
  await checkCanvas();
  await choose(page,"Eventz","eventz");
  await page.getByRole("button",{name:/^All events$/i}).tap();
  await page.getByRole("searchbox",{name:"Search events or venues"}).fill("Synthetic missing event");
  await resource.waitFor({state:"detached"});
  await checkCanvas();
  // A collapsed map still has to open a different world in the same mode.
  await grip.press("Enter");
  await page.locator('.mobile-home__sheet[data-stop="peek"]').waitFor();
  await choose(page,"Ridez","ridez");
  await page.locator('.mobile-home__sheet[data-stop="half"]').waitFor();
  const landmark = page.locator('[data-entity-id="ridez-event-8001"]');
  await landmark.waitFor({state:"attached"});
  assert.equal(await page.locator('[data-entity-id="ridez-event-8002"]').count(), 0);
  await page.getByRole("button",{name:"I need a ride Now"}).waitFor();
  await grip.press("Enter");
  await page.waitForFunction(() => document.querySelector(".mobile-home__sheet")?.dataset.stop === "peek");
  const planning = page.waitForRequest(request => new URL(request.url()).pathname === "/api/events/8001/occurrences/2026-12-20/planning");
  await landmark.tap();
  await planning;
  await page.getByRole("heading",{name:"Synthetic event",exact:true}).waitFor();
  await page.getByRole("button",{name:"Sign in to coordinate a ride"}).waitFor();
  await page.getByRole("button",{name:"Back to rides"}).tap();
  await page.getByRole("button",{name:"I need a ride Now"}).waitFor();
  await checkCanvas();
  await choose(page,"Glitz","boardz");
  await page.locator(".zaylist-maps-root .app.mode-boardz").waitFor();
  await page.getByRole("button",{name:"Sellz",exact:true}).click();
  await checkCanvas();
  await page.goBack();
  await page.locator('[data-entity-id="ridez-event-8001"]').waitFor({state:"attached"});
  await checkCanvas();
  await page.goBack();
  await page.getByRole("region",{name:"Eventz directory"}).waitFor();
  await checkCanvas();
  await page.goBack();
  await search.waitFor();
  await checkCanvas();
  await page.goBack();
  await page.locator("#pzSearch").waitFor();
  await checkCanvas();
});

test("A sideways swipe on the full-map drawer changes worlds without adding a page", options, async t => {
  const page = await previewPage(t);
  await page.goto("/?drawer=afterz", { waitUntil:"domcontentloaded" });
  await page.locator(".mobile-home[data-room=afterz]").waitFor();
  await page.goto("/placez/map?mode=mapz&layer=rezources&mapRoom=needz", { waitUntil:"domcontentloaded" });
  const rail = page.getByRole("slider", {name:"Choose a world"});
  await page.locator(".mobile-home[data-full-map=needz]").waitFor();
  const visits = await page.evaluate(() => history.length);
  for (const [room, dx] of [["houz", 130], ["needz", -130]]) {
    const box = await rail.boundingBox();
    const x = box.x + box.width / 2 - dx / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y, { steps: 5 });
    await page.mouse.up();
    await page.locator('.mobile-home[data-full-map="' + room + '"] .mobile-home__sheet[data-stop=half]').waitFor();
    assert.equal(await page.evaluate(() => history.length), visits);
  }
  await page.goBack();
  await page.locator(".mobile-home[data-room=afterz]").waitFor();
});

test("Ridez bookmarks to an unknown landmark keep the drawer available", options, async t => {
  const page = await previewPage(t);
  await page.route(url => url.pathname === "/api/ridez/waypoints", route => route.fulfill({json:[]}));
  const plannerRequests = [];
  page.on("request",request => {
    if (new URL(request.url()).pathname.includes("/api/events/8002/occurrences")) plannerRequests.push(request.url());
  });
  await page.goto("/placez/map?mode=mapz&mapRoom=ridez&rideEvent=8002&rideDate=2026-12-20&" + cameraQuery, {waitUntil:"domcontentloaded"});
  await page.getByRole("button",{name:"I need a ride Now"}).waitFor();
  assert.equal(await page.getByRole("button",{name:"Back to rides"}).count(),0);
  assert.deepEqual(plannerRequests,[]);
});

test("standalone desktop OutZide keeps its public camera when switching to Placez", options, async t => {
  const page = await previewPage(t, 1180);
  const response = await page.goto("/outzide?tab=Wall&" + cameraQuery, {waitUntil:"domcontentloaded"});
  assert.equal(response.status(),200);
  await page.locator(".outz-map-toolbar").getByRole("radio",{name:"PlaceZ",exact:true}).click();
  await page.waitForURL(url => url.pathname === "/placez/map" && url.searchParams.get("mode") === "mapz");
  sameCamera(await page.evaluate(values));
  await page.waitForFunction(() => window.__mapReleaseDiagnostics?.snapshot()?.loaded);
  sameCamera(await page.evaluate(view));
  assert.equal(new URL(page.url()).searchParams.has("tab"),false);
});

test("Placez bottom world slider follows the finger and commits on release", options, async t => {
  const page = await previewPage(t);
  const touch = await page.context().newCDPSession(page);
  const title = page.locator(".mobile-world-dock__title");
  const sheet = page.locator(".mobile-home__sheet");
  const drag = async (distance, destination, hold = false) => {
    const box = await title.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const start = page.url();
    await touch.send("Input.dispatchTouchEvent", {type:"touchStart", touchPoints:[{x,y}]});
    if (hold) await page.waitForTimeout(360); // Past the shell’s hold-to-scrub threshold.
    for (const fraction of [0.3, 0.5, 0.8, 1]) {
      await touch.send("Input.dispatchTouchEvent", {type:"touchMove", touchPoints:[{x:x + distance * fraction,y}]});
    }
    assert.equal(await page.locator(".mobile-home[data-scrubbing]").count(), 0);
    await page.locator(".mobile-world-dock[data-dragging]").waitFor({timeout:3000});
    await page.waitForFunction(name => document.querySelector(".mobile-world-dock__title")?.textContent === name, destination, {timeout:3000});
    assert.equal(page.url(), start);
    await touch.send("Input.dispatchTouchEvent", {type:"touchEnd", touchPoints:[]});
    await page.locator('.mobile-home[data-room="' + destination.toLowerCase() + '"]').waitFor();
    assert.equal(await sheet.getAttribute("data-stop"), "half");
    assert.equal(await page.locator(".world-picker[open]").count(), 0);
  };
  await page.goto("/b?drawer=placez", {waitUntil:"domcontentloaded"});
  await title.waitFor();
  await drag(-64, "Outzide", true);
  // The same distance without a deliberate hold steps one world at a time.
  await drag(64, "Afterz");
  await drag(64, "Placez");
  const grip = await page.locator(".mobile-home__grip").boundingBox();
  const x = grip.x + grip.width / 2, y = grip.y + grip.height / 2;
  await touch.send("Input.dispatchTouchEvent", {type:"touchStart", touchPoints:[{x,y}]});
  for (const dy of [30, 100, 260]) {
    await touch.send("Input.dispatchTouchEvent", {type:"touchMove", touchPoints:[{x,y:y + dy}]});
  }
  await touch.send("Input.dispatchTouchEvent", {type:"touchEnd", touchPoints:[]});
  await page.locator('.mobile-home__sheet[data-stop="peek"]').waitFor();
  await title.tap();
  await page.getByRole("dialog", {name:"All worlds"}).waitFor();
});

test("Eventz full map retains the same canvas and camera across date choices and advanced filters", {...options,timeout:180000},async t=>{
  const page=await previewPage(t);
  page.setDefaultTimeout(55000);
  const response=await page.goto("/placez/map?mode=mapz&layer=events&"+cameraQuery,{waitUntil:"domcontentloaded"});
  assert.equal(response.status(),200);
  const frame=page.locator('.mobile-home[data-full-map="eventz"]');
  await frame.waitFor();
  const canvas=page.locator(".zaylist-maps-root canvas.maplibregl-canvas");
  await canvas.waitFor();
  const original=await canvas.elementHandle();
  const body=frame.getByRole("region",{name:"Eventz directory"});
  await body.getByRole("button",{name:/^Tomorrow$/i}).tap();
  await body.getByRole("button",{name:/^This week$/i}).tap();
  await body.getByRole("button",{name:/^All events$/i}).tap();
  await body.getByRole("searchbox",{name:"Search events or venues"}).fill("No listing can match 8119185");
  await body.getByText(/No upcoming events match/i).waitFor();
  assert.ok(await canvas.evaluate((n,old)=>n===old,original));
  sameCamera(await page.evaluate(values));
  await frame.getByRole("button",{name:/^Back to Eventz$/i}).tap();
  await body.getByRole("button",{name:/^Tomorrow$/i}).waitFor();
  assert.ok(await canvas.evaluate((n,old)=>n===old,original));
});

test("Scenez full map retains the same canvas and camera across directory and board tabs",
  {...options,timeout:180000},async t=>{
    const page=await previewPage(t);
    page.setDefaultTimeout(55000);
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/api/communities",route=>route.fulfill({json:[]}));
    await page.route("**/api/scenez/board/posts",route=>route.fulfill({json:[{
      id:18,slug:"river-club",name:"River Club",title:"Meet at the fountain",body:"Saturday at noon.",
    }]}));
    const res=await page.goto("/placez/map?mode=mapz&mapRoom=scenez&"+cameraQuery,{waitUntil:"domcontentloaded"});
    assert.equal(res.status(),200);
    const frame=page.locator('.mobile-home[data-full-map="scenez"]');
    const body=frame.locator('[data-bdis="scenez"]');
    const canvas=page.locator(".zaylist-maps-root canvas.maplibregl-canvas");
    await canvas.waitFor();
    const original=await canvas.elementHandle();
    const check=async()=>{
      assert.equal(await canvas.count(),1);
      assert.ok(await canvas.evaluate((node,first)=>node===first,original));
      sameCamera(await page.evaluate(values));
      sameCamera(await page.evaluate(view));
    };
    const tab=name=>body.getByRole("group",{name:"Scenez",exact:true}).getByRole("button",{name});
    await tab(/^directory$/i).tap();
    await body.getByRole("searchbox",{name:"Search scenes"}).fill("River");
    await body.getByLabel("Scene type").selectOption("club");
    await check();
    await tab(/^board$/i).tap();
    await body.getByRole("searchbox",{name:"Search scene posts"}).fill("fountain");
    await body.getByText("Meet at the fountain",{exact:true}).waitFor();
    await check();
    await tab(/^featured$/i).tap();
    await body.getByRole("searchbox",{name:"Search scenes"}).waitFor();
    await check();
    assert.deepEqual(errors,[]);
  });

test("Ridez full map retains the same canvas and camera across Need a ride, Offer seats and Ride home",
  {...options,timeout:180000},async t=>{
    const page=await previewPage(t);
    page.setDefaultTimeout(55000);
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/api/ridez/waypoints",route=>route.fulfill({json:[]}));
    const res=await page.goto("/placez/map?mode=mapz&mapRoom=ridez&"+cameraQuery,{waitUntil:"domcontentloaded"});
    assert.equal(res.status(),200);
    const frame=page.locator('.mobile-home[data-full-map="ridez"]');
    const modes=frame.getByRole("navigation",{name:"Ride type"});
    const canvas=page.locator(".zaylist-maps-root canvas.maplibregl-canvas");
    await canvas.waitFor();
    const original=await canvas.elementHandle();
    for(const name of [/^Need a ride$/i,/^Offer seats$/i,/^Ride home$/i,/^Need a ride$/i]){
      await modes.getByRole("button",{name}).tap();
      await modes.getByRole("button",{name,pressed:true}).waitFor();
      assert.equal(await modes.getByRole("button",{pressed:true}).count(),1);
      assert.equal(await canvas.count(),1);
      assert.ok(await canvas.evaluate((node,first)=>node===first,original));
      sameCamera(await page.evaluate(values));
      sameCamera(await page.evaluate(view));
    }
    assert.deepEqual(errors,[]);
  });

test("Needz full map retains camera and canvas across area, private search and provider return",
  {...options,timeout:210000},async t=>{
    const page=await previewPage(t,402);
    page.setDefaultTimeout(55000);
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.addInitScript(()=>{
      window.locationCalls=0;
      const denied=(_ok,fail)=>{window.locationCalls++;fail?.({code:1});return 1;};
      Object.defineProperty(navigator,"geolocation",{value:{getCurrentPosition:denied,watchPosition:denied,clearWatch(){}}});
    });
    await page.route("**/api/**",route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(req.method()!=="GET")return route.fulfill({json:{ok:true}});
      if(path==="/api/auth/session")return route.fulfill({status:401,json:{}});
      const fixtures={
        "/api/home/stats":{},"/api/hub/feed":{items:[],nextCursor:null},
        "/api/needz/map-waypoints":[{id:"fixture-needz",resource:"Prism Health",name:"Synthetic public clinic",
          coordinates:[-122.649,45.526],category:"health",accent:"var(--neon-cyan)",logo:"/mapz-map/icons/types/healthcare.svg"}],
      };
      return route.fulfill({json:fixtures[path]??[]});
    });
    const res=await page.goto("/placez/map?mode=mapz&mapRoom=needz&layer=rezources&"+cameraQuery,
      {waitUntil:"domcontentloaded"});
    assert.equal(res.status(),200);
    const room=page.locator('.mobile-home[data-full-map="needz"] [data-bdis="needz"]');
    const search=room.getByRole("searchbox",{name:"Search services or organizations"});
    const area=room.getByRole("combobox",{name:"Service area"});
    const pin=page.locator('[data-entity-id="fixture-needz"]');
    const canvas=page.locator(".zaylist-maps-root canvas.maplibregl-canvas");
    await canvas.waitFor();
    const original=await canvas.elementHandle();
    const check=async()=>{
      assert.equal(await canvas.count(),1);
      assert.ok(await canvas.evaluate((node,first)=>node===first,original));
      sameCamera(await page.evaluate(values));
      sameCamera(await page.evaluate(view));
      assert.equal(await page.evaluate(()=>window.locationCalls),0);
      assert.equal(new URL(page.url()).searchParams.has("q"),false);
    };
    await pin.waitFor({state:"attached"});
    await area.selectOption("OR");
    await search.fill("No service matches 590172");
    await pin.waitFor({state:"detached"});
    await check();
    await search.fill("Prism");
    await pin.waitFor({state:"attached"});
    await room.locator(".bdis-service").getByRole("button",{name:/Prism Health/i}).first().tap();
    await page.getByRole("dialog",{name:"Prism Health",exact:true}).waitFor();
    await page.getByRole("button",{name:"Close resource"}).tap();
    await search.waitFor();
    assert.equal(await search.inputValue(),"Prism");
    assert.equal(await area.inputValue(),"OR");
    await check();
    await page.locator(".mobile-home__grip").press("Enter");
    await page.locator('.mobile-home__sheet[data-stop="peek"]').waitFor();
    await pin.waitFor({state:"attached"});
    await check();
    assert.deepEqual(errors,[]);
  });
