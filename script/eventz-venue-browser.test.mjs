import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import test from "node:test";
import { chromium } from "playwright";
import Database from "better-sqlite3";

// Real documents, auth, event feed, attendance and submission. Run against
// a freshly started disposable preview with no cached listings.
const {ZAYLIST_LOCAL_PREVIEW:origin,ZAYLIST_QA_DB:dbPath} = process.env;
const options = {
  skip: (!origin || !dbPath || process.env.ZAYLIST_DISPOSABLE_DB !== "1") &&
    "Needs a disposable local ZAYLIST_QA_DB and ZAYLIST_LOCAL_PREVIEW",
  timeout: 100_000,
};
test("ZayDark Venue uses Eventz approval, opt-in placement, audience filters and direct RSVP", options, async t => {
  assert.ok(["localhost","127.0.0.1"].includes(new URL(origin).hostname));
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined});
  t.after(async () => {
    if (!t.passed && !page.isClosed()) t.diagnostic(page.url()+" "+(await page.locator("body").innerText()).slice(-780));
    await browser.close();
  });
  const page = await browser.newPage({baseURL:origin, viewport:{width:390,height:844}, isMobile:true, hasTouch:true,
    serviceWorkers:"block", reducedMotion:"reduce"});
  await isolateMobilePreview(page);
  page.setDefaultTimeout(45_000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  assert.match(await (await page.request.get("/",{maxRedirects:0})).text(),/window\.__PDX_LOCAL_PREVIEW__=1/);
  assert.equal(realpathSync(dbPath),realpathSync(process.env.DATABASE_PATH));
  assert.notEqual(realpathSync(dbPath),realpathSync("data.db"));
  const db=new Database(dbPath,{fileMustExist:true});
  t.after(()=>db.close());
  const sunday=new Date();
  sunday.setUTCDate(sunday.getUTCDate()+14-sunday.getUTCDay());
  const day=sunday.toISOString().slice(0,10);
  const username="venue"+randomUUID().slice(0,8);
  const add=db.prepare("INSERT INTO events(title,description,venue_name,date_start,date_end,age_requirement,entry_guide,status,is_public,is_private) VALUES(?,'Local event','Local Hall',?,?,'21_PLUS',?,'LIVE',1,0)");
  const title="Door test "+username;
  const id=add.run(title,day+"T21:00",day+"T23:00",
    JSON.stringify({showOnZayDark:true,tags:["Trans-centered"],notes:"Bring ID"})).lastInsertRowid;
  add.run("Opted out "+username,day+"T21:00",day+"T23:00",JSON.stringify({showOnZayDark:false,tags:["Women"],notes:""}));
  const signup=await page.request.post("/api/auth/register",{maxRedirects:0,data:{
    username,displayName:"Local host",email:username+"@preview.invalid",password:randomUUID(),agreedToCommunityStandards:true,
  }});
  assert.equal(signup.status(),200);
  const account=await signup.json();
  await page.addInitScript(id=>{
    for (const key of ["welcome","skip"]) localStorage.setItem("zaylist:whats-new:2.0:"+id+":"+key,"1");
  },account.id);
  const response=await page.goto("/b?drawer=zaydark",{waitUntil:"domcontentloaded"});
  assert.equal(response.status(),200);
  const room=page.locator('#home-drawer:not([inert]) .b-night[data-night="zaydark"]');
  await room.getByLabel(/Date of birth/i).fill("1992-04-03");
  await room.getByRole("button",{name:/18 or older/i}).tap();
  await room.getByLabel(/^Alias$/i).fill("Echo"+username.slice(-8));
  await room.getByRole("button",{name:/Save alias and continue/i}).tap();
  await room.getByRole("button",{name:/^Nights$/i}).tap();
  const venues=room.getByRole("region",{name:"ZayDark venue events"});
  await venues.getByText(title).waitFor();
  assert.equal(await venues.getByText("Opted out "+username).count(),0);
  assert.equal(new URL(page.url()).searchParams.get("tab"),"nights");
  assert.equal((await page.reload({waitUntil:"domcontentloaded"})).status(),200);
  await venues.getByText(title).waitFor();
  await venues.getByRole("link",{name:new RegExp(title)}).tap();
  await page.getByRole("heading",{name:title,exact:true}).waitFor();
  await page.getByRole("region",{name:"Things people should know"}).getByText("Bring ID").waitFor();
  await page.locator(".ezb-detail").getByRole("button",{name:"Back",exact:true}).tap();
  await venues.getByText(title).waitFor();
  await room.getByRole("button",{name:/Host a private night/}).tap();
  const venue=room.getByRole("link",{name:/Venue · Public Eventz/i});
  await venue.tap();
  const form=page.locator('.b-builder[data-builder="eventz"]');
  const button=name=>form.getByRole("button",{name,exact:true});
  const submitted="New venue "+username;
  const details=async()=>{
    await form.getByLabel("Title").fill(submitted);
    await form.getByLabel("Description").fill("Local venue submission for a social dance night in Portland.");
    await form.getByLabel("Venue",{exact:true}).fill("Example Venue");
    await form.getByText(/Flyer and venue details/i).tap();
    await form.getByLabel("Street address").fill("1 Test Avenue, Portland OR");
    await button(/^Continue$/i).tap();
  };
  await details();
  const dark=form.getByRole("checkbox",{name:/Also show on ZayDark/});
  assert.equal(await dark.isChecked(),true);
  await dark.uncheck();
  if (!await dark.isVisible()) await form.getByText(/Categories and entry details/i).tap();
  await dark.check();
  await form.locator("input[type=datetime-local]").first().fill(day+"T18:00");
  await form.locator("input[type=datetime-local]").last().fill(day+"T22:00");
  await form.getByLabel("Admission").selectOption("FREE");
  await form.getByText("Optional entry details", {exact:true}).tap();
  await button(/^Trans-centered$/i).tap();
  await form.getByLabel("Things people should know").fill("Check your coat at the door");
  await button(/^Review event$/i).tap();
  await form.getByText(/confirm 18\+ or 21\+\.$/i).waitFor();
  assert.equal(await form.getByRole("combobox",{name:/^Age$/i}).getAttribute("data-ui-cue"),"field");
  await form.getByRole("combobox",{name:/^Age$/i}).selectOption("21_PLUS");
  await button(/^Review event$/i).tap();
  await form.getByLabel(/I checked the date/).check();
  await form.getByTestId("submit-button").tap();
  await button(/^Back to Eventz$/i).waitFor();
  const mine=await (await page.request.get("/api/events/mine/submitted")).json();
  const row=mine.find(r=>r.title===submitted);
  assert.equal(row.status,"PENDING");
  assert.deepEqual(row.entryGuide,{showOnZayDark:true,tags:["Trans-centered"],notes:"Check your coat at the door"});
  assert.equal(db.prepare("SELECT count(*) FROM events WHERE title=?").pluck().get(submitted),0);
  await button(/^Back to Eventz$/i).tap();
  await venue.waitFor();
  await page.setViewportSize({width:320,height:750});
  await page.clock.setFixedTime(new Date(day+"T19:00:00-08:00"));
  assert.equal((await page.goto("/b?drawer=eventz",{waitUntil:"domcontentloaded"})).status(),200);
  const directory=page.getByRole("region",{name:"Eventz directory"});
  await directory.getByRole("button",{name:/^All events$/i}).tap();
  await directory.getByRole("button",{name:/This weekend.*Sunday night/}).tap();
  await directory.getByRole("button",{name:"Trans-centered",exact:true}).tap();
  await directory.locator(".ez-nudge").waitFor();
  assert.equal(await directory.getByText("Opted out "+username).count(),0);
  const going=directory.getByRole("button",{name:"RSVP publicly to "+title,exact:true});
  const attendance=page.waitForResponse(res=>res.url().endsWith("/api/events/"+id+"/attendance") && res.request().method()==="POST");
  await going.tap();
  const result=await attendance;
  assert.ok(result.ok(),String(result.status()));
  assert.equal(result.request().postDataJSON().visibility,"public");
  await page.getByRole("dialog",{name:/Remind you about Afterz/}).getByRole("button",{name:"No thanks"}).tap();
  await directory.getByRole("button",{name:"Manage RSVP for "+title,exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await directory.getByRole("link",{name:/Post event/i}).tap();
  await details();
  await form.getByText(/Categories and entry details/i).tap();
  assert.equal(await dark.isChecked(),false);
  assert.equal(await page.locator("header.site-header, nav.z-mobile-dock, .production-chrome").count(),0);
  assert.deepEqual(errors,[]);
});
