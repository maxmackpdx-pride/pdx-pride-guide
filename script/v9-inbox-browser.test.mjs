// The UI talks to deterministic API responses for pending, retry and receipt
// states. server/inboxDelivery.test.ts exercises real persistence and failures.
import test from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {chromium} from "playwright";
import {isolateMobilePreview} from "./isolate-mobile-preview.mjs";

const baseURL=process.env.ZAYLIST_LOCAL_PREVIEW, output=process.env.V9_SCREENSHOTS;
const member={id:912,username:"member",displayName:"Jordan",email:"member@demo.invalid",
  accountStatus:"active",avatarChoice:1,communityStandardsAgreedAt:"2026-12-01T00:00:00Z",
  communityStandardsVersion:"2026-07-15",isAdmin:false,isPrimaryOwner:false};
const message={id:14,threadId:"from-sam",fromUserId:901,toUserId:912,contextType:"THREAD",
  from_username:"sam",from_display_name:"Sam",subject:"Pickup time",body:"Can we review the pickup time?",isRead:true};
const work={key:"application-14",title:"Review manager application",target:"applications",
  focus:"application-14",lane:"answer",at:"2030-05-18T18:30:00Z",read:true};
const pickupAt=Date.parse("2030-05-19T03:20:00Z"), proposedAt=pickupAt+300000;
const dinner={placeId:9,name:"Sidecar",startsAt:Date.parse("2030-05-19T01:30:00Z"),partySize:3,revision:1,notifyFailed:false};
const plan={id:"aabb0011-0000-4000-8000-000000000001",name:"Saturday night",startsAt:pickupAt,city:"Portland",
  creator:{id:913,name:"Lee"},invited:false,privateStops:[],members:[],poll:{closed:false,pick:null,
    myVote:null,needsAnswer:false,closesAt:pickupAt-12000000,choices:[]}};
for (const width of [320,402]) test("Inbox decisions, requests, draft recovery and delivery at "+width,{
  timeout:160000,skip:(!baseURL || process.env.LOCAL_PREVIEW!=="1") && "Only for the local preview",
},async t=>{
  assert.match(baseURL,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args:["--disable-webgl","--disable-background-networking"]});
  const page=await browser.newPage({baseURL,viewport:{width,height:874},isMobile:true,hasTouch:true,serviceWorkers:"block",
    timezoneId:"America/Los_Angeles",reducedMotion:"reduce"});
  await isolateMobilePreview(page);
  page.setDefaultTimeout(20000);
  const errors=[], decisions=[], sends=[];
  let delivery=false, retries=0, manager=true;
  const ride={id:"seat-4",version:3,offerId:1,eventId:7,day:"2030-05-18",title:"Phase",peer:"Sam",
    driver:false,pickupAt,reminderAt:pickupAt-600000,proposedAt,eventStartsAt:pickupAt+2400000,decision:null};
  const threads=[message];
  let releaseInbox;
  const gate=new Promise(resolve=>{releaseInbox=resolve;});
  let mailbox="offline";
  t.after(async()=>{
    if(!t.passed){
      t.diagnostic((await page.locator("body").innerText()).slice(-840));
      if(output)await page.screenshot({path:join(output,"inbox-failed-"+width+".png")});
    }
    await browser.close();
    assert.deepEqual(errors,[]);
  });
  page.on("pageerror",err=>errors.push(err.message));
  await page.addInitScript(()=>{for(const key of ["welcome","skip"])localStorage.setItem("zaylist:whats-new:2.0:912:"+key,"1");});
  await page.route("**/api/**",async route=>{
    const r=route.request(),path=new URL(r.url()).pathname;
    if(r.method()!=="GET"){
      if(path==="/api/ridez/pickups/seat-4"){
        const {action,version}=r.postDataJSON();
        assert.equal(version,3);decisions.push(action);
        if(action==="accept"){ride.pickupAt=proposedAt;ride.reminderAt=proposedAt-600000;}
        ride.version++;ride.proposedAt=null;ride.decision=action==="accept"?"accepted":"kept";delivery=true;
        return route.fulfill({json:{deliveryPending:true}});
      }
      if(path==="/api/inbox/delivery/out1/retry"){
        retries++;
        if(retries===1)return route.fulfill({status:503,json:{error:"Update unavailable"}});
        delivery=false;
      }
      if(path==="/api/messages/thread/from-sam/reply"){
        const {body,requestId}=r.postDataJSON();
        sends.push(requestId);
        if(sends.length===1)return route.fulfill({status:503,json:{error:"Try again"}});
        const sent={...message,id:18,fromUserId:member.id,toUserId:901,body};
        threads.push(sent);
        return route.fulfill({json:sent});
      }
      if(path==="/api/hub/work-inbox/open"){
        assert.equal(r.postDataJSON().key,work.key);
        manager=false;
        return route.fulfill({status:404,json:{error:"Another owner completed this request."}});
      }
      return route.fulfill({json:{ok:true}});
    }
    if(path==="/api/messages/inbox"){
      await gate;
      if(mailbox==="offline")return route.fulfill({status:503,json:{error:"Try again"}});
      if(mailbox==="empty")return route.fulfill({json:[]});
    }
    const fixture={
      "/api/auth/session":member,"/api/home/stats":{},"/api/hub/feed":{items:[],nextCursor:null},
      "/api/hub/workspace":{events:[],venues:[],personal:{}},"/api/hub/deck":{events:[],places:[]},
      "/api/me/zaylist":{entries:[]},"/api/messages/unread-count":{count:0},
      "/api/messages/inbox":[message,{...message,id:16,threadId:"from-lee",fromUserId:913,from_username:"lee",
        from_display_name:"Lee",body:"Which show are we going to?"}],
      "/api/messages/thread/from-sam":{messages:threads,reveal:null},
      "/api/afterz/gatherings":[{id:"request-1",title:"After the show",role:"pending",closesAt:pickupAt}],
      "/api/hub/work-inbox":{items:manager?[work]:[]},
      "/api/inbox/delivery":{items:delivery?[{id:"out1",title:"Pickup update"}]:[]},
      "/api/ridez/pickups":[ride,{...ride,driver:true,id:"seat-5",peer:"Lee",title:"Friday dinner",proposedAt}],
      "/api/friend-plans":[{...plan,dinner,privateStops:[{at:pickupAt,label:"Private stop"}]},
        {...plan,id:"p3",name:"Sunday supper",invited:true,poll:null,startsAt:pickupAt+86400000,
          dinner:{...dinner,name:"Juniper",placeId:23,startsAt:dinner.startsAt+86400000}},
        {...plan,id:"p2",name:"Friday dinner",
        creator:member,members:[member,{id:913},{id:914}].map(m=>({...m,status:"joined"})),
        poll:{...plan.poll,closed:true,myVote:34,choices:[{eventId:34,votes:3}]}}],
      "/api/chats/mine":[{kind:"COMMUNITY",id:"pups",title:"Portland Pups",state:"OPEN",unreadCount:1}],
    };
    await route.fulfill({json:fixture[path]??[]});
  });
  const inbox=page.locator(".b-inbox");
  const tab=name=>inbox.getByRole("tab",{name,exact:true});
  const btn=name=>inbox.getByRole("button",{name});
  const screen=id=>inbox.locator('[data-inbox="'+id+'"]');
  async function shot(id,scope=screen(id)){
    await scope.waitFor();await page.evaluate(()=>document.fonts.ready);
    assert.ok(await scope.evaluate(el=>el.scrollWidth<=el.clientWidth+1),id+" width");
    if(output)await page.screenshot({path:join(output,"inbox-"+id+"-"+width+".png")});
  }
  await page.goto("/b?drawer=hub",{waitUntil:"domcontentloaded"});
  await page.locator(".mobile-lip").getByRole("button",{name:/^Inbox/i}).click();
  await tab("Messages").click();
  await inbox.getByText("Loading conversations…").waitFor();
  await shot("loading",screen("U81"));
  releaseInbox();
  await inbox.getByText(/Conversations unavailable/i).waitFor();
  await shot("error",screen("U81"));
  mailbox="empty";
  await screen("U81").getByRole("button",{name:"Retry",exact:true}).click();
  await inbox.getByText("No direct messages yet.").waitFor();
  await shot("empty",screen("U81"));
  mailbox="online";
  await page.reload({waitUntil:"domcontentloaded"});
  if(!await inbox.isVisible())await page.locator(".mobile-lip").getByRole("button",{name:/^Inbox/i}).click();
  await tab("Needs your answer").click();
  await btn(/Open ballot/i).waitFor();
  const ballot=btn(/Saturday night/i), invitation=btn(/Sunday supper/i);
  assert.equal(await ballot.count(),1);
  assert.equal(await invitation.count(),1);
  assert.match(await ballot.innerText(),/Vote by May 18 · 5:00\sPM\s+Dinner at Sidecar · May 18 · 6:30\sPM PT/i);
  assert.match(await invitation.innerText(),/Invitation from Lee\s+Dinner at Juniper · May 19 · 6:30\sPM PT/i);
  assert.doesNotMatch(await invitation.innerText(),/ballot|vote by|private stop/i);
  assert.doesNotMatch(await ballot.innerText(),/private stop|invitation from/i);
  await shot("U9");
  await invitation.scrollIntoViewIfNeeded();
  await shot("W339",invitation);
  await tab("Your asks").click();
  await btn(/Review request/i).waitFor();
  assert.equal(await btn(/Open decision/i).count(),0);
  await inbox.getByText("3 of 3 voted",{exact:true}).waitFor();
  await shot("U80");
  await btn(/View proposal/i).click();
  await inbox.getByText("Waiting for a reply",{exact:true}).waitFor();
  assert.equal(await btn(/^(Keep|Accept) /i).count(),0);
  await shot("driver",screen("U80"));
  await btn(/^Back to inbox$/i).click();
  await tab("Needs your answer").click();
  await tab("Notifications").click();
  await tab("Chats").click();
  await tab("Needs your answer").click();
  await shot("B16");
  await btn(/Open decision/i).click();
  await shot("B18");
  await btn(/Review application/i).click();
  await screen("B18").waitFor({state:"detached"});
  await shot("stale",screen("U9"));
  await btn(/^Back to inbox$/i).click();
  assert.equal(await btn(/Open decision/i).count(),0);
  await btn(/Review pickup/i).click();
  await shot("U19");
  assert.match(await screen("U19").innerText(),/8:15/);
  const accept=width===402;
  await btn(accept?/^Accept 8:25/i:/^Keep 8:20/i).click();
  await inbox.getByText(accept?"Pickup updated":"Original pickup kept",{exact:true}).waitFor();
  await shot("confirmed",screen("U9"));
  await btn(/Review delivery/i).click();
  await shot("IN1");
  await btn(/Retry delivery/i).click();
  await screen("IN1").getByRole("alert").waitFor();
  await btn(/Retry delivery/i).click();
  await screen("IN1").getByText("Update sent").waitFor();
  await shot("sent",screen("IN1"));
  assert.equal(retries,2);
  assert.deepEqual(decisions,[accept?"accept":"keep"]);
  await btn(/Back to messages/i).click();
  await btn(/Can we review the pickup time/i).waitFor();
  await shot("U81");
  await btn(/Can we review the pickup time/i).click();
  const draft="Can we meet by the front doors?";
  const body=page.getByLabel("Write a reply");
  await body.fill(draft);
  await btn(/Back to inbox/i).click();
  await btn(/^Drafts/i).click();
  await btn(/^Resume$/i).waitFor();
  await shot("R1");
  assert.doesNotMatch(await screen("R1").innerText(),/front doors/);
  assert.match(await screen("R1").innerText(),/Sam/i);
  await btn(/^Resume$/i).click();
  await body.waitFor();
  assert.equal(await body.inputValue(),draft);
  await shot("thread");
  assert.ok(await body.evaluate(el=>el.scrollHeight<=el.clientHeight+1),"resumed text fits");
  await btn(/^Send$/i).click();
  await btn(/^Retry send$/i).waitFor();
  await btn(/^Retry send$/i).click();
  await inbox.getByText(draft,{exact:true}).waitFor();
  assert.equal(sends.length,2);assert.ok(sends[0]);assert.equal(sends[0],sends[1]);
});
