// Run after the production build. Intercept every request so this test cannot
// contact a live account, submit registration or load an external map.
import { test } from "node:test";
import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

function ticketVisible() {
  const canvas = document.querySelector('.mobile-home[data-room="eventz"] canvas[data-rim]');
  if (!canvas || !canvas.width || !canvas.height) return false;
  const ctx = canvas.getContext("2d");
  const dpr = Math.min(2, devicePixelRatio);
  function cyan(x, y) {
    const px = Math.round(canvas.width / 2 + x * dpr);
    const py = Math.round(canvas.height / 2 + y * dpr);
    const data = ctx.getImageData(px - 2, py - 2, 5, 5).data;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 100 && data[i+1] > 165 && data[i+2] > 165 && data[i+3] > 155) return true;
    }
    return false;
  }
  // Top and bottom edges extend beyond the resting pill. The tear-off stub crosses the middle.
  return cyan(-14,-17) && cyan(-14,17) && cyan(7,0);
}

test("Home pairs guest world slides with the dock and /b opens live discovery drawers", { timeout: 360000 }, async t => {
  const root = path.resolve(import.meta.dirname, "../dist/public");
  await stat(path.join(root, "index.html"));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--disable-webgl"] });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block",
  });
  const errors = [], api = new Set();
  page.on("pageerror", error => errors.push(error.message));
  const origin = "https://home.test";
  // The current wall defaults to the next seven days, in Pacific time.
  const eventDate = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const listing = {
    id: 70001, title: "Test Night", venueName: "Test Venue", status: "LIVE",
    isPublic: true, isPrivate: false, admission: "FREE", eventTypes: "[]",
    dateStart: eventDate + "T19:00:00", dateEnd: eventDate + "T22:00:00",
    dayOfWeek: new Date(eventDate).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }).toUpperCase(),
  };
  const eventPath = "/events/70001/test-night";
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const name = url.pathname;
    if (name.startsWith("/api/")) {
      api.add(name);
      if (name === "/api/events" && url.searchParams.get("visibility") === "public") {
        return route.fulfill({ json: [listing] });
      }
      if (name === "/api/events/70001") return route.fulfill({ json: listing });
      if (name === "/api/directory") return route.fulfill({ json: [
        { id: 10001, type: "cafe", status: "OPEN", name: "Test Coffee", lat: 45.53, lng: -122.66, neighborhood: "West", address: "Test location", description: "Roaster", upcomingEvents: [] },
        { id: 10002, type: "bar", status: "CLOSED", name: "Closed Bar", neighborhood: "East", address: "Test location", description: "Nightlife", upcomingEvents: [] },
      ] });
      if (name === "/api/auth/session") return route.fulfill({ status: 401, json: {} });
      if (name === "/api/home/stats") return route.fulfill({ json: { eventCount: 11, placesCount: 22, newUsers90Days: 33 } });
      return route.fulfill({ status: 404, json: {} });
    }
    const appRoute = ["/", "/b", "/events", eventPath, "/flyer-wall"].includes(name);
    const file = path.resolve(root, appRoute ? "index.html" : decodeURIComponent(name.slice(1)));
    if (!file.startsWith(root + path.sep) || !(await stat(file).catch(() => null))?.isFile()) return route.abort();
    return route.fulfill({ path: file });
  });
  await page.goto(origin);
  const grip = page.locator(".mobile-home__grip");
  const dock = page.locator("nav.mobile-world-dock");
  async function checkRim() {
    const sheet = page.locator(".mobile-home__sheet");
    await sheet.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished.catch(() => {}))));
    const rim = sheet.locator(".mobile-home__band canvas[data-rim]");
    await rim.waitFor();
    assert.equal(await page.locator("canvas[data-rim]").count(), 1);
    assert.equal(await dock.locator("canvas").count(), 0, "Bottom dock stays static");
    const box = await rim.boundingBox();
    assert.ok(Math.abs(box.y + box.height / 2 - (await sheet.boundingBox()).y) <= 1,
      "Gel centerline follows the top of the drawer");
  }
  await page.locator('[data-stop="half"] .world-tour').waitFor();
  await checkRim();
  const globe = await page.locator(".mobile-home__globe canvas").elementHandle();
  assert.equal(await page.locator(".site-header,.site-footer,.site-hub-mobile-bar,.home-front").count(), 0);
  assert.equal(await page.locator(".home-stat-strip").count(), 0);
  for (const [width, height] of [[320,568],[375,667],[390,844],[430,932]]) {
    await page.setViewportSize({width, height});
    await checkRim();
    const cta = await page.locator(".world-tour__join").boundingBox();
    const dockBox = await dock.boundingBox();
    const art = page.locator('.world-tour article[aria-hidden="false"] img');
    assert.equal(await art.count(), 0, "The globe carries the Hub logo in the half drawer");
    assert.ok(cta.y + cta.height <= dockBox.y, "Registration fits above dock at " + width);
  }
  await grip.press("ArrowUp");
  await page.locator('[data-stop="full"] .world-tour').waitFor();
  await checkRim();
  const slider = page.getByRole("slider", { name: "Choose a world" });
  const seen = new Set();
  for (let i = 0; i < 12; i++) {
    const title = await slider.getAttribute("aria-valuetext");
    seen.add(title);
    const labels = dock.locator(".mobile-world-dock__title, .mobile-world-dock__step");
    assert.equal(await dock.locator(".mobile-world-dock__title").textContent(), title);
    assert.equal(await dock.locator('[data-side="before"]').count(), i === 0 ? 0 : 1);
    assert.equal(await dock.locator('[data-side="after"]').count(), i === 11 ? 0 : 1);
    assert.deepEqual(
      await labels.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).textTransform)),
      Array(i === 0 || i === 11 ? 2 : 3).fill("uppercase"),
    );
    const active = page.locator('.world-tour article[aria-hidden="false"]');
    const src = await active.locator("img").getAttribute("src");
    if (title !== "Hub") assert.match(src, /^\/brand\/tour\/rev4\/.+\.webp$/);
    await active.locator("img").evaluate(image => image.decode());
    if (title === "Needz") {
      assert.equal(src, "/brand/tour/rev4/needz.webp");
      assert.deepEqual(await active.locator("a").evaluateAll(links => links.map(a => a.search)),
        ["?drawer=needz&q=groceries", "?drawer=needz&q=rent", "?drawer=needz&q=utilities"]);
    }
    assert.equal(await page.locator('.world-tour article[aria-hidden="false"]').getAttribute("aria-label"), title);
    assert.ok(await page.getByRole("button", { name: "Sign up for Zaylist" }).isVisible());
    if (i < 11) await dock.getByRole("button", { name: /^Next world, / }).tap();
  }
  assert.equal(seen.size, 12);
  await slider.press("Home");
  await slider.press("ArrowRight");
  await page.locator('.world-tour article[aria-label="Placez"][aria-hidden="false"]').waitFor();
  await page.getByRole("button", { name: "Sign up for Zaylist" }).tap();
  await page.getByRole("dialog").getByText("Your account", {exact: true}).waitFor();
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).tap();
  await slider.press("End");
  const tickets = page.locator(".mobile-lip").getByRole("link", { name: "Flyer Wall", exact: true });
  assert.equal(await tickets.getAttribute("href"), "/flyer-wall");
  await page.getByRole("link", {name:"Open Eventz"}).tap();
  await page.getByRole("region", {name:"Eventz directory"}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get("drawer"), "eventz");
  await page.getByRole("button", { name:/^This week$/i }).tap();
  await page.locator('.ez-shows[data-eventz="U47"]').waitFor();
  await page.getByRole("button", { name:/^All events$/i }).tap();
  await page.getByRole("button", {name:/This weekend/i}).tap();
  await page.getByRole("link", {name:"Close Eventz"}).tap();
  await page.locator('.world-tour article[aria-label="Eventz"][aria-hidden="false"]').waitFor();
  await grip.tap();
  await page.locator('[data-stop="peek"]').waitFor();
  assert.ok(await globe.evaluate(node => node.isConnected));
  assert.ok(!api.has("/api/hub/deck"));
  await page.setViewportSize({ width: 1280, height: 860 });
  // Desktop now retains the same drawer and world dock when resized.
  await page.locator(".mobile-home").waitFor();
  await dock.waitFor();
  assert.equal(await page.locator(".home-front").count(), 0);
  // /b shares the real drawer components and session. It never opens the demo site.
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(origin + "/b");
    const actions = page.getByRole("navigation", { name: "Worlds" });
    async function enter(name) {
      await actions.getByRole("button", { name: /all worlds/i }).click();
      await page.getByRole("dialog", {name: "All worlds"}).getByRole("button", {name, exact:true}).click();
    }
    await page.getByRole("button", { name: "Join, sign in or learn about Zaylist" }).click();
    await page.locator('[data-access="A01"]').getByRole("button", { name: "Log in", exact: true }).click();
    await page.getByRole("dialog", { name: "Log in" }).getByPlaceholder("Username or email").waitFor();
    await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
    await tickets.click();
    // Accessible flyer names include the Pacific date and venue after the title.
    const poster = page.getByRole("link", { name: /^Open Test Night, .+, Test Venue$/ });
    await poster.waitFor();
    assert.equal(page.url(), origin + "/flyer-wall");
    await poster.click();
    const detail = page.getByRole("region", { name: listing.title, exact: true });
    await detail.waitFor();
    assert.equal(new URL(page.url()).pathname, eventPath);
    assert.equal(new URL(page.url()).searchParams.get("date"), eventDate);
    await detail.getByRole("button", { name: "Back to Flyer Wall", exact: true }).click();
    await poster.waitFor();
    assert.equal(page.url(), origin + "/flyer-wall");
    await page.goBack();
    await actions.waitFor();
    assert.equal(page.url(), origin + "/b");
    await enter("Eventz");
    const directory = page.getByRole("region", { name: "Eventz directory" });
    await directory.waitFor();
    assert.equal(await directory.getByRole("link", {name: "Flyer Wall"}).getAttribute("href"), "/flyer-wall");
    assert.equal(page.url(), origin + "/b?drawer=eventz");
    await page.goBack();
    await enter("Placez");
    // WebGL is disabled for this tour. Real pan, zoom, pins and retry
    // are exercised with the pinned engine in demo-b-shared-map-browser.
    const unsupported = page.locator('.world-map-status[data-phase="unsupported"]');
    await unsupported.waitFor();
    assert.match(await unsupported.innerText(), /WebGL 2/);
    assert.equal(await page.getByRole("img", {name:"Central Portland map preview"}).count(), 0);
    assert.equal(await page.getByRole("link", {name:"Open map", exact:true}).count(), 0);
    await unsupported.getByRole("button", {name:"Retry map"}).click();
    await unsupported.waitFor();
    await page.locator('.mobile-home__sheet[data-stop="half"]').waitFor();
    await grip.press("ArrowUp");
    await page.locator("#pzrFilter").click();
    await page.getByRole("button", { name: "Coffee & conversation", exact: true }).click();
    await page.getByRole("button", { name: "View details for Test Coffee" }).waitFor();
    assert.equal(page.url(), origin + "/b?drawer=placez");
    assert.equal(await page.getByText("Closed Bar").count(), 0);
    await page.getByRole("link", { name: "Close Placez" }).click();
    await actions.waitFor();
    assert.equal(page.url(), origin + "/b");
    assert.ok(api.has("/api/directory") && api.has("/api/events"));
    // Navigate the published wheel in order, including the multi-metal Glitz
    // animation. A working isolated card can still fail on the moving rim.
    // Back to Home restores the first open stop before exploring the tour.
    await page.locator('.mobile-home__sheet[data-stop="half"]').waitFor();
    await grip.press("ArrowUp");
    await page.locator(".world-tour").waitFor();
    await slider.press("Home");
    await page.locator('.world-tour article[aria-label="Hub"][aria-hidden="false"]').waitFor();
    await grip.press("Enter");
    await actions.waitFor();
    await page.emulateMedia({ reducedMotion: width === 390 ? "no-preference" : "reduce" });
    // Wheel order, owner direction 29 Dec 2026: Scenez sits sixth.
    for (const room of ["placez", "afterz", "outzide", "zaydark", "scenez", "ridez",
      "houz", "needz", "gigz", "boardz", "eventz"]) {
      await slider.press("ArrowRight");
      const body = page.locator('.mobile-home[data-room="' + room + '"] #home-drawer');
      if (room === "afterz") {
        const tabs = body.getByRole("navigation", { name: "Afterz" });
        await tabs.waitFor();
        assert.deepEqual(await tabs.getByRole("button").allTextContents(), ["Host", "Going", "Invites", "Info"]);
      }
      if (room === "eventz") {
        await body.locator(".ez-days-top").waitFor();
        await page.waitForFunction(ticketVisible, null, { polling: 150 });
        assert.equal(await body.locator(".ez-shows > .ez-logo").count(), 0);
      } else {
        const logo = body.locator('img[src^="/brand/tour/rev4/"]').first();
        await logo.waitFor({ state: "visible" });
        await logo.evaluate(img => img.decode());
        assert.ok((await logo.boundingBox()).height > 0, room + " has visible artwork");
      }
      assert.equal(page.url(), origin + "/b?drawer=" + (room === "boardz" ? "glitz" : room));
      assert.ok(await body.evaluate(n => n.scrollWidth === n.clientWidth), room + " fits at " + width);
      if (room === "boardz") {
        assert.equal(await slider.getAttribute("aria-valuetext"), "Glitz");
        await page.waitForTimeout(900);
      }
    }
    await slider.press("Home");
    await page.locator(".world-tour").waitFor();
    assert.equal(await page.locator(".b-map").count(), 0);
  }
  // Dispatch real touch sequences so native scroll snap, map panning and
  // the drawer's pointer capture all compete with the same page gesture.
  const touch = await page.context().newCDPSession(page);
  async function swipe(surface, dx, dy = 0) {
    const box = await surface.boundingBox();
    const start = Date.now() / 1000 - .12;
    for (let i = 0; i <= 5; i++) {
      const x = box.x + box.width / 2 + dx * (i / 5 - .5);
      const y = box.y + box.height / 2 + dy * (i / 5 - .5);
      await touch.send("Input.dispatchTouchEvent", {
        type: i ? "touchMove" : "touchStart", timestamp: start + i * .02, touchPoints: [{ x, y }],
      });
    }
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", timestamp: start + .12, touchPoints: [] });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  // A fresh shared link has no wall history. Back should open the Eventz calendar.
  await page.goto(origin + eventPath + "?date=" + eventDate);
  const shared = page.getByRole("region", { name: listing.title, exact: true });
  await shared.getByRole("button", { name: "Back", exact: true }).tap();
  await page.getByRole("region", { name: "Eventz directory" }).waitFor();
  assert.equal(page.url(), origin + "/b?drawer=eventz");
  await page.goto(origin + "/events");
  await page.getByRole("region", { name: "Eventz directory" }).waitFor();
  assert.equal(page.url(), origin + "/b?drawer=eventz");
  await page.goto(origin + "/?drawer=needz");
  await page.locator('.mobile-home[data-room="needz"] .mobile-home__band[style]').waitFor();
  const band = page.locator(".mobile-home__band");
  await checkRim();
  const initialBand = await band.getAttribute("style");
  // An explicit Open or reselect must not leave the selected drawer collapsed.
  for (const viaPicker of [false, true]) {
    await grip.press("Enter");
    await page.locator(".mobile-home__sheet[data-stop=peek]").waitFor();
    assert.equal(await grip.getAttribute("aria-label"), "Open Needz drawer");
    if (viaPicker) {
      await dock.locator("button[aria-haspopup=dialog]").tap();
      await page.locator(".world-picker button[aria-current=true]").tap();
    } else {
      await page.getByRole("link", { name: "Open Needz" }).tap();
    }
    await page.locator('.mobile-home[data-room="needz"] [data-stop="half"]').waitFor();
    await checkRim();
  }
  // The grip is vertical only. The world wheel handles horizontal swipes.
  await swipe(grip, -72);
  assert.equal(page.url(), origin + "/?drawer=needz");
  await swipe(slider, -140);
  // Sideways navigation must preserve the user's drawer height.
  await page.locator('.mobile-home[data-room="gigz"] [data-stop="half"]').waitFor();
  assert.equal(page.url(), origin + "/?drawer=gigz");
  await page.waitForFunction(initial =>
    document.querySelector(".mobile-home__band").getAttribute("style") !== initial, initialBand);
  // Starting a pinch after a horizontal drag must revoke the swipe on both lifts.
  const touchAt = (type, ...xs) => touch.send("Input.dispatchTouchEvent", {
    type, touchPoints: xs.map((x, id) => ({id, x, y: 180})),
  });
  await touchAt("touchStart", 290);
  await touchAt("touchMove", 175);
  await touchAt("touchStart", 175, 260);
  await touchAt("touchMove", 110, 320);
  await touchAt("touchEnd");
  assert.equal(page.url(), origin + "/?drawer=gigz");
  await page.goto(origin + "/b?drawer=needz");
  const logo = room => page.locator(`#home-drawer img[src$="/${room}.webp"]`).first();
  await logo("needz").waitFor();
  await checkRim();
  // Hold the wheel, preview another world, then return to center to cancel.
  const rail = await slider.boundingBox();
  const finger = (type, dx = 0) => touch.send("Input.dispatchTouchEvent", {
    type, touchPoints: type === "touchEnd" ? [] : [{x: rail.x + rail.width / 2 + dx, y: rail.y + rail.height / 2}],
  });
  await finger("touchStart");
  await page.waitForTimeout(380);
  const scrubbing = page.locator(".mobile-home[data-scrubbing]");
  assert.ok(await scrubbing.isVisible(), "Holding the rim starts world preview");
  await finger("touchMove", -64);
  await finger("touchMove", 0);
  await finger("touchEnd");
  await scrubbing.waitFor({state: "detached"});
  assert.equal(await slider.getAttribute("aria-valuetext"), "Needz");
  assert.equal(page.url(), origin + "/b?drawer=needz");
  await swipe(logo("needz"), -220);
  await logo("gigz").waitFor();
  assert.equal(page.url(), origin + "/b?drawer=gigz");
  await swipe(logo("gigz"), 220);
  await logo("needz").waitFor();
  await swipe(page.locator("#home-drawer"), 85, -220);
  assert.equal(page.url(), origin + "/b?drawer=needz");

  await slider.press("Home");
  const slide = name => page.locator(`article[aria-hidden="false"][aria-label="${name}"] .world-tour__art`);
  await page.locator('.world-tour article[aria-hidden="false"][aria-label="Hub"]').waitFor();
  // In the half-height Hub the globe carries the logo. Expand to swipe the artwork.
  await grip.press("ArrowUp");
  await slide("Hub").waitFor();
  await checkRim();
  const intro = page.locator('.world-tour article[aria-hidden="false"]');
  assert.match(await intro.locator("h2").innerText(), /^Portland, in person\.$/i);
  assert.equal(await intro.locator("li").count(), 3);
  const join = page.locator(".world-tour__join");
  const joinBox = await join.boundingBox();
  assert.ok(joinBox.y + joinBox.height <= (await dock.boundingBox()).y);
  for (const [from, to, dx] of [["Hub", "Eventz", 230], ["Eventz", "Hub", -230]]) {
    await swipe(slide(from), dx);
    await slide(to).waitFor();
    await page.locator(".world-tour__rail").evaluate(async el => {
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      if (Math.abs(el.querySelector('[aria-hidden=false]').getBoundingClientRect().x - el.getBoundingClientRect().x) > 1) {
        throw new Error("Tour did not settle at the selected slide");
      }
    });
    assert.equal(await slider.getAttribute("aria-valuetext"), to);
  }
  await swipe(slide("Hub"), -230);
  await slide("Placez").waitFor();
  await swipe(slider, 85);
  await slide("Hub").waitFor();
  assert.equal(page.url(), origin + "/b?drawer=hub");

  // A visitor can return to Glitz on exactly the same wheel position.
  for (let i = 0; i < 3; i++) await slider.press("ArrowLeft");
  await slide("Glitz").waitFor();
  const glitzGold = "rgb(212, 175, 55)";
  assert.equal(await join.evaluate(el => getComputedStyle(el).backgroundColor), glitzGold);
  await page.getByRole("link", { name: "Open Glitz" }).click();
  await page.locator('button[data-metal="sellz"]').click();
  await slider.locator('canvas[data-metal="sellz"]').waitFor();
  await page.getByRole("link", { name: "Close Glitz" }).click();
  await slide("Glitz").waitFor();
  await slider.locator('canvas:not([data-metal])').waitFor();
  assert.equal(await join.evaluate(el => getComputedStyle(el).backgroundColor), glitzGold);

  await page.goto(origin + "/b?drawer=placez");
  await page.locator('.world-map-status[data-phase="unsupported"]').waitFor();
  // A gesture over the map strip must never navigate the drawer.
  await swipe(page.locator(".world-map-status"), -144);
  assert.equal(page.url(), origin + "/b?drawer=placez");
  // A mouse or trackpad drag on the masthead used to drag the logo file.
  await grip.press("ArrowUp");
  const masthead = page.locator("#home-drawer img.pl-embedded-logo");
  await masthead.waitFor();
  await page.locator(".mobile-home__sheet").evaluate(el =>
    Promise.all(el.getAnimations().map(a => a.finished.catch(() => {}))));
  const box = await masthead.boundingBox();
  await page.mouse.move(box.x + box.width * .8, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .2, box.y + box.height / 2, {steps: 12});
  await page.mouse.up();
  await page.locator('.mobile-home[data-room="afterz"]').waitFor();
  assert.equal(page.url(), origin + "/b?drawer=afterz");
  assert.deepEqual(errors, []);
});

test("B builders stay in the app, gate writes and close to the originating room", {timeout: 60000}, async t => {
  const root = path.resolve(import.meta.dirname, "../dist/public");
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined, args:["--disable-webgl"]});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:390, height:844}, reducedMotion:"reduce", isMobile:true, hasTouch:true, serviceWorkers:"block"});
  const origin = "https://home.test";
  const errors = [], writes = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    const name = url.pathname;
    if (name.startsWith("/api/")) {
      if (!["GET","HEAD"].includes(request.method()) && /submit|directory|housing|sellz|gifting|communities|gigs|afterz|messages/.test(name)) writes.push(name);
      if (name === "/api/auth/session") return route.fulfill({status:401,json:{}});
      if (name === "/api/home/stats") return route.fulfill({json:{eventCount:0,placesCount:0,newUsers90Days:0}});
      return route.fulfill({json:[]});
    }
    const file = path.resolve(root,name === "/b" ? "index.html" : decodeURIComponent(name.slice(1)));
    if (!file.startsWith(root + path.sep) || !(await stat(file).catch(() => null))?.isFile()) return route.abort();
    return route.fulfill({path:file});
  });
  const link = name => page.getByRole("link", {name, exact:true});
  const button = name => page.getByRole("button", {name, exact:true});
  const form = page.locator(".b-builder");
  await page.goto(origin + "/b?drawer=eventz");
  await link("Post event").click();
  await page.getByRole("dialog",{name:"Log in"}).waitFor();
  assert.equal(page.url(),origin+"/b?drawer=eventz&builder=eventz");
  await page.getByRole("dialog").getByRole("button",{name:"Close",exact:true}).click();
  await link("Post event").waitFor();
  assert.equal(page.url(),origin + "/b?drawer=eventz");
  await page.goto(origin + "/b?drawer=placez");
  await link("Add a place").click();
  await form.getByRole("button", {name:"Sign in", exact:true}).waitFor();
  await page.reload();
  await form.getByRole("button", {name:"Create account", exact:true}).waitFor();
  assert.equal(await form.getAttribute("data-builder"), "placez");
  await button("Close builder").click();
  await link("Add a place").waitFor();
  assert.equal(page.url(),origin+"/b?drawer=placez");
  await page.goto(origin+"/b?drawer=gigz&builder=profile");
  await page.locator("[data-market=gigz]").waitFor();
  assert.equal(await form.count(),0);
  await page.goto(origin+"/b?drawer=hub&builder=profile");
  await form.getByRole("button", {name:"Sign in",exact:true}).waitFor();
  await button("Close builder").press("Escape");
  await page.locator(".world-tour").waitFor();
  assert.deepEqual(writes,[]);
  assert.deepEqual(errors,[]);
});

test("The mobile drawer holds halfway after a pull from either end", { timeout: 75_000 }, async t => {
  const root = path.resolve(import.meta.dirname, "../dist/public");
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--disable-webgl"] });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block",
  });
  const origin = "https://home.test";
  await page.route("**/*", async route => {
    const { origin: host, pathname } = new URL(route.request().url());
    if (host !== origin) return route.abort();
    if (pathname === "/api/auth/session") return route.fulfill({ status: 401, json: {} });
    if (pathname.startsWith("/api/")) return route.fulfill({ json: [] });
    const file = path.resolve(root, pathname === "/" ? "index.html" : decodeURIComponent(pathname.slice(1)));
    if (!file.startsWith(root + path.sep) || !(await stat(file).catch(() => null))?.isFile()) return route.abort();
    return route.fulfill({ path: file });
  });
  const grip = page.locator(".mobile-home__grip");
  const sheet = page.locator(".mobile-home__sheet");
  const touch = await page.context().newCDPSession(page);
  const waitStill = () => sheet.evaluate(async el => { await Promise.all(el.getAnimations().map(a => a.finished)); });
  // The invitation cover has a higher stop than the regular Afterz drawer.
  // Pull each one back to its actual position from both ends.
  let regularTop = 0;
  for (const suffix of ["", "&gathering=fixture"]) {
    await page.goto(origin + "/?drawer=afterz" + suffix);
    if (suffix) await page.locator(".afterz-invite-sheet").waitFor({ state: "attached" });
    await page.locator('.mobile-home__sheet[data-stop="half"]').waitFor();
    await waitStill();
    const halfTop = (await sheet.boundingBox()).y;
    if (suffix) assert.ok(halfTop < regularTop, "Invitation should keep its own half stop");
    else regularTop = halfTop;
    for (const [key, from] of [["ArrowUp", "full"], ["Escape", "peek"]]) {
      await grip.press(key);
      await page.locator('.mobile-home__sheet[data-stop="' + from + '"]').waitFor();
      await waitStill();
      const box = await grip.boundingBox();
      const delta = halfTop - (await sheet.boundingBox()).y;
      const start = Date.now() / 1000 - .32;
      for (let i = 0; i <= 10; i++) {
        await touch.send("Input.dispatchTouchEvent", {
          type: i ? "touchMove" : "touchStart", timestamp: start + i * .03,
          touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 + delta * i / 10 }],
        });
      }
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", timestamp: start + .31, touchPoints: [] });
      await page.locator('.mobile-home__sheet[data-stop="half"]:not([data-dragging])').waitFor({ timeout: 3000 });
      await waitStill();
      assert.equal(await sheet.getAttribute("data-stop"), "half", "Releasing from " + from + " should hold halfway");
      assert.ok(Math.abs((await sheet.boundingBox()).y - halfTop) <= 1);
    }
  }
});
