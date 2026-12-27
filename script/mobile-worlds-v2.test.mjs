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

const rooms = ["hub","placez","afterz","outzide","zaydark","ridez","houz","needz","gigz","glitz","scenez","eventz"];
const shell = "header.site-header, nav.z-mobile-dock, .production-chrome";
async function roomReady(page,room) {
  await page.waitForURL(url => url.searchParams.get("drawer") === room);
  await page.waitForFunction(() => {
    const body = document.querySelector("#home-drawer")?.innerText?.trim();
    return body && body.length > 15 && !/^(Loading|Opening) /i.test(body);
  });
  assert.equal(await page.locator(shell).count(),0,room);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),room+" horizontal overflow");
  if (room === "glitz") await page.locator('section.mobile-home__sheet[aria-label="Glitz"]').waitFor();
}
for (const width of [390,320]) for (const member of [false,true]) {
  test("Home picker, all 12 wheel destinations, cold entrances and refresh at " + width + (member?" signed in":" guest"),{ ...options, timeout: 300000 },async t=>{
    const page = await phone(t,width);
    if(member) await localUser(page);
    const errors=[];
    page.on("pageerror",err=>errors.push(err.message.slice(0,100)));
    for (const path of ["/", "/b"]) {
      await open(page,path);
      const sheet = page.locator(".mobile-home__sheet");
      const grip = sheet.locator(".mobile-home__grip");
      assert.equal(await sheet.getAttribute("data-stop"), "half");
      for (const kind of ["foreground", "history"]) {
        await grip.tap();
        await page.locator(".mobile-home__sheet[data-stop=peek]").waitFor();
        await page.evaluate(kind => {
          if (kind === "history") window.dispatchEvent(new PageTransitionEvent("pageshow", {persisted:true}));
          else document.dispatchEvent(new Event("visibilitychange"));
        },kind);
        await page.locator(".mobile-home__sheet[data-stop=half]").waitFor();
        assert.equal(await sheet.count(),1);
      }
    }
    await open(page,"/");
    for (const [i,room] of rooms.entries()){
      try {
        await page.locator(".mobile-world-dock [aria-haspopup=dialog]").tap();
        const choices=page.locator("dialog.world-picker button:not([aria-label])");
        assert.equal(await choices.count(),rooms.length);
        if (room === "glitz") {
          assert.equal(await choices.nth(i).textContent(), "Glitz");
          assert.equal(await choices.nth(i).innerText(), "GLITZ");
        }
        await choices.nth(i).tap();
        await roomReady(page,room);
        if (room === "afterz" || room === "ridez") {
          await page.locator(".mobile-home__grip").tap();
          await page.locator(".mobile-home__sheet[data-stop=peek]").waitFor();
          await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
          await page.locator(".mobile-home__sheet[data-stop=half]").waitFor();
        }
        const reload=await page.reload({waitUntil:"domcontentloaded"});
        assert.equal(reload.status(),200);
        await roomReady(page,room);
      } catch(err) {
        t.diagnostic(room+" "+page.url()+" "+(await page.locator("body").innerText()).slice(0,150));
        throw err;
      }
    }
    if(member){
      await open(page,"/b?drawer=hub");
      const tabs=page.getByRole("navigation",{name:"Your Hub"});
      await tabs.getByRole("button",{name:/^mizzed$/i}).tap();
      await page.getByRole("link",{name:/post a mizzed/i}).first().waitFor();
      assert.equal(await page.locator(".mobile-home").getAttribute("data-room"),"hub");
      await open(page,"/b?drawer=mizzed");
      await page.getByRole("link",{name:/post a mizzed/i}).first().waitFor();
      assert.equal(await tabs.getByRole("button",{name:/^mizzed$/i}).getAttribute("aria-pressed"),"true");
    }
    assert.deepEqual(errors,[]);
  });
}
test("ZayDark ends a pending Live session on collapse and retains a City Chat draft",options,async t=>{
  const page = await phone(t);
  await localUser(page);
  const member = await (await page.request.get("/api/auth/session")).json();
  await page.addInitScript(id => {
    localStorage.setItem("pgpdx:glow-nudge:v1:"+id,"1");
    window.EventSource = class extends EventTarget {
      constructor() { super(); setTimeout(() => this.onmessage?.({data:"[]"}), 20); }
      close() {}
    };
  }, member.id);
  // Synthetic responses only. No consent, public posts or presence writes.
  const base = "/api/maps/v1/zaydark";
  const stub = (path,json) => page.route("**"+path, route => route.fulfill({json}));
  await stub("/api/auth/session",{...member,displayName:"Test member"});
  await stub(base+"/consent",{signedIn:true,adultOptIn:true});
  await stub(base+"/alias",{alias:"Test alias"});
  await stub(base+"/city-chat/moderation",{limit:3,seats:[],muted:false,moderator:false,restrictions:[]});
  const actions = [];
  const pending = Promise.withResolvers();
  await page.route("**"+base+"/live", async route => {
    const {action,token} = route.request().postDataJSON();
    actions.push({action,token});
    if (action === "start") await pending.promise;
    await route.fulfill({json:{remaining:60000,swipes:{limit:3,left:3},next:null,matches:[]}});
  });
  await open(page,"/?drawer=zaydark");
  const grip = page.locator(".mobile-home__grip");
  const go = page.getByRole("button",{name:"Go Live",exact:true});
  const live = action => request => request.url().endsWith(base+"/live") && request.postDataJSON().action===action;
  await Promise.all([page.waitForRequest(live("start")),go.tap()]);
  await Promise.all([page.waitForRequest(live("stop")),grip.tap()]);
  pending.resolve();
  await page.locator(".mobile-home__sheet[data-stop=peek]").waitFor();
  await grip.tap();
  await go.waitFor();
  assert.deepEqual(actions.map(x=>x.action),["start","stop"]);
  assert.equal(actions[0].token,actions[1].token);
  assert.equal(await page.locator("dialog[open]").count(),0);
  const city = page.getByRole("navigation",{name:"ZayDark",exact:true}).getByRole("button",{name:"City Chat"});
  await city.tap();
  await page.getByRole("button",{name:"New post",exact:true}).tap();
  const draft = page.locator(".zd-live-room textarea");
  await draft.fill("Unsent draft");
  await grip.tap();
  await page.locator(".mobile-home__sheet[data-stop=peek]").waitFor();
  await grip.tap();
  assert.equal(await city.getAttribute("aria-pressed"),"true");
  assert.equal(await draft.inputValue(),"Unsent draft");

  // Opening the handle must not click a form button now under the finger.
  const writes = [];
  await page.route("**/api/member-groups/zaydark", route => {
    if (route.request().method() !== "GET") writes.push(route.request().method());
    return route.fulfill({json:{groups:[],alias:"Test alias",monthlyAvailable:true,yearlyRemaining:1}});
  });
  await page.getByRole("navigation",{name:"ZayDark",exact:true}).getByRole("button",{name:"Groups"}).tap();
  await page.getByRole("button",{name:"Create chat",exact:true}).tap();
  const title = page.locator(".member-groups input[type=text]");
  const earlier = page.locator(".member-groups input[type=radio]").last();
  await title.fill("Unsent group");
  await earlier.check();
  await grip.tap();
  await page.locator(".mobile-home__sheet[data-stop=peek]").waitFor();
  await grip.tap();
  await page.locator(".mobile-home__sheet[data-stop=half]").waitFor();
  assert.equal(await title.inputValue(),"Unsent group");
  assert.ok(await earlier.isChecked());
  assert.deepEqual(writes,[]);
});

test("Placez and search lead to Glitz, browser Back restores Placez and the ticket has a real HTTP document",options,async t=>{
  const page=await phone(t);
  await localUser(page);
  await open(page,"/?drawer=placez");
  const door=page.locator(".pzr-links").getByRole("link",{name:"Glitz"});
  await door.tap();
  await roomReady(page,"glitz");
  await page.goBack();
  await roomReady(page,"placez");
  await door.waitFor();
  await page.getByRole("button",{name:"Search Zaylist"}).tap();
  await page.locator(".site-search input").fill("Glitz");
  await page.locator(".site-search__item").filter({hasText:"Glitz"}).first().tap();
  await roomReady(page,"glitz");
  const wall=await page.goto("/flyer-wall",{waitUntil:"domcontentloaded"});
  assert.equal(wall.status(),200);
  await page.getByRole("region",{name:"Flyer Wall",exact:true}).waitFor();
  assert.equal(await page.locator(shell).count(),0);
});
test("Ridez requires a separate opt-in for mutual friends and saves the preference",options,async t=>{
  const page=await phone(t,320);
  await localUser(page);
  await open(page,"/?drawer=ridez");
  const launch=page.getByRole("button",{name:/I need a ride now/i});
  await launch.tap();
  const driver=page.getByRole("checkbox",{name:/Match me with women/i});
  const friends=page.getByRole("checkbox",{name:/share more than 4 friends/i});
  await driver.tap();
  await friends.waitFor();
  assert.equal(await friends.isChecked(),false);
  await Promise.all([page.waitForResponse(r=>r.url().endsWith("/api/ridez/preference")&&r.request().method()==="PUT"&&r.status()===200),friends.tap()]);
  await page.reload({waitUntil:"domcontentloaded"});
  await launch.tap();
  await friends.waitFor();
  assert.ok(await friends.isChecked());
  assert.equal((await (await page.request.get("/api/ridez/preference")).json()).preference,"shared");
});

test("Ridez driver responses survive refresh without implicit GPS and respect opt-out",options,async t=>{
  const rider=await phone(t,390), driver=await phone(t,320);
  const riderName=await localUser(rider), driverName=await localUser(driver);
  const errors=[], unexpected=[];
  for(const page of [rider,driver]){
    page.on("pageerror",e=>errors.push(e.message));
    page.on("request",request=>{
      const path=new URL(request.url()).pathname;
      if(path.endsWith("/coming/location")||path.startsWith("/api/live-position/")&&request.method()!=="GET")
        unexpected.push(path);
    });
    await page.context().grantPermissions(["geolocation"],{origin:new URL(preview).origin});
    await page.context().setGeolocation({latitude:45.50123,longitude:-122.66543});
    await open(page,"/?drawer=ridez");
  }
  const choose=async(page,locator,path)=>{
    const [response]=await Promise.all([page.waitForResponse(r=>r.url().endsWith(path)&&r.request().method()==="PUT"),locator.tap()]);
    assert.equal(response.status(),200);
  };
  const nearby=page=>page.getByRole("button",{name:"Nearby",exact:true}).tap();
  await rider.getByRole("button",{name:/I need a ride now/i}).tap();
  await choose(rider,rider.getByRole("checkbox",{name:/Match me with women/i}),"/api/ridez/preference");
  await nearby(rider);
  await rider.getByRole("combobox",{name:"From",exact:true}).selectOption("downtown");
  await rider.getByRole("combobox",{name:"To",exact:true}).selectOption("hawthorne");
  await rider.getByRole("button",{name:"Post nearby request"}).tap();
  await rider.getByRole("heading",{name:"Your pickup"}).waitFor();

  const offer=async()=>{
    await driver.getByRole("button",{name:"Offer seats",exact:true}).tap();
    await driver.getByRole("button",{name:/offering a ride now/i}).tap();
    await nearby(driver);
    await driver.getByRole("combobox",{name:"Search neighborhood",exact:true}).selectOption("downtown");
  };
  await offer();
  const audience=driver.getByRole("checkbox",{name:/I’m a woman, trans or nonbinary/i});
  const toggle=()=>choose(driver,audience,"/api/users/me/ride-audience");
  const empty=driver.getByText("No nearby requests right now.");
  const respond=driver.getByRole("button",{name:"Tell @"+riderName+" I’m coming"});
  await empty.waitFor();
  await toggle();
  await respond.waitFor();
  await toggle();
  await empty.waitFor();
  assert.equal(await respond.count(),0);
  await toggle();
  await respond.tap();

  const responses=driver.getByRole("region",{name:"My pickup replies"});
  const withdraw=responses.getByRole("button",{name:"Withdraw",exact:true});
  await withdraw.waitFor();
  await driver.context().clearPermissions();
  await driver.reload({waitUntil:"domcontentloaded"});
  await withdraw.waitFor();
  await responses.getByRole("button",{name:/Live location/}).waitFor();
  await rider.reload({waitUntil:"domcontentloaded"});
  await rider.getByText("@"+driverName+" · On the way").waitFor();
  assert.equal(await rider.locator(legacy).count(),0);
  // An idle member should still be able to withdraw immediately after the
  // normal eight-second first-run appearance reminder would have opened.
  await driver.waitForTimeout(8500);
  assert.equal(await driver.locator(".glow-nudge__backdrop").count(),0);
  await withdraw.tap();
  await responses.waitFor({state:"hidden"});
  assert.deepEqual((await (await rider.request.get("/api/ridez/needs/mine/coming")).json()).needs[0].drivers,[]);
  await driver.context().grantPermissions(["geolocation"],{origin:new URL(preview).origin});
  await offer();
  await respond.tap();
  await responses.getByRole("button",{name:"I’m here"}).tap();
  await responses.getByText("Arrival sent").waitFor();
  await driver.reload({waitUntil:"domcontentloaded"});
  await responses.getByText("Arrival sent").waitFor();
  assert.equal(await responses.getByRole("button",{name:/Live location/}).count(),0);
  assert.equal(await driver.locator(legacy).count(),0);
  assert.ok(await driver.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(unexpected,[]);
  assert.deepEqual(errors,[]);
});
