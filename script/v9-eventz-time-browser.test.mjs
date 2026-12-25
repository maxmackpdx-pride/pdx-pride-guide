// Eventz H61–65. Local production bundle, synthetic series and no external requests.
import test from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {chromium} from "playwright";
import {isolateMobilePreview} from "./isolate-mobile-preview.mjs";

const baseURL=process.env.ZAYLIST_LOCAL_PREVIEW;
const output=process.env.V9_SCREENSHOTS;
const route="/b?drawer=hub&tab=manage&section=events&event=7";
const path="/api/hub/workspace/events/7/time";
const member={id:912,username:"member",displayName:"Jordan",email:"member@demo.invalid",accountStatus:"active",
  avatarChoice:1,communityStandardsAgreedAt:"2026-12-01T00:00:00Z",communityStandardsVersion:"2026-07-15",
  isAdmin:false,isPrimaryOwner:false};
const occurrences=[14,21,28].map((d,i)=>({
  id:7+i,title:"Phase",venue:"Alder Hall",
  start:Date.UTC(2030,11,d+1,5),next:Date.UTC(2030,11,d+1,5,30),end:Date.UTC(2030,11,d+1,7),
}));

for(const width of [320,402]) test("Eventz time preview, selection and publication at "+width,{
  timeout:180000,skip:(!baseURL || process.env.LOCAL_PREVIEW!=="1") && "Only for the local preview",
},async t=>{
  assert.match(baseURL,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,
    args:["--disable-webgl","--disable-background-networking"]});
  const page=await browser.newPage({baseURL,viewport:{width,height:874},isMobile:true,hasTouch:true,
    serviceWorkers:"block",timezoneId:"America/Los_Angeles",reducedMotion:"reduce"});
  const errors=[],writes=[];
  t.after(async()=>{
    if(!t.passed) {
      t.diagnostic(page.url()+"\n"+(await page.locator("body").innerText()).slice(-1400));
      if(output) await page.screenshot({path:join(output,"eventz-time-failed-"+width+".png")});
    }
    await browser.close();
    assert.deepEqual(errors,[]);
  });
  await isolateMobilePreview(page);
  page.setDefaultTimeout(25000);
  page.on("pageerror",err=>errors.push(err.message));
  await page.addInitScript(()=>{
    for(const key of ["welcome","skip"]) localStorage.setItem("zaylist:whats-new:2.0:912:"+key,"1");
  });
  let preview,stale=false,future=true;
  const event={id:7,title:"Phase",venueName:"Alder Hall",canManageList:true,canEditEvent:true,night:"operator",
    dateStart:new Date(occurrences[0].start).toISOString(),dateEnd:new Date(occurrences[0].end).toISOString()};
  await page.route("**/api/**",requestRoute=>{
    const req=requestRoute.request(),url=new URL(req.url()).pathname;
    const send=(json,status=200)=>requestRoute.fulfill({json,status});
    if(req.method()!=="GET"){
      if(url.startsWith("/api/hub/workspace/") || /\/push|\/gig|\/messages\/send/.test(url))
        writes.push({url,data:req.postDataJSON()});
      if(url===path+"/preview"){
        const {scope}=req.postDataJSON();
        preview={scope,dates:scope==="one"?occurrences.slice(0,1):occurrences,attendees:scope==="one"?2:3,bookings:1};
        return send({...preview,token:"preview-"+scope});
      }
      if(url===path+"/publish"){
        if(stale) return send({error:"Review the update again."},409);
        event.dateStart=new Date(occurrences[0].next).toISOString();
        return send(preview);
      }
      return send({ok:true});
    }
    const fixtures={
      [path]:{dateStart:event.dateStart,dateEnd:event.dateEnd,future,multiDay:false},
      "/api/auth/session":member,"/api/home/stats":{},"/api/hub/feed":{items:[],nextCursor:null},
      "/api/hub/workspace":{events:[event],venues:[],personal:{}},
      "/api/hub/deck":{events:[],places:[]},"/api/me/zaylist":{entries:[]},"/api/messages/unread-count":{count:0},
      "/api/hub/work-inbox":{items:[]},"/api/inbox/delivery":{items:[]},"/api/directory":[],
      "/api/hub/push":{enabled:false},
    };
    return send(fixtures[url]??[]);
  });

  const editor=page.locator("[data-event-time]");
  const button=name=>editor.getByRole("button",{name,exact:true});
  const show=page.locator('.venue-desk[data-venue="B44"]');
  const enter=async()=>{
    event.dateStart=new Date(occurrences[0].start).toISOString();
    await page.goto(route,{waitUntil:"domcontentloaded"});
    await show.getByRole("button",{name:/change show time/i}).click();
    const time=editor.getByLabel("Proposed start");
    await time.waitFor();
    assert.equal(await time.inputValue(),"21:00");
    await time.fill("21:30");
  };
  const shot=async id=>{
    const frame=page.locator('[data-event-time="'+id+'"]');
    await frame.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await frame.evaluate(el=>el.scrollWidth<=el.clientWidth+1),id+" fits");
    if(output) await page.screenshot({path:join(output,"eventz-"+id+"-"+width+".png")});
  };

  await enter();
  await shot("H61");
  await button(/^this date only$/i).click();
  await shot("H62");
  assert.match(await editor.innerText(),/9:00 PM → 9:30 PM/);
  assert.match(await editor.innerText(),/one booking stays unchanged/i);
  assert.deepEqual(writes,[{url:path+"/preview",data:{scope:"one",time:"21:30"}}]);
  await button(/^publish 1 date$/i).click();
  await shot("H63");
  await button(/^back to my events$/i).click();
  await show.getByText(/9:30 PM/i).waitFor();

  await enter();
  await button(/^this and future dates$/i).click();
  await shot("H64");
  assert.match(await editor.innerText(),/Dec 28/i);
  await button(/^change dates$/i).click();
  await button(/^this and future dates$/i).click();
  await button(/^publish 3 dates$/i).click();
  await shot("H65");
  assert.match(await editor.innerText(),/3 attendees/i);
  assert.deepEqual(writes.slice(1),[
    {url:path+"/publish",data:{token:"preview-one"}},
    {url:path+"/preview",data:{scope:"future",time:"21:30"}},
    {url:path+"/preview",data:{scope:"future",time:"21:30"}},
    {url:path+"/publish",data:{token:"preview-future"}},
  ]);

  future=false;
  stale=true;
  await enter();
  assert.equal(await button(/^this and future dates$/i).count(),0);
  await button(/^this date only$/i).click();
  await button(/^publish 1 date$/i).click();
  await editor.getByRole("alert").waitFor();
  assert.equal(await button(/^publish 1 date$/i).count(),0);
  await button(/^change dates$/i).click();
  await editor.getByLabel("Proposed start").waitFor();
});
