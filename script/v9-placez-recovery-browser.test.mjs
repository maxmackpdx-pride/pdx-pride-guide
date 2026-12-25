// Catalog pp. 150–153. All content is synthetic, all requests local.
// Gate the three sources separately so slow results cannot pass as empty.
import test from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {chromium} from "playwright";
import {isolateMobilePreview} from "./isolate-mobile-preview.mjs";

const baseURL=process.env.ZAYLIST_LOCAL_PREVIEW;
const output=process.env.V9_SCREENSHOTS;
const member={id:912,username:"member",displayName:"Jordan",email:"member@demo.invalid",
  accountStatus:"active",avatarChoice:1,communityStandardsAgreedAt:"2026-12-01T00:00:00Z",
  communityStandardsVersion:"2026-07-15",isAdmin:false,isPrimaryOwner:false};
const hall={id:7001,name:"Alder Hall",description:"Live music and gallery",lat:45.52,lng:-122.67,
  type:"venue",active:true,status:"OPEN",imageUrl:"/placez-photos/echo-theater.webp",address:"7001 NE Broadway, Portland, OR",
  neighborhood:"Portland",isFollowing:true,hours:null,gigs:[]};
const gallery={id:2,name:"East Studio",type:"Gallery",entrance:"East entrance, blue gallery door",eventIds:[]};

for(const width of [320,402]) test("Placez directory, filter, room and show recovery at "+width,{
  timeout:180000,skip:(!baseURL || process.env.LOCAL_PREVIEW!=="1") && "Only for a local preview",
},async t=>{
  assert.match(baseURL,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args:["--disable-webgl","--disable-background-networking"]});
  const page=await browser.newPage({baseURL,viewport:{width,height:874},isMobile:true,hasTouch:true,
    serviceWorkers:"block",timezoneId:"America/Los_Angeles",reducedMotion:"reduce"});
  const errors=[],writes=[];
  const feed=Promise.withResolvers(), rooms=Promise.withResolvers(), shows=Promise.withResolvers();
  let directory="offline", roomsOnline=false, retryShows=false;
  let roomReads=0,detailReads=0;
  t.after(async()=>{
    feed.resolve();rooms.resolve();shows.resolve();
    if(!t.passed){
      t.diagnostic(page.url()+"\n"+(await page.locator("body").innerText()).slice(-1150));
      if(output) await page.screenshot({path:join(output,"placez-recovery-failed-"+width+".png")});
    }
    await browser.close();
    assert.deepEqual(errors,[]);
    assert.deepEqual(writes,[],"read retries never change the place or saved status");
  });
  await isolateMobilePreview(page);
  page.setDefaultTimeout(25000);
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{
    for (const key of ["welcome","skip"]) localStorage.setItem("zaylist:whats-new:2.0:912:"+key,"1");
  });
  await page.route("**/api/**",async route=>{
    const request=route.request(),path=new URL(request.url()).pathname;
    if (request.method()!=="GET") {
      if (path.startsWith("/api/directory")) writes.push(path);
      return route.fulfill({json:{ok:true}});
    }
    if(path==="/api/directory") {
      await feed.promise;
      if(directory==="offline") return route.fulfill({status:503,json:{error:"Temporarily unavailable"}});
      return route.fulfill({json:directory==="empty" ? [] : [hall]});
    }
    if(path==="/api/directory/"+hall.id+"/rooms") {
      roomReads++;
      await rooms.promise;
      if(!roomsOnline) return route.fulfill({status:503,json:{error:"Directory unavailable"}});
      return route.fulfill({json:{rooms:[gallery]}});
    }
    if(path==="/api/directory/"+hall.id) {
      detailReads++;
      if(!retryShows) return route.fulfill({json:hall});
      await shows.promise;
      return route.fulfill({json:{...hall,upcomingEvents:[]}});
    }
    const fixtures={
      "/api/auth/session":member,"/api/home/stats":{},"/api/hub/feed":{items:[],nextCursor:null},
      "/api/hub/workspace":{events:[],venues:[],personal:{}},"/api/hub/deck":{events:[],places:[]},
      "/api/me/zaylist":{entries:[]},"/api/messages/unread-count":{count:0},
      "/api/hub/work-inbox":{items:[]},"/api/inbox/delivery":{items:[]},
    };
    return route.fulfill({json:fixtures[path]??[]});
  });
  const drawer=page.locator("#pzr"), filters=drawer.locator('[data-placez="U70"]');
  const detail=page.locator("#pzrDetail[open]");
  const retry=scope=>scope.getByRole("button",{name:/^Try again$/i});
  async function shot(id,scope){
    await scope.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await scope.evaluate(el=>el.scrollIntoView({block:"center"}));
    assert.ok(await scope.evaluate(el=>el.scrollWidth<=el.clientWidth+1),id+" fits the viewport");
    if(output) await page.screenshot({path:join(output,"placez-"+id+"-"+width+".png")});
  }
  async function visit(){
    await page.goto("/b?drawer=placez",{waitUntil:"domcontentloaded"});
    await drawer.waitFor();
    await page.locator(".mobile-home__grip").press("ArrowUp");
    await page.locator('.mobile-home__sheet[data-stop="full"]').waitFor();
  }

  await visit();
  await shot("feedLoading",drawer.getByText("Loading places…",{exact:true}));
  assert.equal(await drawer.getByText(/No places listed yet/i).count(),0);
  const dinner=drawer.getByRole("button",{name:"Dinner filters",exact:true});
  await dinner.click();
  await filters.getByText(/Counting results/i).waitFor();
  await shot("filterLoading",filters);
  feed.resolve();
  await filters.getByRole("alert").waitFor();
  await shot("filterError",filters);
  await filters.getByRole("button",{name:"Close dinner filters"}).click();
  const failure=drawer.locator(".pzr-empty[role=alert]");
  await shot("feedError",failure);
  directory="empty";
  if(width===320){
    await dinner.click();
    await retry(filters).click();
    await filters.getByText(/No matching places/i).waitFor();
    await filters.getByRole("button",{name:"Close dinner filters"}).click();
  }else await retry(failure).click();
  await drawer.getByText("No places listed yet.",{exact:true}).waitFor();
  await shot("feedEmpty",drawer.locator(".pzr-empty"));
  assert.equal(await drawer.locator(".pzr-card").count(),0);

  directory="ready";
  await visit();
  const card=drawer.getByRole("button",{name:"View details for Alder Hall",exact:true});
  await card.waitFor();
  const search=drawer.locator("#pzSearch");
  await search.fill("Juniper");
  await drawer.getByText("No places match that.",{exact:true}).waitFor();
  await shot("noMatches",drawer.locator(".pzr-empty"));
  await drawer.locator(".pzr-empty").getByRole("button",{name:/^Clear filters$/i}).click();
  await card.waitFor();
  assert.equal(await search.inputValue(),"");
  await card.click();
  const upcoming=detail.getByRole("region",{name:"Upcoming at this venue"});
  await shot("roomLoading",detail.getByText(/Loading directory records/i));
  rooms.resolve();
  const unavailable=detail.getByRole("alert").filter({hasText:/Directory unavailable/i});
  await shot("roomError",unavailable);
  const detailBefore=detailReads,roomBefore=roomReads;
  roomsOnline=true;
  await retry(unavailable).click();
  const building=detail.getByRole("button",{name:/^Building directory$/i});
  await shot("roomRestored",building);
  assert.equal(detailReads,detailBefore);
  assert.equal(roomReads,roomBefore+1);

  await upcoming.getByRole("alert").waitFor();
  await shot("showsError",upcoming);
  retryShows=true;
  await retry(upcoming).click();
  await upcoming.getByText(/Loading upcoming shows/i).waitFor();
  await shot("showsLoading",upcoming);
  shows.resolve();
  await upcoming.getByText(/No upcoming events listed/i).waitFor();
  await shot("showsEmpty",upcoming);
  assert.equal(detailReads,detailBefore+1);
  assert.equal(roomReads,roomBefore+1);
  assert.equal(await detail.getByRole("button",{name:/remove Alder Hall/i}).getAttribute("aria-pressed"),"true");
  await building.click();
  await detail.getByRole("button",{name:/East Studio/i}).waitFor();
});
