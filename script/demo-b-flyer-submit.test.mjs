import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { chromium } from "playwright";

// Use a built local app. The first five cases fixture only API data and art.
// Cold links, refreshes and the loaded modules go to the built Express server.
const preview = process.env.ZAYLIST_LOCAL_PREVIEW;
const options = { skip: !preview && "Set ZAYLIST_LOCAL_PREVIEW to the local built app", timeout: 90_000 };
const events = Array.from({length: 42}, (_, index) => ({
  id: index + 10000, title: "Flyer " + index, venueName: "Test Hall",
  dateStart: "2027-01-22T20:00:00-08:00", dateEnd: "2027-01-22T22:00:00-08:00",
  dayOfWeek: "FRI", description: "Test event", admission: "FREE", ageRequirement: "21_PLUS",
  posterImageUrl: "/wall-test.svg", isPublic: true, isPrivate: false, eventTypes: "[]", status: "LIVE",
}));

async function localPhone(t) {
  const origin = new URL(preview).origin;
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
  const browser = await chromium.launch({executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined});
  t.after(async () => {
    if (!t.passed && !page.isClosed()) t.diagnostic(page.url()+" "+(await page.locator("body").innerText()).slice(-780));
    await browser.close();
  });
  const page = await browser.newPage({
    baseURL: origin, viewport: {width:390,height:844}, isMobile:true, hasTouch:true,
    reducedMotion:"reduce", serviceWorkers:"block",
  });
  await isolateMobilePreview(page);
  await page.addInitScript(()=>{
    for (const key of ["skip","welcome"])localStorage.setItem("zaylist:whats-new:2.0:900001:"+key,"1");
  });
  page.setDefaultTimeout(45_000);
  return page;
}

async function phone(t, member = false) {
  const page = await localPhone(t);
  await page.clock.setFixedTime(new Date("2027-01-20T19:00:00-08:00"));
  const writes = [], errors = [];
  page.on("pageerror", err => errors.push(err.message));
  await page.route("**/wall-test.svg", route => route.fulfill({contentType:"image/svg+xml",
    body:'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="180"><rect width="120" height="180" fill="navy"/></svg>'}));
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/submit" && route.request().method() === "POST") writes.push(path);
    if (path === "/api/events" || path === "/api/events/unclaimed") return route.fulfill({json:events});
    if (path === "/api/gigs") return route.fulfill({json:[{id:8,title:"Test lighting gig",gigDate:"2027-01-22",createdAt:"2027-01-20T20:00:00Z",status:"LIVE"}]});
    if (path === "/api/events/12000") return route.fulfill({json:{...events[30],id:12000,title:"Shared listing"}});
    if (path === "/api/me/zaylist") return route.fulfill({json:{entries:[]}});
    if (path === "/api/hub/workspace") return route.fulfill({json:{events:[],venues:[],personal:{}}});
    if (path === "/api/hub/feed") return route.fulfill({json:{items:[],nextCursor:null}});
    if (path === "/api/system-diagnostics/client-error") errors.push(route.request().postDataJSON().message);
    if (path === "/api/auth/session") return route.fulfill({json: member
      ? {id:900001,username:"testmember",displayName:"Test Member",avatarChoice:1,promoterStatus:"none",communityStandardsAgreedAt:"2026-12-01T00:00:00Z",communityStandardsVersion:"2026-07-15"}
      : null});
    if (path === "/api/card-notifications") return route.fulfill({json:{placez:[],scenez:[],outzide:[]}});
    if (path === "/api/organizer/events/metrics") return route.fulfill({json:{events:[]}});
    return route.fulfill({json:[]});
  });
  t.after(() => {
    assert.deepEqual(writes, [], "an anonymous or incomplete submission must never be sent");
    assert.deepEqual(errors, []);
  });
  return page;
}

test("the dedicated wall opens the existing sign-in gated event builder and returns to its caller", options, async t => {
  const page = await phone(t);
  const response = await page.goto("/flyer-wall?sort=title_za");
  assert.equal(response.status(), 200);
  const source = page.url();
  const slot = page.getByRole("link",{name:"Submit an event"}).first();
  await slot.tap();
  assert.equal(new URL(page.url()).searchParams.get("builder"), "eventz");
  const login = page.getByRole("dialog",{name:"Log in"});
  await login.getByRole("button",{name:"Close",exact:true}).tap();
  await slot.waitFor();
  assert.equal(page.url(), source);
  await slot.tap();
  await login.waitFor();
  await page.goBack();
  await slot.waitFor();
  assert.equal(page.url(), source);

  const eventz = "/b?drawer=eventz";
  assert.equal((await page.goto(eventz)).status(), 200);
  const tickets = page.locator(".mobile-lip").getByRole("link",{name:"Flyer Wall",exact:true});
  await tickets.tap();
  await slot.waitFor();
  assert.equal(new URL(page.url()).pathname, "/flyer-wall");
  assert.equal(await page.locator(".mobile-home, .events-page").count(), 0);
  await slot.tap();
  await login.waitFor();
  await page.goBack();
  await page.getByRole("link",{name:"Back",exact:true}).tap();
  await tickets.waitFor();
  assert.equal(page.url(), new URL(eventz, preview).href);
});

test("a loaded flyer opens its exact event, retains the wall position and works when shared", {...options, timeout: 180_000}, async t => {
  const page = await phone(t);
  // Capture the native share request without opening an external app.
  await page.addInitScript(() => Object.defineProperty(navigator,"share",{
    value: async payload => { window.sharedEvent = payload; },
  }));
  await page.goto("/flyer-wall");
  await page.getByRole("button",{name:"Load more"}).tap();
  const sheet = page.locator('.dbfw-sheet[data-event-id="10030"]');
  await sheet.locator("img").waitFor();
  await sheet.scrollIntoViewIfNeeded();
  await page.getByRole("link", {name:"Open gig: Test lighting gig"}).waitFor();
  assert.equal(await page.locator(".events-page").count(), 0);
  const before = await sheet.boundingBox();
  await sheet.getByRole("link",{name:/^Open Flyer 30, .*Test Hall$/i}).tap();
  const detail = page.locator(".ezb-detail");
  await detail.getByRole("heading",{name:/^Flyer 30$/i}).waitFor();
  const url = new URL(page.url());
  assert.equal(url.pathname, "/events/10030/flyer-30");
  assert.equal(url.searchParams.get("date"), "2027-01-22");
  await detail.getByRole("button",{name:/^Share$/i}).tap();
  const shared = await page.evaluate(() => window.sharedEvent);
  assert.equal(shared.title, "Flyer 30");
  assert.equal(shared.url, url.href);
  await detail.getByRole("link",{name:/^Afterz$/i}).tap();
  await page.locator('.mobile-home[data-room="afterz"]').waitFor();
  assert.equal(new URL(page.url()).searchParams.get("event"), "10030");
  await page.getByRole("link",{name:/^Close Afterz$/i}).tap();
  await detail.getByRole("heading",{name:/^Flyer 30$/i}).waitFor();
  assert.equal(page.url(), url.href);
  await detail.getByRole("button",{name:/^Back to Flyer Wall$/i}).tap();
  await sheet.waitFor();
  await page.waitForFunction(top => Math.abs(document.querySelector('.dbfw-sheet[data-event-id="10030"]').getBoundingClientRect().top - top) < 2, before.y);
  for (const path of [shared.url, "/events/10030", "/events?event=10030&date=2027-01-22"]) {
    assert.equal((await page.goto(path)).status(), 200);
    await detail.getByRole("heading",{name:/^Flyer 30$/i}).waitFor();
    assert.equal((await page.reload()).status(), 200);
    await detail.getByRole("heading",{name:/^Flyer 30$/i}).waitFor();
    assert.equal(await page.locator("header.site-header,nav.z-mobile-dock").count(),0);
  }
});

test("a hosted archive link opens the exact read-only Eventz card without live tools", options, async t => {
  const page = await localPhone(t);
  const url = "/events/-901000/the-locker-room";
  const event = await (await page.request.get("/api/events/-901000")).json();
  assert.equal(event.id, -901000);
  assert.equal((await page.goto(url)).status(), 200);
  const card = page.locator(".ezb-detail");
  await card.getByRole("heading", { name: event.title, exact: true }).waitFor();
  // Live recommendations below the archive have their own hearts.
  assert.equal(await card.locator(":scope > .ezb-actions, :scope > .ezb-hero .ezb-heart").count(), 0);
  assert.equal(await page.locator("header.site-header,nav.z-mobile-dock").count(), 0);
});

test("Hub Hosting uses the event builder, preserves required fields and returns to Hosting", options, async t => {
  const page = await phone(t, true);
  await page.goto("/dashboard?view=posts&section=events");
  const action = page.locator(".hub-events-empty__actions").getByRole("link",{name:/Submit an event/i});
  await action.tap();
  assert.equal(new URL(page.url()).searchParams.get("builder"), "eventz");
  const form = page.locator('.b-builder[data-builder="eventz"]');
  await form.getByRole("button",{name:/^Continue$/i}).tap();
  assert.ok(await form.locator("input:invalid,textarea:invalid").count());
  assert.equal(await form.getByTestId("submit-button").count(),0);
  await form.getByRole("button",{name:"Close builder"}).tap();
  await action.waitFor();
  assert.equal(new URL(page.url()).searchParams.get("section"),"events");
});

test("a shareable event outside the current feed opens its own Eventz card", options, async t => {
  const page = await phone(t);
  const response = await page.goto("/events/12000/shared-listing?date=2027-01-22");
  assert.equal(response.status(), 200);
  await page.locator(".ezb-detail").getByRole("heading",{name:"Shared listing",exact:true}).waitFor();
  await page.goto("/events/12000/shared-listing?date=2027-01-23");
  await page.getByText("This event is unavailable.",{exact:true}).waitFor();
});

test("existing submission bookmarks keep their form and claim target in the Eventz shell", options, async t => {
  const page = await phone(t, true);
  for (const path of ["/submit", "/submit/claim/10030", "/submit?mode=apply&venue=Test+Hall", "/submit?mode=suggest"]) {
    assert.equal((await page.goto(path)).status(),200);
    const room = page.locator('.mobile-home[data-room="eventz"] .submit-page');
    await room.waitFor();
    if (path.includes("claim")) {
      await room.locator('option[value="10030"]').waitFor({state:"attached"});
      assert.equal(await room.getByTestId("select-claim-event").inputValue(),"10030");
    } else if (path.includes("apply")) {
      assert.match(await room.locator("textarea").inputValue(),/Test Hall/);
    } else if (path.includes("suggest")) {
      await room.getByRole("button",{name:"Send tip"}).waitFor();
    }
    assert.equal(await page.locator("header.site-header,nav.z-mobile-dock").count(),0);
  }
});

// Writes an account and one event submission to a disposable local preview DB.
// Both the explicit opt-in and the server's local-preview marker are required.
test("a new member submits through the real flow, keeps the event pending with no permission changes and returns to the wall", {
  ...options,
  skip: options.skip || (process.env.ZAYLIST_DISPOSABLE_DB !== "1" && "Set ZAYLIST_DISPOSABLE_DB=1 with a disposable local preview DB"),
}, async t => {
  const page = await localPhone(t);
  const html = await page.request.get("/flyer-wall", {maxRedirects:0});
  assert.equal(html.status(), 200);
  assert.match(await html.text(), /window\.__PDX_LOCAL_PREVIEW__=1/);
  const guest = await page.request.post("/api/submit", {maxRedirects:0, data:{type:"NEW_EVENT"}});
  assert.equal(guest.status(), 401);

  const username = "wall" + randomUUID().slice(0, 8);
  const signup = await page.request.post("/api/auth/register", {
    maxRedirects:0, data:{username, email:username+"@example.invalid", password:randomUUID(),
      displayName:"Local form test", agreedToCommunityStandards:true},
  });
  assert.ok(signup.ok(), String(signup.status()));
  const user = await (await page.request.get("/api/auth/session")).json();
  assert.equal(user.username, username);
  assert.notEqual(user.promoterStatus, "approved");
  assert.ok(!user.isAdmin);
  await page.addInitScript(id => {
    for (const key of ["skip","welcome"]) localStorage.setItem("zaylist:whats-new:2.0:"+id+":"+key,"1");
  }, user.id);

  const submissions = [], errors = [];
  page.on("pageerror", err => errors.push(err.message));
  page.on("request", req => {
    if (req.method() === "POST" && new URL(req.url()).pathname === "/api/submit") submissions.push(req.postDataJSON().type);
  });
  const action = page.getByRole("link", {name:"Submit an event", exact:true}).first();
  const form = page.locator('.b-builder[data-builder="eventz"]');
  const button = name => form.getByRole("button", {name, exact:true});
  assert.equal((await page.goto("/flyer-wall")).status(), 200);
  await action.tap();
  await form.locator("input[required]").first().waitFor();
  await button(/^Continue$/i).tap();
  assert.deepEqual(submissions, []);
  assert.ok(await form.locator("input:invalid,textarea:invalid").count());

  const title = "Local event verification " + username;
  await form.getByLabel("Title").fill(title);
  await form.getByLabel("Description").fill("Only used to verify isolated local submission. Community arts meetup and games.");
  await form.getByLabel("Venue",{exact:true}).fill("Example Venue");
  await form.getByText(/Flyer and venue details/i).tap();
  await form.getByLabel("Street address").fill("1 Test Avenue, Portland OR");
  await button(/^Continue$/i).tap();
  const date = new Date(Date.now()+86_400_000*30).toISOString().slice(0,10);
  await form.locator("input[type=datetime-local]").first().fill(date+"T18:00");
  await form.locator("input[type=datetime-local]").last().fill(date+"T22:00");
  await form.getByLabel("Admission").selectOption("FREE");
  await button(/^Review event$/i).tap();
  await form.getByLabel(/I checked the date/).check();
  await form.getByTestId("submit-button").tap();
  await button(/^Back to Eventz$/i).waitFor();
  assert.deepEqual(submissions, ["NEW_EVENT"]);
  assert.equal(await form.locator('[data-eventz="EV4"] h2').textContent(), "Event submitted");
  const mine = await (await page.request.get("/api/events/mine/submitted")).json();
  assert.ok(mine.some(row => row.type === "NEW_EVENT" && row.title === title && row.status === "PENDING"));
  assert.ok(!mine.some(row => row.type === "PROMOTER_APPLICATION"));
  const visible = await (await page.request.get("/api/events?visibility=public")).json();
  assert.ok(!visible.some(row => row.title === title));
  await button(/^Back to Eventz$/i).tap();
  await page.locator(".dbfw").waitFor();
  assert.equal(new URL(page.url()).pathname, "/flyer-wall");
  assert.deepEqual(errors, []);
});
