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
const day="2026-12-26",eventId=701,base="/api/events/"+eventId+"/occurrences/"+day+"/planning";
const local=t=>Date.parse(day+"T"+t+":00-08:00");
const riders=[{id:91,driver:"Sam",leaveBy:local("20:20"),estimatedArrivalAt:local("20:35"),remaining:2},{id:92,driver:"River",leaveBy:local("20:30"),estimatedArrivalAt:local("20:45"),remaining:1}];
const show={eventId,occurrence:day,title:"Phase",kind:"carpool",venue:"Alder Hall",area:"Central Eastside",destination:"Downtown",eventStartsAt:local("20:45")};
const privatePoint="Bay B, south curb";
for(const width of [320,402])test("Ridez rider approval, private pickup, change, cancellation and alternate at "+width,{
  timeout:290000,skip:(!baseURL||process.env.LOCAL_PREVIEW!=="1")&&"Local fixtures only",
},async t=>{
  assert.match(baseURL,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,
    args:["--disable-webgl","--disable-background-networking"]});
  const page=await browser.newPage({baseURL,viewport:{width,height:874},isMobile:true,hasTouch:true,
    timezoneId:"Asia/Tokyo",reducedMotion:"reduce",serviceWorkers:"block"});
  const errors=[],writes=[];
  t.after(async()=>{
    if(!t.passed){
      t.diagnostic(page.url()+" "+(await page.locator("body").innerText()).slice(-1200));
      if(out) await page.screenshot({path:join(out,"ridez-rider-failed-"+width+".png")});
    }
    await browser.close();assert.deepEqual(errors,[]);
  });
  await isolateMobilePreview(page);
  await page.clock.setFixedTime(new Date(local("17:02")));
  page.setDefaultTimeout(42000);
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{
    for(const id of ["welcome","skip"])localStorage.setItem("zaylist:whats-new:2.0:912:"+id,"1");
  });
  const pending=new Set();
  let approved=false,decision=null,failed=false,alternateFull=false;
  const seat=()=>({id:"sam-1",version:decision?2:1,offerId:91,eventId,title:"Phase",kind:"carpool",day,
    area:show.area,destination:show.destination,driver:false,meeting:privatePoint,peer:"Sam",ticket:"confirmed",
    pickupAt:local(decision==="accepted"?"20:25":"20:20"),reminderAt:local(decision==="accepted"?"20:15":"20:10"),
    proposedAt:decision?null:local("20:25"),decision});
  await page.route("**/api/**",route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    const send=(json,status=200)=>route.fulfill({json,status});
    if(req.method()!=="GET"){
      if(path.startsWith(base+"/rides/")){
        const id=Number(path.split("/rides/")[1].split("/")[0]);
        writes.push([req.method(),id,url.searchParams.get("ticket")]);
        if(req.method()==="POST"){
          if(!failed){failed=true;return send({error:"Seat request failed. Try again."},503);}
          pending.add(id);
        }else if(req.method()==="DELETE"){pending.delete(id);approved=false;}
      }else if(path==="/api/ridez/pickups/sam-1"){
        const {action}=req.postDataJSON();
        writes.push([action]);decision=action==="accept"?"accepted":"kept";
      }else if(/^\/api\/(events|friend-plans|ridez|night)\b/.test(path)) writes.push([path]);
      return send({ok:true});
    }
    const rides=riders.map(r=>{
      const active=approved&&r.id===91;
      return {...r,...show,mine:false,declined:false,faces:[],requests:[],
        remaining:r.id===92&&alternateFull?0:r.remaining,
        myRequest:active?1:pending.has(r.id)?0:null,ticket:active?"confirmed":pending.has(r.id)?"waiting-"+r.id:"offer-"+r.id,
        plan:{kind:"carpool",departed:false,leaveBy:r.leaveBy,estimatedArrivalAt:r.estimatedArrivalAt,oneWay:true,meeting:active?privatePoint:null,
          meetingDisclosure:active?"authorized-exact":"withheld"}};
    });
    const fixtures={
      "/api/auth/session":me,"/api/home/stats":{},"/api/hub/workspace":{events:[],venues:[],personal:{}},
      "/api/hub/deck":{events:[],places:[]},"/api/hub/feed":{items:[],nextCursor:null},
      "/api/messages/unread-count":{count:0},"/api/hub/work-inbox":{items:[]},"/api/inbox/delivery":{items:[]},
      "/api/me/zaylist":{entries:[]},"/api/ridez/pickups":approved?[seat()]:[],
      "/api/events/mine/drawer-plans":{upcoming:approved?[{event:{id:eventId,title:show.title,dateStart:day+"T20:45"},plans:{carpools:[{role:"rider",direction:"Arriving"}]}}]:[],past:[]},
      "/api/ridez/needs/mine/coming":{needs:[]},"/api/ridez/needs/mine/responses":{needs:[]},"/api/night/ride-waypoints":rides.map(({plan,...o})=>o),
      "/api/events/mine/ride-requests":rides.filter(r=>r.myRequest===0).map(r=>({...r,status:"pending"})),
      [base]:{...show,open:true,rides,needs:[],rideNeeds:[],gigs:[],checked:false,attending:false,canPostGig:false},
    };
    return send(fixtures[path]??[]);
  });
  const btn=(name,el=page)=>el.getByRole("button",{name});
  const view=id=>page.locator('[data-ridez="'+id+'"]:visible');
  const board=async()=>{
    await page.goto("/b?drawer=ridez",{waitUntil:"domcontentloaded"});
    await view("U14").first().waitFor();
    await page.locator(".mobile-home__grip").press("ArrowUp");
    await page.locator('.mobile-home__sheet[data-stop="full"]').waitFor();
  };
  const checkPrivate=async()=>assert.doesNotMatch(await page.locator("body").innerText(),/Bay B|south curb/i);
  async function snap(id,name=id){
    const block=view(id);await block.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await block.evaluate(el=>el.closest(".mobile-home__body")?.scrollTo({top:0,behavior:"instant"}));
    const issues=await block.evaluate(el=>{
      const issues=[];
      if(el.scrollWidth>el.clientWidth+1)issues.push("overflow");
      for(const item of el.querySelectorAll("h2,h3,button")){
        const css=getComputedStyle(item);
        const title=!item.matches("button");
        if(!css.fontFamily.includes("Barlow Semi Condensed")||css.fontWeight!==(title?"900":"700")||
          css.textTransform!=="uppercase"||Math.abs(parseFloat(css.letterSpacing)/parseFloat(css.fontSize)-(title?.015:.06))>.002)
          issues.push([item.innerText,css.fontFamily,css.fontWeight,css.letterSpacing]);
      }
      return issues;
    });
    if(out)await page.screenshot({path:join(out,"ridez-"+name+"-"+width+".png")});
    assert.deepEqual(issues,[]);
  }
  await board();await snap("U14");await checkPrivate();
  await btn(/Sam/i,view("U14")).click();
  await snap("U15");await checkPrivate();
  assert.match(await view("U15").innerText(),/Est. arrival 8:35 PM/i);
  await btn(/^Request a seat$/i).click();
  await view("U15").getByRole("alert").waitFor();await snap("U15","requestError");await checkPrivate();
  await btn(/^Request a seat$/i).click();
  await snap("U16");await checkPrivate();
  await btn(/^Withdraw$/i).click();await view("U14").waitFor();await checkPrivate();
  await btn(/Sam/i,view("U14")).click();await btn(/^Request a seat$/i).click();
  await view("U16").waitFor();await checkPrivate();
  approved=true;pending.clear();
  async function openAccepted(){
    await board();
    await btn(/Seat confirmed.*Phase/i).click();
    await btn(/Sam/i,view("U14")).click();
  }
  await openAccepted();await snap("U18");
  assert.match(await view("U18").innerText(),/Bay B/i);
  await btn(/Review Sam.s change/i).click();
  await btn(/Review pickup/i).click();
  await btn(/^Accept 8:25/i).waitFor();
  await btn(/^Keep 8:20/i).waitFor();
  if(out)await page.screenshot({path:join(out,"ridez-U19-"+width+".png")});
  const accept=width===402;
  await btn(accept?/^Accept 8:25/i:/^Keep 8:20/i).click();
  await page.getByText(accept?"Pickup updated":"Original pickup kept",{exact:true}).waitFor();
  await openAccepted();
  const outcome=accept?"U20":"U58";await snap(outcome);
  assert.doesNotMatch(await page.locator("body").innerText(),/Leaves in \d+ min/i);
  assert.match(await view(outcome).innerText(),accept?/8:25.*8:15/s:/8:20.*8:10/s);
  await btn(/^Leave this ride$/i).click();await snap("RD3");
  await btn(/^Keep my seat$/i).click();await view(outcome).waitFor();assert.ok(approved);
  await btn(/^Leave this ride$/i).click();await btn(/^Release seat$/i).click();
  await view("U14").waitFor();await checkPrivate();
  await btn(/River/i,view("U14")).click();await snap("U55");
  await btn(/^Request a seat$/i).click();await snap("U56");await checkPrivate();
  alternateFull=true;
  await btn(/^Withdraw$/i).click();await view("U14").waitFor();
  await btn(/River/i,view("U14")).click();await view("U55").getByText("This car is full.").waitFor();
  await snap("U55","full");assert.equal(await btn(/^Request a seat$/i).count(),0);
  assert.deepEqual(writes,[["POST",91,"offer-91"],["POST",91,"offer-91"],["DELETE",91,"waiting-91"],
    ["POST",91,"offer-91"],[accept?"accept":"keep"],["DELETE",91,"confirmed"],["POST",92,"offer-92"],["DELETE",92,"waiting-92"]]);
});
