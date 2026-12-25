// Local deterministic browser fixtures. The isolated Express tests in
// server/eventReview.test.ts separately verify real review and ownership.
import test from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {chromium} from "playwright";
import {isolateMobilePreview} from "./isolate-mobile-preview.mjs";

const baseURL=process.env.ZAYLIST_LOCAL_PREVIEW,proof=process.env.V9_SCREENSHOTS;
const member={id:912,username:"member",displayName:"Jordan",email:"member@demo.invalid",
  accountStatus:"active",avatarChoice:1,communityStandardsAgreedAt:"2026-12-01T00:00:00Z",
  communityStandardsVersion:"2026-07-15",isAdmin:false,isPrimaryOwner:false};
const submitted={id:34,type:"NEW_EVENT",title:"Phase",venueName:"Alder Hall",roomName:"Main room",
  description:"Dance night with local DJs",dateStart:"2027-08-14T21:00",dateEnd:"2027-08-15T01:00",
  admission:"FREE",ageRequirement:"21_PLUS",status:"PENDING",submitterEmail:"member@demo.invalid"};
const show={...submitted,id:245,dayOfWeek:"Saturday",isPublic:true,isPrivate:false,status:"LIVE",eventTypes:"[]"};
for (const width of [320,402]) test("Eventz review, retry and publication at "+width,{
  timeout:120000, skip:(!baseURL || process.env.LOCAL_PREVIEW!=="1") && "Only for the local preview",
},async t=>{
  assert.match(baseURL,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args:["--disable-webgl","--disable-background-networking"]});
  const page=await browser.newPage({baseURL,viewport:{width,height:874},isMobile:true,hasTouch:true,
    serviceWorkers:"block",timezoneId:"America/Los_Angeles",reducedMotion:"reduce"});
  await isolateMobilePreview(page);
  page.setDefaultTimeout(45000);
  const errors=[],approvals=[],submissions=[],unexpected=[];
  t.after(async()=>{
    if(!t.passed){
      t.diagnostic(page.url()+" "+(await page.locator("body").innerText()).slice(-700));
      if(proof)await page.screenshot({path:join(proof,"eventz-EV-failed-"+width+".png")});
    }
    await browser.close();
    assert.deepEqual(errors,[]);
    assert.deepEqual(unexpected,[]);
  });
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{
    for(const key of ["welcome","skip"])localStorage.setItem("zaylist:whats-new:2.0:912:"+key,"1");
  });
  let reviewer=false;
  await page.route("**/api/**",route=>{
    const r=route.request(),path=new URL(r.url()).pathname;
    if(r.method()!=="GET"){
      if(path==="/api/submit" && !reviewer){
        submissions.push({data:r.postDataJSON(),key:r.headers()["idempotency-key"]});
        if(submissions.length===1)return route.fulfill({status:503,json:{error:"Lost acknowledgement"}});
        return route.fulfill({json:{id:34,status:"PENDING",heldForReview:true}});
      }
      if(path==="/api/admin/submissions/34/approve" && reviewer){
        approvals.push(r.postDataJSON());
        if(approvals.length===1)return route.fulfill({status:409,json:{error:"Check this occurrence again."}});
        return route.fulfill({json:{...submitted,status:"APPROVED",eventId:91}});
      }
      if(path.startsWith("/api/submit") || path.startsWith("/api/admin/submissions/")) unexpected.push(path);
      return route.fulfill({json:{ok:true}});
    }
    const fixture={
      "/api/auth/session":reviewer ? {...member,id:913,username:"reviewer",isAdmin:true}:member,
      "/api/home/stats":{},"/api/hub/feed":{items:[],nextCursor:null},
      "/api/hub/workspace":{events:[],venues:[],personal:{}},"/api/hub/deck":{events:[],places:[]},
      "/api/me/zaylist":{entries:[]},"/api/messages/unread-count":{count:0},
      "/api/hub/work-inbox":{items:[]},"/api/inbox/delivery":{items:[]},
      "/api/events":[show],"/api/events/mine/submitted":reviewer?[]:[submitted],
      "/api/admin/pending-count":{count:1,ownerCount:0},
      "/api/admin/queue":{raw:{submissions:approvals.length<2?[submitted]:[]},workflow:[],claims:[]},
    };
    return route.fulfill({json:fixture[path]??[]});
  });
  const screen=id=>page.locator('[data-eventz="'+id+'"]');
  const button=name=>page.locator(".ev-publish").getByRole("button",{name});
  async function shot(id,scope=screen(id)){
    await scope.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await scope.evaluate(el=>el.scrollWidth<=el.clientWidth+1),id+" fits the screen");
    if(proof)await page.screenshot({path:join(proof,"eventz-"+id+"-"+width+".png")});
  }
  const builder="/b?drawer=eventz&builder=eventz";
  await page.goto(builder,{waitUntil:"domcontentloaded"});
  await button(/^Continue$/i).click();
  assert.ok(await screen("EV1").locator("input:invalid").count());
  const title=screen("EV1").getByLabel("Title");
  await title.fill(submitted.title);
  await screen("EV1").getByLabel("Description").fill(submitted.description);
  await screen("EV1").getByLabel("Venue",{exact:true}).fill(submitted.venueName);
  await screen("EV1").getByLabel("Room",{exact:true}).fill(submitted.roomName);
  await button(/Save draft in this tab/i).click();
  await page.reload({waitUntil:"domcontentloaded"});
  await button(/Continue saved draft/i).click();
  assert.equal(await title.inputValue(),submitted.title);
  await shot("EV1");
  await button(/^Continue$/i).click();
  const start=screen("EV2").getByLabel("Starts");
  const end=screen("EV2").getByLabel("Ends");
  await start.fill(submitted.dateStart);
  await end.fill(submitted.dateStart);
  await button(/^Review event$/i).click();
  await screen("EV2").getByRole("alert").waitFor();
  await end.fill(submitted.dateEnd);
  await screen("EV2").getByLabel("Admission").selectOption("FREE");
  await screen("EV2").getByRole("combobox",{name:/^Age$/i}).selectOption("21_PLUS");
  await shot("EV2");
  await button(/^Review event$/i).click();
  await screen("EV3").getByText("Possible duplicate").waitFor();
  await button(/^Edit event$/i).click();
  assert.equal(await end.inputValue(),submitted.dateEnd);
  await button(/^Review event$/i).click();
  await screen("EV3").getByLabel(/I checked the date/).check();
  await shot("EV3");
  await button(/^Submit for review$/i).click();
  await screen("EV3").getByRole("alert").waitFor();
  await shot("EV3-retry",screen("EV3"));
  await button(/^Submit for review$/i).click();
  await shot("EV4");
  assert.equal(submissions.length,2);
  assert.ok(submissions[0].key);
  assert.deepEqual(submissions[0],submissions[1]);
  assert.equal(submissions[0].data.type,"NEW_EVENT");
  assert.equal(submissions[0].data.roomName,submitted.roomName);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem("eventz:builder:v1:912")),null);
  await button(/^My Posts$/i).click();
  const mine=page.locator(".v9-my-posts");
  await mine.getByRole("button",{name:/By category/i}).click();
  await mine.locator("summary").filter({hasText:/Submissions/i}).click();
  await mine.getByText(/Alder Hall.*pending/i).waitFor();
  assert.equal(await page.getByRole("button",{name:/Approve and publish/i}).count(),0);
  reviewer=true;
  await page.addInitScript(()=>{
    for(const key of ["welcome","skip"])localStorage.setItem("zaylist:whats-new:2.0:913:"+key,"1");
  });
  await page.goto("/b?drawer=hub",{waitUntil:"domcontentloaded"});
  await page.locator(".mobile-lip").getByRole("button",{name:/^Inbox/i}).click();
  const inbox=page.locator(".b-inbox");
  await inbox.getByRole("button",{name:/^Admin(?: \(1\))?$/i}).click();
  await inbox.getByLabel("Admin folders and tools").selectOption("active");
  const item=inbox.getByRole("button",{name:/phase/i}).first();
  await item.click();
  await shot("EV5");
  await button(/^Back to queue$/i).click();
  await item.click();
  await button(/^Approve and publish$/i).click();
  await screen("EV5").getByRole("alert").waitFor();
  await button(/^Approve and publish$/i).click();
  await screen("EV5").waitFor({state:"hidden"});
  assert.equal(approvals.length,2);
});
