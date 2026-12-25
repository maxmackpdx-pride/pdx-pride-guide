// Local-only mobile UI. A confirmed seat does not authorize a GPS request.
import test from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {chromium} from "playwright";
import {isolateMobilePreview} from "./isolate-mobile-preview.mjs";

const baseURL=process.env.ZAYLIST_LOCAL_PREVIEW,out=process.env.V9_SCREENSHOTS;
const me={id:912,username:"member",displayName:"Jordan",email:"member@demo.invalid",accountStatus:"active",
  avatarChoice:1,communityStandardsAgreedAt:"2026-12-01T00:00:00Z",communityStandardsVersion:"2026-07-15",
  isAdmin:false,isPrimaryOwner:false};
const path="/api/ridez/pickups";
const pickupAt=Date.parse("2026-12-27T01:15:00-08:00");
const seat={id:"seat-home",eventId:8,offerId:7,day:"2026-12-26",eventStartsAt:Date.parse("2026-12-26T20:45:00-08:00"),title:"Phase",kind:"home",driver:false,
  meeting:"Under the blue awning",area:"Kerns",venue:"Alder Hall",destination:"Kerns",peer:"Sam",pickupAt,
  reminderAt:pickupAt-600_000,version:3,decision:null,proposedAt:null,pointConfirmed:false};

for(const width of [320,402]) test("Ridez home reviews a fixed point without live location, clears revoked pickups at "+width,{
  timeout:180000,skip:(!baseURL||process.env.LOCAL_PREVIEW!=="1")&&"Only isolated local preview",
},async t=>{
  assert.match(baseURL,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,
    args:["--disable-webgl","--disable-background-networking"]});
  const page=await browser.newPage({baseURL,viewport:{width,height:874},isMobile:true,hasTouch:true,
    timezoneId:"America/New_York",reducedMotion:"reduce",serviceWorkers:"block"});
  const errors=[],writes=[];
  t.after(async()=>{
    if(!t.passed){
      t.diagnostic(page.url()+"\n"+(await page.locator("body").innerText()).slice(-1100));
      if(out)await page.screenshot({path:join(out,"ridez-home-failed-"+width+".png")});
    }
    await browser.close();
    assert.deepEqual(errors,[]);
  });
  await isolateMobilePreview(page);
  await page.clock.install({time:new Date("2026-12-27T00:48:00-08:00")});
  page.setDefaultTimeout(42000);
  page.on("pageerror",error=>errors.push(error.message));
  await page.addInitScript(()=>{
    for(const key of ["welcome","skip"])localStorage.setItem("zaylist:whats-new:2.0:912:"+key,"1");
    window.locationCalls=0;
    const denied=(_ok,fail)=>{window.locationCalls++;fail?.({code:1});return 1;};
    Object.defineProperty(navigator,"geolocation",{value:{getCurrentPosition:denied,watchPosition:denied,clearWatch(){}}});
  });
  let mode="approved";
  await page.route("**/api/**",route=>{
    const req=route.request(),url=new URL(req.url()).pathname;
    const send=(json,status=200)=>route.fulfill({json,status});
    if(url==="/api/system-diagnostics/client-error"){
      const {message,stack}=req.postDataJSON();
      errors.push(message+" "+stack.split("\n").slice(0,3).join(" "));
    }
    if(req.method()!=="GET"){
      if(/^\/api\/(ridez|events|night)\b/.test(url))writes.push({url,method:req.method(),data:req.postDataJSON()});
      if(url===path+"/"+seat.id){
        if(mode==="revoking"){
          mode="revoked";
          return send({error:"Seat no longer active."},409);
        }
        mode="confirmed";
      }
      return send({ok:true});
    }
    if(url===path){
      if(mode==="revoked")return send([]);
      return send([{...seat,pointConfirmed:mode==="confirmed"},
        {...seat,id:"as-driver",driver:true,meeting:"Driver-only instructions"},
        {...seat,id:"carpool",kind:"carpool",meeting:"Not a home route"}]);
    }
    const fixtures={
      "/api/ridez/needs/mine/coming":{needs:[]},"/api/ridez/needs/mine/responses":{needs:[]},
      "/api/auth/session":me,"/api/home/stats":{},"/api/events/mine/drawer-plans":{upcoming:[],past:[]},
      "/api/hub/workspace":{events:[],venues:[],personal:{}},"/api/hub/feed":{items:[],nextCursor:null},
      "/api/hub/deck":{events:[],places:[]},"/api/me/zaylist":{entries:[]},
      "/api/messages/unread-count":{count:0},"/api/hub/work-inbox":{items:[]},"/api/inbox/delivery":{items:[]},
    };
    return send(fixtures[url]??[]);
  });
  const frame=id=>page.locator('[data-ridez="'+id+'"]');
  const open=async()=>{
    await page.goto("/b?drawer=ridez",{waitUntil:"domcontentloaded"});
    await page.getByRole("navigation",{name:"Ride type"}).getByRole("button",{name:/^ride home$/i}).tap();
    await page.locator(".mobile-home__grip").press("ArrowUp");
    await page.locator('.mobile-home__sheet[data-stop="full"]').waitFor();
    await frame("U34").waitFor();
  };
  const shot=async id=>{
    const card=frame(id);
    await card.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await card.scrollIntoViewIfNeeded();
    assert.ok(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1),id+" fits the viewport");
    const typeIssues=await card.evaluate(el=>Array.from(el.querySelectorAll("h3,h4,.rh-primary")).flatMap(item=>{
      const css=getComputedStyle(item),title=item.matches("h3,h4");
      return css.fontFamily.includes("Barlow Semi Condensed") && css.fontWeight===(title?"900":"700") &&
        css.textTransform==="uppercase" && Math.abs(parseFloat(css.letterSpacing)/parseFloat(css.fontSize)-(title?.015:.06))<.002 ?
        [] : [item.innerText+" "+css.font];
    }));
    assert.deepEqual(typeIssues,[]);
    assert.match(await card.innerText(),/blue awning/i);
    assert.match(await card.innerText(),/Phase · Sat, Dec 26 · 8:45 PM PT/i);
    assert.match(await card.innerText(),/1:15 AM/i);
    assert.doesNotMatch(await card.innerText(),/driver-only|not a home route/i);
    assert.doesNotMatch(decodeURIComponent(page.url()),/awning|kerns|seat-home/i);
    if(out)await page.screenshot({path:join(out,"ridez-"+id+"-"+width+".png")});
  };
  const review=()=>frame("U34").getByRole("button",{name:/^review pickup$/i}).tap();
  const confirm=()=>frame("U35").getByRole("button",{name:/^confirm meeting point$/i}).tap();
  await open();
  await shot("U34");
  await page.clock.setSystemTime(new Date("2026-12-27T00:55:00-08:00"));
  const countdown=page.locator(".rh-departure").getByRole("timer");
  const disclose=()=>frame("U34").getByRole("button",{name:/^see time remaining$/i}).tap();
  assert.equal(await countdown.count(),0);
  await disclose();
  await countdown.waitFor();
  assert.equal(await countdown.innerText(),"00H 20M");
  if(out)await page.screenshot({path:join(out,"ridez-countdown-"+width+".png")});
  await page.clock.fastForward(60_000);
  await frame("U34").getByText("00H 19M",{exact:true}).waitFor();
  await review();
  await shot("U35");
  assert.equal(await countdown.innerText(),"00H 19M");
  await frame("U35").getByText(/won’t share your live location/i).waitFor();
  await frame("U35").getByRole("button",{name:/back to ride home/i}).tap();
  await review();
  assert.deepEqual(writes,[]);
  await confirm();
  await shot("U36");
  await frame("U36").getByRole("timer").waitFor();
  await frame("U36").getByRole("button",{name:/^hide time remaining$/i}).tap();
  assert.equal(await countdown.count(),0);
  await frame("U36").getByText(/meeting point confirmed/i).waitFor();
  const expected={url:path+"/"+seat.id,method:"POST",data:{action:"confirm-point",version:3}};
  assert.deepEqual(writes,[expected]);
  assert.equal(await page.evaluate(()=>window.locationCalls),0);
  const hub=frame("U36").getByRole("link",{name:/^back to hub$/i});
  assert.equal(await hub.getAttribute("href"),"/b?drawer=hub");
  await hub.tap();
  await page.waitForURL(url=>url.searchParams.get("drawer")==="hub");

  mode="revoking";
  await open();
  await disclose();
  await review();
  await countdown.waitFor();
  await confirm();
  await page.getByText(/this pickup is no longer available/i).waitFor();
  assert.equal(await page.getByText(/blue awning/i).count(),0);
  assert.equal(await countdown.count(),0);

  // Even an old server response must not keep a rider's point on screen after departure.
  mode="approved";
  await open();
  await disclose();
  await countdown.waitFor();
  await page.clock.fastForward(20*60_000);
  await frame("U34").waitFor({state:"detached"});
  assert.equal(await countdown.count(),0);
  assert.equal(await page.getByText(/blue awning/i).count(),0);
  assert.deepEqual(writes,[expected,expected]);
  assert.equal(await page.evaluate(()=>window.locationCalls),0);
});
