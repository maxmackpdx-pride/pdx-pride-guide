import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
const events = [
  [71001,"Saturday no end",12,"TRIVIA_GAMES","21_PLUS"],
  [71002,"Sunday trivia",13,"TRIVIA_GAMES","21_PLUS"],
  [71003,"All ages trivia",14,"TRIVIA_GAMES","ALL_AGES"],
  [71004,"Seventh date",19,"DANCE","21_PLUS"],
  [71005,"Eighth date",20,"DANCE_PARTY","21_PLUS"],
].map(([id,title,day,category,ageRequirement]) => ({
  id, title, ageRequirement, eventTypes: JSON.stringify([category]), admission: "FREE",
  isPublic: true, isPrivate: false, status: "LIVE", venueName: "Test Hall",
  lat: 45.52, lng: -122.67, address: "123 Test Street",
  dateStart: `2026-12-${day}T20:00`, dateEnd: day === 12 ? "" : `2026-12-${day}T23:00`,
  dayOfWeek: (["SUN","MON","TUE","WED","THU","FRI","SAT"])[(day-6)%7],
}));

test("Eventz drawer, card suggestions and Maps on the built app", {
  skip: !baseURL && "Set ZAYLIST_LOCAL_PREVIEW to a local built Express app", timeout: 90_000,
}, async t => {
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname));
  const browser = await chromium.launch({executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  t.after(async () => {
    if (!t.passed && !page.isClosed()) t.diagnostic(page.url()+" "+(await page.locator("body").innerText()).slice(-780));
    await browser.close();
  });
  const page = await browser.newPage({baseURL, viewport:{width:390,height:844}, isMobile:true, hasTouch:true,
    timezoneId:"Asia/Tokyo", reducedMotion:"reduce", serviceWorkers:"block"});
  await isolateMobilePreview(page);
  page.setDefaultTimeout(45_000);
  await page.clock.setFixedTime(new Date("2026-12-13T12:00:00-08:00"));
  const errors = [], submissions = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", msg => { if (/Worker failed to load/i.test(msg.text())) errors.push(msg.text()); });
  // Fixture data only. The document, JS, CSS and native map worker come from Express.
  await page.route("https://basemaps.cartocdn.com/**/style.json*", route => route.fulfill({json:{
    version:8, sources:{}, layers:[{id:"background",type:"background",paint:{"background-color":"#102030"}}],
  }}));
  await page.route("**/api/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/submit" && route.request().method() === "POST") submissions.push(path);
    if (path === "/api/events") return route.fulfill({json: events});
    if (path === "/api/events/71002") return route.fulfill({json: events[1]});
    if (path === "/api/events/71002/detail") return route.fulfill({json: {
      event:events[1], hosts:[], talent:[], nearby:{events:[],restaurants:[]},
    }});
    return route.fulfill({status:path === "/api/auth/session" ? 401 : 404, json:{}});
  });
  assert.equal((await page.goto("/b?drawer=eventz",{waitUntil:"domcontentloaded"})).status(),200);
  const directory = page.getByRole("region",{name:"Eventz directory"});
  await directory.getByRole("button",{name:/^All events$/i}).click();
  const upcoming = directory.locator(".ezb-mini:not([data-past]) strong");
  await upcoming.first().waitFor();
  assert.deepEqual(await upcoming.allTextContents(),events.slice(1).map(e=>e.title));
  assert.equal(await directory.locator(".ezb-mini[data-past] strong").textContent(),"Saturday no end");
  const categories = directory.getByRole("combobox",{name:"Category"});
  const choices = await categories.locator("option").allTextContents();
  assert.equal(choices.length,27);
  assert.equal(choices[0],"All");
  assert.ok(!choices.includes("21+"));
  await categories.selectOption({label:"Dance Party"});
  assert.deepEqual(await upcoming.allTextContents(),["Seventh date","Eighth date"]);
  await categories.selectOption({label:"Trivia & Games"});
  await directory.getByRole("button",{name:"Filter events by 21+"}).click();
  assert.deepEqual(await upcoming.allTextContents(),["Sunday trivia"]);
  await directory.getByRole("button",{name:/Preview Sunday trivia/}).click();
  await directory.getByRole("button",{name:/Open Sunday trivia/}).click();
  const detail = page.getByRole("region",{name:"Sunday trivia"});
  await detail.waitFor();
  assert.deepEqual(await detail.locator(".ezb-poster strong").allTextContents(),["All ages trivia","Seventh date"]);
  await detail.getByRole("button",{name:"Back"}).click();
  assert.equal(await categories.inputValue(),"Trivia & Games");
  assert.deepEqual(await upcoming.allTextContents(),["Sunday trivia"]);

  assert.equal((await page.goto("/events/71002/sunday-trivia",{waitUntil:"domcontentloaded"})).status(),200);
  await detail.waitFor();
  await page.setViewportSize({width:320,height:740});
  await detail.getByRole("button",{name:"Lineup & event tools"}).click();
  const modal = page.getByTestId("event-modal");
  const tabs = modal.getByRole("navigation",{name:"Event pages"});
  await tabs.waitFor();
  assert.deepEqual(await tabs.getByRole("button").allTextContents(),["Feed","Info","Maps","People","More","Nearby"]);
  assert.equal(await tabs.locator("[aria-current=page]").textContent(),"Info");
  await tabs.getByRole("button",{name:"Maps"}).click();
  const maps = modal.getByRole("region",{name:"Maps"});
  await maps.locator(".event-location-map__pin").waitFor();
  const canvas = await maps.locator("canvas.maplibregl-canvas").boundingBox();
  assert.ok(canvas.width > 150 && canvas.height > 140);
  assert.match(await maps.getByRole("link",{name:"Google Maps"}).getAttribute("href"),/45\.52%2C-122\.67/);
  assert.equal(await maps.getByRole("link",{name:"Zaylist Mapz"}).getAttribute("href"),"/placez/map?mode=mapz&item=event-71002");
  for (const name of ["People","More","Nearby","Feed","Info"]) {
    await tabs.getByRole("button",{name}).click();
    await modal.getByRole("region",{name,exact:true}).waitFor();
  }
  assert.equal(await modal.locator(".event-location-map canvas").count(),0);

  // A member session fixture lets us check the existing builder without creating a user or posting.
  await page.route("**/api/auth/session",route => route.fulfill({json:{
    id:900001,username:"testmember",displayName:"Test Member",avatarChoice:1,promoterStatus:"none",communityStandardsAgreedAt:"2026-12-01T00:00:00Z",communityStandardsVersion:"2026-07-15",
  }}));
  await page.addInitScript(()=>{
    for (const key of ["skip","welcome"])localStorage.setItem("zaylist:whats-new:2.0:900001:"+key,"1");
  });
  await page.goto("/b?drawer=eventz&builder=eventz",{waitUntil:"domcontentloaded"});
  const form = page.locator('.b-builder[data-builder="eventz"]');
  await form.getByLabel("Title").fill("Club social");
  await form.getByLabel("Description").fill("A club social at the hall");
  await form.getByLabel("Venue",{exact:true}).fill("Alder Hall");
  await form.getByRole("button",{name:/^Continue$/i}).click();
  await form.getByText(/Categories and entry details/i).click();
  const picker = form.getByRole("group",{name:/^Categories$/i});
  await picker.waitFor();
  assert.deepEqual(await picker.getByRole("button").allTextContents(),choices.slice(1));
  const selected = picker.getByRole("button",{name:/Volunteering & Mutual Aid/i});
  await selected.click();
  assert.equal(await selected.getAttribute("aria-pressed"),"true");
  await form.getByRole("button",{name:/^Review event$/i}).click();
  assert.ok(await form.locator("input:invalid,textarea:invalid").count());
  assert.deepEqual(submissions,[]);
  assert.deepEqual(errors,[]);
});
