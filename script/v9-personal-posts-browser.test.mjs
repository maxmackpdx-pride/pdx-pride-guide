import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
const capture = process.env.V9_SCREENSHOTS;
for (const width of [320,402]) test("Personal status and agreement links stay separate in Manage at "+width, {
  timeout: 180000, skip: (!baseURL || process.env.LOCAL_PREVIEW !== "1") && "Requires local disposable preview",
}, async t => {
  assert.match(baseURL, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const browser = await chromium.launch({
    executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--disable-webgl","--disable-background-networking","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"],
  });
  t.after(()=>browser.close());
  const context = await browser.newContext({baseURL,viewport:{width,height:874},isMobile:true,
    hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/Los_Angeles"});
  assert.match(await (await context.request.get("/",{maxRedirects:0})).text(),/window\.__PDX_LOCAL_PREVIEW__=1/);
  const username = "mypost" + randomUUID().slice(0,8);
  const response = await context.request.post("/api/auth/register",{data:{
    username,displayName:"Jordan",email:username+"@test.invalid",password:randomUUID(),agreedToCommunityStandards:true,
  }});
  assert.equal(response.status(),200);
  await context.addInitScript(id=>{
    for(const key of ["welcome","skip"])localStorage.setItem("zaylist:whats-new:2.0:"+id+":"+key,"1");
    sessionStorage.setItem("eventz:builder:v1:"+id,JSON.stringify({event:{title:"Show announcement"}}));
  }, (await response.json()).id);
  const page = await context.newPage();
  await isolateMobilePreview(page);
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  const responses = {
    "/api/gigs/mine": [{id:7,title:"Late show",status:"REJECTED"}],
    "/api/sellz/mine": [{id:8,title:"Floor lamp",status:"ACTIVE"},{id:9,title:"Records",status:"SOLD"}],
    "/api/maps/v1/zaydark/city-chat?scheduledTimes=1": [{publishAt:Date.now()+3600000}],
    "/api/gigs/agreements": {items:[{
      id:35, gigId:40, title:"Opening DJ", threadId:"private", role:"hiring", status:"BOOKED",
      active:{callTime:"17:00",fee:"$350 flat",details:"Saturday at the main room"},
      other:"musician", billing:"NONE", response:{message:"Available"},
      event:{id:11,title:"Phase",dayOfWeek:"SATURDAY",occurrenceDate:"2027-01-02"},
    }]},
  };
  for (const [path,json] of Object.entries(responses)) {
    await page.route(url=>url.href===baseURL+path,route=>route.fulfill({json}));
  }
  const shot = async name => {
    if (capture) await page.screenshot({path:join(capture,"manage-"+name+"-"+width+".png")});
  };
  await page.goto("/b?drawer=hub&tab=manage",{waitUntil:"domcontentloaded"});
  const manage = page.locator(".v9-manage");
  await manage.getByRole("button",{name:/my posts/i}).waitFor();
  await shot("B11");
  await manage.getByRole("button",{name:/my posts/i}).click();
  const posts = page.locator(".v9-my-posts");
  await posts.locator("summary").filter({hasText:/Drafts\s*1/i}).waitFor();
  await shot("B12");
  for(const [title,label] of [["Needs attention","Late show"],["Drafts","Show announcement"],
    ["Scheduled","City Chat"],["Live","Floor lamp"],["Archived","Records"]]) {
    const group = posts.locator("details").filter({has:page.locator("summary").filter({hasText:title})});
    await group.locator("summary").click();
    await group.getByText(label,{exact:true}).waitFor();
    assert.ok(await group.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await group.locator("summary").click();
  }
  await posts.getByRole("button",{name:/by category/i}).click();
  await posts.locator("summary").filter({hasText:/gig posts/i}).waitFor();
  await posts.getByRole("button",{name:/back to manage/i}).click();
  await manage.getByRole("link",{name:/my listings/i}).click();
  const listing = page.locator(".v9-listing-deals");
  await listing.getByText(/Both people must agree/i).waitFor();
  assert.match(await listing.getByRole("link",{name:/Phase/i}).getAttribute("href"), /\/events\/11\/phase.*date=2027-01-02/);
  await shot("B13");
  await listing.getByRole("link",{name:/view agreement/i}).click();
  await page.locator(".gz-desk .v9-record[open]").getByText("Agreed terms",{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>history.state.workFocus),"gig-35");
  assert.deepEqual(errors,[]);
});
