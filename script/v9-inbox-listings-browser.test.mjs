// Use the real Inbox and native listing composers with synthetic API projections.
// No message, application or request may leave the browser when a draft resumes.
import test from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {chromium} from "playwright";
import {isolateMobilePreview} from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW, output = process.env.V9_SCREENSHOTS;
test("Inbox R1 restores the right Glitz, Gigz and Haüz drafts without sending at 402", {
  timeout:240000, skip:(!baseURL || process.env.LOCAL_PREVIEW!=="1") && "Only for the local preview",
}, async t => {
  assert.match(baseURL,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args:["--disable-webgl","--disable-background-networking"]});
  const page = await browser.newPage({baseURL,viewport:{width:402,height:874},isMobile:true,hasTouch:true,
    timezoneId:"America/Los_Angeles",serviceWorkers:"block",reducedMotion:"reduce"});
  await isolateMobilePreview(page);
  page.setDefaultTimeout(30000);
  const errors = [], writes = [];
  t.after(async()=>{
    if (!t.passed) {
      t.diagnostic(page.url()+" "+(await page.locator("body").innerText()).slice(-900));
      if (output) await page.screenshot({path:join(output,"inbox-R1-listings-failed-402.png")});
    }
    await browser.close();
    assert.deepEqual(errors,[]);
    assert.deepEqual(writes,[]);
  });
  page.on("pageerror",err=>errors.push(err.message));
  const member = {id:912,username:"member",displayName:"Jordan",email:"member@demo.invalid",accountStatus:"active",
    avatarChoice:1,communityStandardsAgreedAt:"2026-12-01T00:00:00Z",communityStandardsVersion:"2026-07-15",
    isAdmin:false,isPrimaryOwner:false};
  const base = {id:4,createdAt:"2026-12-22T20:00:00Z",status:"ACTIVE",tags:[]};
  const sell = {...base,userId:51,title:"Walnut stools",username:"mthood",photoUrls:[],description:"Pair of walnut stools",
    category:"Furniture",condition:"Good",priceCents:4600,neighborhood:"Kerns",negotiable:true,pickupPreference:"Local pickup"};
  const gig = {...base,userId:52,title:"Opening DJ",username:"phase",name:"Phase",postType:"POSTING_GIG",
    compensation:"$350 flat",status:"LIVE",description:"Saturday opening set",location:"Portland"};
  const room = {...base,type:"OFFERING",headline:"Eastbank Lofts",displayName:"Eastbank Lofts",body:"Room near the river",
    rent:"$890",areas:["Kerns"],household:[],openSlots:1,photos:[],author:{userId:53,displayName:"Lee",username:"lee"}};
  await page.addInitScript(()=>{
    for (const key of ["welcome","skip"]) localStorage.setItem("zaylist:whats-new:2.0:912:"+key,"1");
  });
  await page.route("**/api/**",route=>{
    const req=route.request(), path=new URL(req.url()).pathname;
    if (req.method()!=="GET") {
      if (/^\/api\/(gifting|sellz|gigs|housing|messages)\//.test(path)) writes.push(path);
      return route.fulfill({json:{ok:true}});
    }
    const fixture={
      "/api/auth/session":member,"/api/home/stats":{},"/api/hub/feed":{items:[],nextCursor:null},
      "/api/hub/workspace":{events:[],venues:[],personal:{}},"/api/hub/deck":{events:[],places:[]},
      "/api/me/zaylist":{entries:[]},"/api/messages/unread-count":{count:0},
      "/api/hub/work-inbox":{items:[]},"/api/inbox/delivery":{items:[]},
      "/api/sellz":[sell],"/api/sellz/4":sell,"/api/gigs":[gig],"/api/gigs/4":gig,
      "/api/housing":{posts:[room]},"/api/housing/4":room,
    };
    return route.fulfill({json:fixture[path] ?? []});
  });
  const visit=path=>page.goto(path,{waitUntil:"domcontentloaded"});
  const inbox=page.locator(".b-inbox");
  const list=inbox.locator('[data-inbox="R1"]');
  const composer=name=>page.locator('[data-inbox-listing="'+name+':4"]');
  async function drafts() {
    await page.locator(".mobile-lip").getByRole("button",{name:/^Inbox/i}).click();
    await inbox.getByRole("tab",{name:"Messages",exact:true}).click();
    await inbox.getByRole("button",{name:/^Drafts/i}).click();
    await list.waitFor();
    assert.equal(await list.locator("li").count(),3);
    assert.ok(!(await list.innerText()).includes("Friday"));
  }
  const steps = [
    ["sellz","glitz","mthood","Can I pick both up on Friday?"],
    ["gigz","gigz","phase","I can bring decks on Friday."],
    ["housing","houz","lee","Could I tour the room on Friday?"],
  ];
  const href=(board,drawer)=>"/b?drawer="+drawer+"&board="+board+"&post="+board+"%3A4&listing=1";
  for(const [board,drawer,,text] of steps) {
    await visit(href(board,drawer));
    const form=composer(board);
    if (board==="gigz") {
      await form.locator("summary").click();
      await form.getByRole("button",{name:/^Quote$/i}).click();
      await form.locator("[name=fee]").fill("$350 flat");
    }
    await form.locator("textarea").fill(text);
  }
  await visit("/b?drawer=hub");
  for(const [board,drawer,handle,text] of steps) {
    await drafts();
    if(output && board==="sellz") {
      await page.evaluate(()=>document.fonts.ready);
      assert.ok(await list.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await page.screenshot({path:join(output,"inbox-R1-listings-402.png")});
    }
    const row=list.locator("li").filter({hasText:"@"+handle});
    await row.getByRole("button",{name:/^Resume$/i}).click();
    const form=composer(board);
    await form.locator("textarea").waitFor();
    assert.equal(new URL(page.url()).searchParams.get("drawer"),drawer);
    assert.equal(await form.locator("textarea").inputValue(),text);
    if(board==="gigz"){
      assert.equal(await form.locator("[name=fee]").inputValue(),"$350 flat");
      assert.equal(await form.getByRole("button",{name:/^Quote$/i}).getAttribute("aria-pressed"),"true");
    }
    assert.ok(!page.url().includes("Friday"));
  }
  // A stale deep link cannot pass the saved note on to a different recipient.
  sell.userId=99; sell.username="another";
  await visit(href("sellz","glitz"));
  const note=composer("sellz").locator("textarea");
  await note.waitFor();
  assert.equal(await note.inputValue(),"");
  // Changing the viewer cannot reveal the original viewer's R1 drafts.
  member.id=913;
  await visit(href("housing","houz"));
  await composer("housing").locator("textarea").waitFor();
  assert.equal(await composer("housing").locator("textarea").inputValue(),"");
});
