// Local-only route recovery. A valid later offer should never leak into Now.
import test from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {chromium} from "playwright";
import {isolateMobilePreview} from "./isolate-mobile-preview.mjs";

const baseURL=process.env.ZAYLIST_LOCAL_PREVIEW,out=process.env.V9_SCREENSHOTS;
const member={id:912,username:"member",displayName:"Jordan",email:"member@demo.invalid",accountStatus:"active",
  avatarChoice:1,communityStandardsAgreedAt:"2026-12-01T00:00:00Z",communityStandardsVersion:"2026-07-15",
  isAdmin:false,isPrimaryOwner:false};
const local=time=>"2026-12-26T"+time+":00-08:00";
const event={id:8,title:"Phase",venueName:"Alder Hall",dateStart:local("20:45"),dateEnd:local("23:30"),
  isPublic:true,isPrivate:false,status:"LIVE"};
const later={id:7,eventId:event.id,occurrence:"2026-12-26",title:event.title,kind:"carpool",area:"Central Eastside",
  destination:"Downtown",driver:"Sam",remaining:2,leaveBy:Date.parse(local("20:20")),
  estimatedArrivalAt:Date.parse(local("20:35")),eventStartsAt:Date.parse(local("20:45")),mine:false,declined:false,myRequest:null};

for(const width of [320,402])test("Ridez matching holds search during retry and recovers later routes at "+width,{
  timeout:180000,skip:(!baseURL||process.env.LOCAL_PREVIEW!=="1")&&"Isolated local preview only",
},async t=>{
  assert.match(baseURL,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,
    args:["--disable-webgl","--disable-background-networking"]});
  const page=await browser.newPage({baseURL,viewport:{width,height:874},isMobile:true,hasTouch:true,
    timezoneId:"America/Los_Angeles",reducedMotion:"reduce",serviceWorkers:"block"});
  const gate=Promise.withResolvers();
  const errors=[],writes=[];
  let reads=0,retry=false;
  t.after(async()=>{
    gate.resolve();
    if(!t.passed){
      t.diagnostic(page.url()+"\n"+(await page.locator("body").innerText()).slice(-1250));
      if(out)await page.screenshot({path:join(out,"ridez-recovery-failed-"+width+".png")});
    }
    await browser.close();
    assert.deepEqual(errors,[]);
    assert.deepEqual(writes,[]);
  });
  await isolateMobilePreview(page);
  await page.clock.setFixedTime(new Date(local("16:00")));
  page.setDefaultTimeout(45000);
  page.on("pageerror",error=>errors.push(error.message));
  await page.addInitScript(()=>{
    for(const key of ["welcome","skip"])localStorage.setItem("zaylist:whats-new:2.0:912:"+key,"1");
  });
  await page.route("**/api/**",async route=>{
    const req=route.request(),url=new URL(req.url()).pathname;
    const send=(json,status=200)=>route.fulfill({json,status});
    if(url==="/api/system-diagnostics/client-error")errors.push(req.postDataJSON().message);
    if(req.method()!=="GET"){
      if(/^\/api\/(ridez|events|night)\b/.test(url))writes.push(url);
      return send({ok:true});
    }
    if(url==="/api/night/ride-waypoints"){
      reads++;
      await gate.promise;
      return retry ? send([later]) : send({error:"Matching temporarily offline"},503);
    }
    const fixtures={
      "/api/auth/session":member,"/api/home/stats":{},"/api/events":[event],
      "/api/ridez/needs/mine/coming":{needs:[]},"/api/ridez/needs/mine/responses":{needs:[]},
      "/api/events/mine/drawer-plans":{upcoming:[],past:[]},"/api/messages/unread-count":{count:0},
      "/api/hub/workspace":{events:[],venues:[],personal:{}},"/api/hub/feed":{items:[],nextCursor:null},
      "/api/hub/deck":{events:[],places:[]},"/api/me/zaylist":{entries:[]},
      "/api/hub/work-inbox":{items:[]},"/api/inbox/delivery":{items:[]},
    };
    return send(fixtures[url]??[]);
  });
  await page.goto("/b?drawer=ridez",{waitUntil:"domcontentloaded"});
  const panel=page.locator(".b-night[data-night=ridez] .rz-live");
  const loading=panel.getByText(/Loading rides/i);
  const failed=panel.getByText(/Matching unavailable. Your place is saved/i);
  const empty=panel.getByText(/No rides in this direction yet/i);
  const success=panel.locator('[data-ridez="U14"]');
  const now=panel.getByRole("button",{name:/^I need a ride now$/i});
  const search=panel.getByPlaceholder("Search an event or venue");
  const capture=async(name,marker)=>{
    await marker.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await panel.evaluate(el=>el.closest(".mobile-home__body")?.scrollTo({top:0,behavior:"instant"}));
    assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1),name+" fits at "+width);
    for(const state of [loading,failed,empty,success])if(state!==marker)assert.equal(await state.count(),0);
    if(out)await page.screenshot({path:join(out,"ridez-"+name+"-"+width+".png")});
  };
  await now.waitFor();
  if(!await page.locator('.mobile-home__sheet[data-stop="full"]').count())
    await page.locator(".mobile-home__grip").press("ArrowUp");
  await page.locator('.mobile-home__sheet[data-stop="full"]').waitFor();
  await capture("loading",loading);
  await now.tap();
  await search.fill("Phase");
  await panel.getByText("No matching event. Try another name.",{exact:true}).waitFor();
  gate.resolve();
  await capture("failed",failed);
  assert.equal(await page.getByRole("button",{name:/Retry event rides/i}).count(),0);
  const count=reads;
  const again=panel.getByRole("button",{name:/^try again$/i});
  await again.waitFor();
  retry=true;
  await again.tap();
  await capture("empty",empty);
  assert.ok(reads>count,"Retry rechecked availability");
  assert.equal(await now.getAttribute("aria-pressed"),"true");
  assert.equal(await search.inputValue(),"Phase");
  assert.equal(await panel.getByRole("button",{name:/^events$/i}).getAttribute("aria-pressed"),"true");
  assert.equal(await panel.locator(".rz-result").filter({hasText:"Phase"}).count(),0);
  await panel.getByRole("button",{name:/^I need a ride later$/i}).tap();
  await capture("retry",success);
  await panel.locator(".rz-result").filter({hasText:"Phase"}).waitFor();
  assert.match(await success.innerText(),/phase/i);
  assert.match(await success.innerText(),/sam/i);
});
