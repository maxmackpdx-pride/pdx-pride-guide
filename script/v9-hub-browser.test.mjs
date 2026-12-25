import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
const capture = process.env.V9_SCREENSHOTS;
const address = "311 SE Fourth St, Portland, OR";
const directory = [
  { id: "place:1", type: "place", name: "Alder Hall", address, url: "/directory/1/alder-hall" },
  { id: "place:2", type: "place", name: "East Studio", address, url: "/directory/2/east-studio" },
  { id: "event:3", type: "event", name: "Phase", venueName: "Alder Hall", url: "/events/3/phase" },
  { id: "gig:4", type: "gig", name: "Opening DJ", location: "East Studio", url: "/gigz?post=4" },
];

for (const width of [320,402]) test("Hub member shortcuts, privacy, schedule and room directory at "+width, {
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
  const username = "hub" + randomUUID().slice(0,8);
  const response = await context.request.post("/api/auth/register",{data:{
    username,displayName:"Jordan",email:username+"@test.invalid",password:randomUUID(),agreedToCommunityStandards:true,
  }});
  assert.equal(response.status(),200);
  await context.addInitScript(id=>{
    for(const key of ["welcome","skip"])localStorage.setItem("zaylist:whats-new:2.0:"+id+":"+key,"1");
    window.locationRequests=0;
    Object.defineProperty(navigator,"geolocation",{value:{getCurrentPosition(){window.locationRequests++},watchPosition(){window.locationRequests++}}});
  }, (await response.json()).id);
  const page = await context.newPage();
  await isolateMobilePreview(page);
  await page.route("**/api/directory", route=>route.fulfill({
    json: ["Willow Cafe","Harbor Cafe","Closed Cafe","Unknown hours","Iris Cafe"].map((name,index)=>({
      id: 94000+index, name, type:"cafe", hours:index === 3 ? null : "24 hours daily",
      neighborhood:["Old Town","Old Town","Elsewhere","Elsewhere","SE"][index],
      status: index === 2 ? "CLOSED":"OPEN", description:"Coffee in Portland", active:true,
    })),
  }));
  await page.route("**/api/v1/search?*",route=>route.fulfill({json:{data:directory}}));
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  const button = name=>page.getByRole("button",{name,exact:true});
  const item = name=>page.getByRole("menuitem",{name,exact:true});
  const openProfile = async()=>{
    await page.getByRole("button",{name:/open profile menu/i}).click();
    await item("Hearted").waitFor();
  };
  const proof = async(id,scope)=>{
    await scope.waitFor();
    if (["U1","U78","W057"].includes(id)) await scope.evaluate(el => el.scrollIntoView({block:"center"}));
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await scope.evaluate(el=>el.scrollWidth<=el.clientWidth+1),id+" should fit horizontally");
    if(capture) await page.screenshot({path: join(capture,"hub-"+id+"-"+width+".png")});
  };
  const picker=page.getByRole("dialog",{name:"All worlds"});
  const closePicker = async()=>{
    await picker.waitFor();
    assert.equal(await picker.locator("button img").count(),12);
    assert.equal(await picker.getByRole("button",{name:/mizzed/i}).count(),0);
    await button("Close world picker").click();
  };
  await page.goto("/b?drawer=hub",{waitUntil:"domcontentloaded"});
  await page.locator(".hb-tabs").waitFor();
  await button(/^pick for me$/i).click();
  const pick = page.locator(".hb-pick strong");
  const area = page.locator(".hb-pick").getByRole("combobox", { name: /choose area/i });
  await area.waitFor();
  assert.deepEqual(await area.locator("option").allTextContents(),["All areas","Old Town","SE Portland"]);
  await area.selectOption({label:"Old Town"});
  const name = await pick.innerText();
  assert.match(name,/^(willow|harbor) cafe$/i);
  await proof("U1",page.locator(".hb-pick"));
  await button(/^pick again$/i).click();
  assert.notEqual(await pick.innerText(), name);
  assert.match(await pick.innerText(),/^(willow|harbor) cafe$/i);
  await proof("U78",page.locator(".hb-pick"));
  assert.equal(await area.inputValue(),"Old Town");
  await area.selectOption({label:"SE Portland"});
  assert.match(await pick.innerText(),/^iris cafe$/i);
  assert.ok((await page.locator(".hb-pick a").first().getAttribute("href")).includes("94004"));
  assert.equal(await button(/^pick again$/i).count(),0);
  assert.ok(!page.url().includes("Portland"));
  assert.equal(await page.evaluate(()=>window.locationRequests),0);
  await proof("W057",page.locator(".hb-pick"));
  await area.selectOption({label:"All areas"});
  await button(/^pick again$/i).waitFor();
  assert.equal(await page.locator(".mobile-home__sheet").getAttribute("data-stop"),"half");
  await openProfile();
  await proof("U82",page.locator('[data-screen="U82"]'));
  await item("All worlds").click();
  await picker.locator("img").evaluateAll(imgs=>Promise.all(imgs.map(img=>{
    img.loading="eager";
    return img.decode();
  })));
  await proof("U2",picker);
  await closePicker();
  await openProfile();
  await item("Hearted").click();
  await proof("U77",page.locator(".hb-deck"));
  assert.equal(await page.locator(".deck-placez").getAttribute("href"),"/b?drawer=placez");
  await openProfile();
  await item("My plans").click();
  await page.locator('.hb-calendar[aria-pressed=true]').waitFor();
  assert.equal(new URL(page.url()).searchParams.get("tab"),"schedule");
  const schedule=page.getByRole("region",{name:"My schedule"});
  await proof("U37",schedule);
  const days = schedule.locator(".schedule-strip button");
  assert.equal(await days.count(),7);
  await days.nth(3).click();
  await proof("XSUN",schedule);
  await openProfile();
  await item("Map settings").click();
  await proof("U84",page.locator('[data-access="U84"]'));
  assert.equal(await page.evaluate(()=>window.locationRequests),0);
  await page.locator('[data-access="U84"]').getByRole("button",{name:"All worlds"}).click();
  await closePicker();
  await button("Search Zaylist").click();
  const search=page.getByTestId("site-search-input");
  await search.fill("Alder Hall");
  const building=page.getByRole("option",{name:/2 places at this address/i});
  await building.waitFor();
  await proof("U83",page.locator('[data-screen="U83"]'));
  await search.press("Enter");
  await proof("HP3",page.locator('[data-screen="HP3"]'));
  assert.equal(await page.getByRole("listbox",{name:"Search results"}).getByRole("option").count(),4);
  await button("Show all results").click();
  await building.click();
  await page.getByRole("option",{name:/Opening DJ/i}).click();
  await page.waitForURL(url=>url.searchParams.get("drawer")==="gigz" && url.searchParams.get("post")==="gigz:4");
  assert.deepEqual(errors,[]);
  await context.close();
});
