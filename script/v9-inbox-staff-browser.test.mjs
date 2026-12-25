// Synthetic accounts and intercepted requests only. Hold the first response
// until the second editor is open to reproduce a late staff mailbox failure.
import test from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {chromium} from "playwright";
import {isolateMobilePreview} from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
const proof = process.env.V9_SCREENSHOTS;
const member = {id:912,username:"member",displayName:"Jordan",email:"member@demo.invalid",
  accountStatus:"active",avatarChoice:1,communityStandardsAgreedAt:"2026-12-01T00:00:00Z",
  communityStandardsVersion:"2026-07-15",isAdmin:true,isPrimaryOwner:false};

for (const width of [320,402]) test("Staff reply failures stay in the active guide thread at "+width,{
  timeout:120000,skip:(!baseURL || process.env.LOCAL_PREVIEW!=="1") && "Only for a local preview",
},async t=>{
  assert.match(baseURL,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args:["--disable-webgl","--disable-background-networking"]});
  const page=await browser.newPage({baseURL,viewport:{width,height:874},isMobile:true,hasTouch:true,
    reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/Los_Angeles"});
  await isolateMobilePreview(page);
  page.setDefaultTimeout(20000);
  const errors=[], sends=[];
  let release;
  const held=new Promise(resolve=>{release=resolve;});
  t.after(async()=>{
    release();
    if(!t.passed){
      t.diagnostic((await page.locator("body").innerText()).slice(-820));
      if(proof)await page.screenshot({path:join(proof,"inbox-staff-failed-"+width+".png")});
    }
    await browser.close();
    assert.deepEqual(errors,[]);
  });
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{
    for(const key of ["welcome","skip"])localStorage.setItem("zaylist:whats-new:2.0:912:"+key,"1");
  });
  const first={id:51,threadId:"desk-a",fromUserId:901,toUserId:400,from_username:"sam",
    from_display_name:"Sam",contextType:"THREAD",subject:"Staff question",body:"When do doors open?",isRead:true};
  const second={...first,id:52,threadId:"desk-b",fromUserId:902,from_username:"lee",from_display_name:"Lee",
    subject:"Vendor question",body:"Where do we check in?"};
  // Deliberately reuse an ID across staff and personal accounts.
  const personal={...first,id:33,toUserId:member.id,subject:"Weekend",body:"Ready for Saturday?"};
  const replies=[second];
  const pathA="/api/admin/messages/thread/desk-a", pathB="/api/admin/messages/thread/desk-b";
  await page.route("**/api/**",async route=>{
    const request=route.request();
    const path=new URL(request.url()).pathname;
    if(request.method()!=="GET"){
      if(request.method()==="POST" && /\/messages\/thread\/[^/]+\/reply$/.test(path)){
        const body=request.postDataJSON().body;
        sends.push({path,body});
        if(path===pathA+"/reply") await held;
        if(path!==pathB+"/reply" || sends.length===2)
          return route.fulfill({status:503,json:{error:"Temporary failure"}});
        replies.push({...second,id:53,fromUserId:400,toUserId:902,body});
      }
      return route.fulfill({json:{ok:true}});
    }
    const fixture={
      "/api/auth/session":member,"/api/home/stats":{},"/api/hub/workspace":{events:[],venues:[],personal:{}},
      "/api/hub/feed":{items:[],nextCursor:null},"/api/hub/deck":{events:[],places:[]},"/api/me/zaylist":{entries:[]},
      "/api/hub/work-inbox":{items:[]},"/api/inbox/delivery":{items:[]},"/api/messages/unread-count":{count:0},
      "/api/messages/inbox":[personal],"/api/messages/thread/desk-a":{messages:[personal],reveal:null},
      "/api/admin/pending-count":{count:0,ownerCount:0},"/api/admin/queue":{raw:{},workflow:[],claims:[]},
      "/api/admin/messages/inbox":[first,second],[pathA]:{messages:[first],guideUserId:400},
      [pathB]:{messages:replies,guideUserId:400},
    };
    return route.fulfill({json:fixture[path]??[]});
  });

  const inbox=page.locator(".b-inbox");
  const button=name=>inbox.getByRole("button",{name});
  const thread=inbox.locator('[data-inbox="thread"]');
  const editor=thread.getByLabel("Write a reply");
  const send=button(/^Send$/i),back=button(/^Back to inbox$/i);
  const privateDraft="Personal plans for Saturday";
  const a="Doors open at eight.";
  const b="Check in at the side desk.";
  await page.goto("/b?drawer=hub",{waitUntil:"domcontentloaded"});
  await page.locator(".mobile-lip").getByRole("button",{name:/^Inbox/i}).click();
  await button(/Ready for Saturday/i).click();
  await editor.fill(privateDraft);
  await back.click();
  await button(/^Admin$/i).click();
  await inbox.getByLabel("Admin folders and tools").selectOption("inbox");
  await button(/When do doors open/i).click();
  await editor.waitFor();
  assert.equal(await editor.inputValue(),"");
  await editor.fill(a);
  await Promise.all([page.waitForRequest(req=>req.url().endsWith(pathA+"/reply")),send.click()]);
  assert.ok(await editor.isDisabled());
  assert.ok(await send.isDisabled());
  await back.click();

  await button(/Where do we check in/i).click();
  await editor.waitFor();
  assert.equal(await editor.inputValue(),"");
  await editor.fill(b);
  release();
  await page.getByText("Reply failed",{exact:true}).first().waitFor();
  assert.equal(await editor.inputValue(),b,"A late failure cannot overwrite the next thread");
  await Promise.all([page.waitForResponse(res=>res.url().endsWith(pathB+"/reply") && res.status()===503),send.click()]);
  await thread.locator("textarea:enabled").waitFor();
  assert.equal(await editor.inputValue(),b,"The active staff thread keeps its failed reply");
  assert.ok(await send.isEnabled());
  assert.ok(await thread.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  const stores=await page.evaluate(()=>[...Object.values(sessionStorage),...Object.values(localStorage)].join(" "));
  assert.ok(stores.includes(privateDraft));
  assert.ok(!stores.includes(a) && !stores.includes(b),"Staff replies stay out of personal draft storage");
  if(proof)await page.screenshot({path:join(proof,"inbox-staff-retry-"+width+".png")});

  await send.click();
  await thread.getByRole("log").getByText(b,{exact:true}).waitFor();
  await thread.locator("textarea:enabled").waitFor();
  assert.equal(await editor.inputValue(),"");
  assert.deepEqual(sends,[{path:pathA+"/reply",body:a},{path:pathB+"/reply",body:b},{path:pathB+"/reply",body:b}]);
  await back.click();
  await button(/^Personal$/i).click();
  await button(/^Drafts/i).click();
  const drafts=inbox.locator('[data-inbox="R1"]');
  await drafts.getByRole("button",{name:/^Resume$/i}).click();
  assert.equal(await editor.inputValue(),privateDraft);
});
