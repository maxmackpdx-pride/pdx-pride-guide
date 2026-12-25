// Local deterministic browser fixtures. The isolated Express tests in
// server/placeSuggestions.test.ts separately verify real review and ownership.
import test from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {chromium} from "playwright";
import {isolateMobilePreview} from "./isolate-mobile-preview.mjs";

const baseURL=process.env.ZAYLIST_LOCAL_PREVIEW,proof=process.env.V9_SCREENSHOTS;
const member={id:912,username:"member",displayName:"Jordan",email:"member@demo.invalid",
  accountStatus:"active",avatarChoice:1,communityStandardsAgreedAt:"2026-12-01T00:00:00Z",
  communityStandardsVersion:"2026-07-15",isAdmin:false,isPrimaryOwner:false};
const building={id:601,name:"Alder Hall",type:"venue",address:"100 NE Alder St",neighborhood:"NE",
  entrance:"Main room and small room",description:"Arts venue",status:"OPEN",active:true};

for (const width of [320,402]) test("Placez community review and duplicate check at "+width,{
  timeout:120000, skip:(!baseURL || process.env.LOCAL_PREVIEW!=="1") && "Only for the local preview",
},async t=>{
  assert.match(baseURL,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args:["--disable-webgl","--disable-background-networking"]});
  const page=await browser.newPage({baseURL,viewport:{width,height:874},isMobile:true,hasTouch:true,
    serviceWorkers:"block",timezoneId:"America/Los_Angeles",reducedMotion:"reduce"});
  await isolateMobilePreview(page);
  page.setDefaultTimeout(20000);
  const errors=[],checks=[],submissions=[],unexpected=[];
  t.after(async()=>{
    if(!t.passed){
      t.diagnostic(page.url()+" "+(await page.locator("body").innerText()).slice(-700));
      if(proof)await page.screenshot({path:join(proof,"placez-PL-failed-"+width+".png")});
    }
    await browser.close();
    assert.deepEqual(errors,[]);
    assert.deepEqual(unexpected,[]);
  });
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{
    for(const key of ["welcome","skip"])localStorage.setItem("zaylist:whats-new:2.0:912:"+key,"1");
  });
  await page.route("**/api/**",route=>{
    const r=route.request(),path=new URL(r.url()).pathname;
    if(r.method()!=="GET"){
      if(path==="/api/directory/matches"){
        checks.push(r.postDataJSON());
        if(checks.length===1)return route.fulfill({status:503,json:{error:"Unavailable"}});
        return route.fulfill({json:{potentialMatches:checks.length===2 ?
          [{businessId:building.id,name:building.name,address:building.address,entrance:building.entrance}] : []}});
      }
      if(path==="/api/directory/new-submission"){
        submissions.push(r.postDataJSON());
        if(submissions.length===1)return route.fulfill({status:503,json:{error:"Lost acknowledgement"}});
        return route.fulfill({status:201,json:{id:34,status:"PENDING"}});
      }
      if(path.startsWith("/api/directory") || path.startsWith("/api/admin/")) unexpected.push(path);
      return route.fulfill({json:{ok:true}});
    }
    const fixture={
      "/api/auth/session":member,"/api/home/stats":{},"/api/hub/feed":{items:[],nextCursor:null},
      "/api/hub/workspace":{events:[],venues:[],personal:{}},"/api/hub/deck":{events:[],places:[]},
      "/api/me/zaylist":{entries:[]},"/api/messages/unread-count":{count:0},
      "/api/hub/work-inbox":{items:[]},"/api/directory":[building],"/api/directory/601":building,
    };
    return route.fulfill({json:fixture[path]??[]});
  });
  const screen=id=>page.locator('[data-placez="'+id+'"]');
  const button=name=>page.locator(".pb-place").getByRole("button",{name});
  const add=page.getByRole("link",{name:/^Add a place$/i}).first();
  const name=screen("PL1").getByLabel("Place name");
  const entrance=screen("PL1").getByLabel("Entrance");
  async function shot(id,scope=screen(id)){
    await scope.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await scope.evaluate(el=>el.scrollWidth<=el.clientWidth+1),id+" fits the screen");
    if(proof) await page.screenshot({path:join(proof,"placez-"+id+"-"+width+".png")});
  }
  await page.goto("/b?drawer=placez",{waitUntil:"domcontentloaded"});
  await add.click();
  await name.fill("East Studio");
  await screen("PL1").getByLabel("Building").fill("Alder Hall, Portland");
  await entrance.fill("East gallery door");
  await button(/^Cancel$/i).click();
  await button(/Keep editing/i).click();
  assert.equal(await entrance.inputValue(),"East gallery door");
  await shot("PL1");
  await button(/Check for duplicates/i).click();
  await screen("PL1").getByRole("alert").waitFor();
  assert.equal(await name.inputValue(),"East Studio");
  await shot("PL1-error",screen("PL1"));
  await button(/Check for duplicates/i).click();
  const match=screen("PL2").getByRole("link",{name:/Open Alder Hall/i});
  await match.waitFor();
  assert.equal(await match.getAttribute("href"),"/directory/601/alder-hall");
  assert.equal(checks.at(-1).buildingName,"Alder Hall, Portland");
  assert.equal(submissions.length,0);
  await shot("PL2");
  await button(/Submit separate place/i).click();
  await screen("PL2").getByRole("alert").waitFor();
  await shot("PL2-error",screen("PL2"));
  await button(/Submit separate place/i).click();
  await screen("PL3").getByText(/Awaiting review/i).waitFor();
  assert.ok(submissions[0].requestId);
  assert.deepEqual(submissions[1],submissions[0]);
  assert.deepEqual(submissions[1].reviewedMatches,[building.id]);
  assert.equal(submissions[1].entrance,"East gallery door");
  assert.equal(submissions[1].relationship,undefined);
  await screen("PL3").getByText(/no management access/i).waitFor();
  await shot("PL3");
  await button(/Back to Placez/i).click();
  await add.click();
  await name.fill("Another studio");
  await button(/Check for duplicates/i).click();
  await screen("PL2").getByText(/No matches found/i).waitFor();
  await button(/Submit for review/i).waitFor();
  await shot("PL2-empty",screen("PL2"));
  await button(/Edit place details/i).click();
  assert.equal(await name.inputValue(),"Another studio");
  await button(/^Cancel$/i).click();
  await button(/Discard draft/i).click();
  await add.waitFor();
  assert.equal(submissions.length,2);
});
