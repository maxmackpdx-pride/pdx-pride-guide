import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";

// Keep all documents and chunks on the built Express server. Only API fixtures
// are intercepted, including read receipts. No user accounts or messages needed.
const base = process.env.ZAYLIST_LOCAL_PREVIEW;
const member = {id:912, username:"inbox-test", displayName:"Inbox Test", email:"member@example.invalid",
  accountStatus:"active", avatarChoice:1, communityStandardsAgreedAt:"2026-12-01T00:00:00Z",
  communityStandardsVersion:"2026-07-15", isAdmin:false, isPrimaryOwner:false};
const received = {id:14, threadId:"venue & chat", fromUserId:901, toUserId:912, contextType:"THREAD",
  from_username:"casey", from_display_name:"Casey", subject:"Meeting", body:"Meet at six?", isRead:false};
const sent = {id:15, threadId:received.threadId, fromUserId:912, toUserId:901, contextType:"THREAD",
  to_username:"casey", to_display_name:"Casey", subject:"Meeting", body:"See you downstairs."};
const archived = {...received, id:16, threadId:"not-visible", isRead:true, contextType:"ZAYDARK",
  body:"Concealed message", from_display_name:"Concealed name"};
const group = {kind:"COMMUNITY", id:"night-shift", title:"Night Shift", state:"OPEN", unreadCount:3};
const event = {kind:"EVENT", id:42, title:"Early doors", state:"OPEN", closesAt:"2035-05-12T23:00:00Z"};
const card = {id:"88", href:"/directory/88", title:"Venue activity", unreadCount:5};

test("Demo B member Inbox keeps DMs and joined groups searchable, Hub activity stays in Updates", {
  skip: !base && "Set ZAYLIST_LOCAL_PREVIEW to a built Express server",
  timeout: 90_000,
}, async t => {
  assert.ok(["127.0.0.1","localhost"].includes(new URL(base).hostname));
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined});
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport:{width:Number(process.env.PHONE_WIDTH) || 390,height:844}, hasTouch:true,
    isMobile:true, reducedMotion:"reduce", serviceWorkers:"block",
  });
  await isolateMobilePreview(page);
  page.setDefaultTimeout(12_000);
  const errors = [], reads = [], requests = [];
  const liveReply = {...received,id:17,body:"I’m at the door now."};
  let liveMessages = [received,sent];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    for(const key of ["welcome", "skip"]) localStorage.setItem("zaylist:whats-new:2.0:912:"+key,"1");
  });
  await page.route("**/api/**", async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    requests.push(path);
    if(request.method() !== "GET") {
      if(request.method() === "PUT" && path.endsWith("/read")) reads.push(path);
      return route.fulfill({json:{ok:true}});
    }
    const responses = {
      "/api/auth/session":member,
      "/api/home/stats":{eventCount:2,placesCount:3,newUsers90Days:1},
      "/api/hub/workspace":{events:[],venues:[],personal:{}},
      "/api/me/zaylist":{entries:[]},
      "/api/hub/work-inbox":{items:[]},
      "/api/inbox/delivery":{items:[]},
      "/api/hub/feed":{items:[],nextCursor:null},
      "/api/hub/feed/post-options":{canPost:false},
      "/api/hub/deck":{events:[],places:[]},
      "/api/ads/serve":{ads:[]},
      "/api/messages/unread-count":{count:reads.includes("/api/messages/14/read") ? 0 : 1},
      "/api/messages/inbox":[{...received,isRead:reads.includes("/api/messages/14/read")},archived],
      "/api/messages/sent":[sent],
      "/api/messages/archive":[archived.threadId],
      ["/api/messages/thread/"+encodeURIComponent(received.threadId)]:{messages:liveMessages,reveal:null},
      "/api/chats/mine":[group,event],
      "/api/afterz/gatherings":[{id:"private",title:"Invitation pending",role:"pending",closesAt:Date.now()+100000}],
      "/api/communities/night-shift/chat":{messages:[{id:8,displayName:"Member",body:"Room update"}],mode:"news",canPost:false},
      "/api/me/report-receipts":[],
      "/api/card-notifications":{outzide:[],placez:[card],scenez:[group],scenezBoards:[]},
    };
    if (path.startsWith("/api/messages/thread/") && !(path in responses))
      return route.fulfill({status:404,json:{error:"Thread not found"}});
    return route.fulfill({json:responses[path] ?? []});
  });
  const open = async path => {
    const response = await page.goto(new URL(path,base).href,{waitUntil:"domcontentloaded"});
    assert.equal(response.status(),200);
  };
  const inbox = page.locator(".b-inbox--world");
  const button = (label) => inbox.getByRole("button",{name:label});
  const back = button("Back to inbox");
  await open("/b/?drawer=hub");
  await page.locator(".mobile-lip").getByRole("button",{name:"Inbox, 1 unread"}).tap();
  await button(/Night Shift/).waitFor();
  await button(/See you downstairs/).waitFor();
  const direct = button(/See you downstairs/);
  assert.equal(await direct.locator("strong").textContent(),"Casey");
  assert.equal(await direct.locator("strong").innerText(),"CASEY");
  assert.equal(await inbox.locator(".wi-conversations .wi-row").count(),1);
  assert.equal(await inbox.locator(".wi-count").allTextContents().then(counts => counts.join()),"3");
  assert.equal(await inbox.getByText("Invitation pending").count(),0);
  assert.equal(await inbox.getByText(/^(Admin|Owner)$/).count(),0);
  await button(/Search & filter/).tap();
  const search = inbox.getByRole("searchbox",{name:"Search conversations"});
  await search.fill("night shift");
  await button(/Night Shift/).tap();
  await inbox.getByText("Room update").waitFor();
  await inbox.getByText(group.title,{exact:true}).waitFor();
  await button("Mute notifications").waitFor();
  assert.equal(await inbox.getByRole("textbox",{name:"Message",exact:true}).count(),0);
  await back.tap();
  assert.equal(await search.inputValue(),"night shift");
  await search.fill("");
  await button(/^Received/).tap();
  await button(/Meet at six/).waitFor();
  assert.equal(await button(/Night Shift/).count(),0);
  await button(/^Archived/).tap();
  await button(/Private message/).waitFor();
  assert.equal(await inbox.getByText(/Concealed/i).count(),0);
  await search.fill("concealed");
  assert.equal(await button(/Private message/).count(),0);
  await button(/^Sent/).tap();
  await search.fill("downstairs");
  await button(/See you downstairs/).tap();
  await inbox.getByText("Meet at six?").waitFor();
  await back.tap();
  await inbox.getByRole("tab",{name:"Notifications"}).tap();
  await inbox.locator(".wi-alerts").waitFor();
  assert.equal(await inbox.getByText(card.title).count(),0);
  assert.ok(!requests.includes("/api/card-notifications"),"Inbox must not load Hub notifications");
  await inbox.getByRole("link",{name:/Hub updates/}).tap();
  await page.locator('.hb-links button[aria-pressed=true]').filter({hasText:/updates/i}).waitFor();
  assert.equal(await page.locator(".hb-tabs").count(),1);
  const updates = page.getByRole("region",{name:"New card activity"});
  await updates.getByText(card.title).waitFor();
  await updates.getByText(group.title).tap();
  await inbox.getByText("Room update").waitFor();
  await button("Close inbox").tap();
  await updates.getByText(card.title).waitFor();
  await page.goBack();
  await page.locator('.hb-tabs button[aria-pressed=true]').filter({hasText:/Hub/i}).waitFor();
  await page.locator(".mobile-lip").getByRole("button",{name:/^Inbox/}).tap();
  await button(/Night Shift/).waitFor();
  assert.equal(await inbox.count(),1);
  await button("Close inbox").tap();
  await page.locator(".hb-links").getByRole("button",{name:/^(New )?updates$/i}).tap();
  await updates.getByText(card.title).waitFor();
  await open("/inbox?thread="+encodeURIComponent(received.threadId));
  await inbox.getByText("Meet at six?").waitFor();
  liveMessages = [...liveMessages,liveReply];
  await inbox.getByText(liveReply.body,{exact:true}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get("thread"),received.threadId);
  assert.equal((await page.reload({waitUntil:"domcontentloaded"})).status(),200);
  await inbox.getByText("Meet at six?").waitFor();
  await back.tap();
  await button(/Night Shift/).waitFor();
  await open("/inbox?thread=not-visible");
  await inbox.getByRole("alert").filter({hasText:/conversation.*unavailable/i}).waitFor();
  assert.equal(await inbox.locator(".inbox-exp-composer").count(),0);
  assert.equal(await inbox.getByText(/Concealed/i).count(),0);
  await back.tap();
  await button(/Night Shift/).waitFor();
  assert.deepEqual(errors,[]);
  assert.ok(reads.includes("/api/messages/14/read"));
  assert.ok(!requests.some(path => path.startsWith("/api/admin/")));
});

test("Hub work opens the right tool for each assignment and Back restores the selected event", {
  skip: !base && "Set ZAYLIST_LOCAL_PREVIEW to a built Express server", timeout: 90_000,
}, async t => {
  assert.ok(["127.0.0.1","localhost"].includes(new URL(base).hostname));
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined});
  t.after(() => browser.close());
  const page = await browser.newPage({baseURL:base, viewport:{width:390,height:844}, hasTouch:true,
    isMobile:true, reducedMotion:"reduce", serviceWorkers:"block"});
  await isolateMobilePreview(page);
  await page.addInitScript(() => {
    for (const key of ["welcome", "skip"]) localStorage.setItem("zaylist:whats-new:2.0:912:"+key,"1");
  });
  const assignments = [
    {id:187, title:"Assignment 1", canManageTeam:true, canManageList:true},
    {id:213, title:"Assignment 2", canManageTeam:false, canManageList:false},
  ];
  const responses = {
    "/api/auth/session": {...member, promoterStatus:"approved"},
    "/api/home/stats": {eventCount:2, placesCount:3, newUsers90Days:1},
    "/api/hub/workspace": {events:assignments, venues:[], personal:{}},
    "/api/hub/push": {allowed:false},
    "/api/hub/feed": {items:[], nextCursor:null},
    "/api/hub/deck": {events:[], places:[]},
    "/api/card-notifications": {outzide:[],placez:[],scenez:[]},
    "/api/me/zaylist": {entries:[]},
  };
  await page.route("**/api/**", route =>
    route.fulfill({json:responses[new URL(route.request().url()).pathname] ?? []}));
  await page.goto("/b?drawer=hub&tab=work",{waitUntil:"domcontentloaded"});
  const selection = page.getByRole("combobox",{name:"Event",exact:true});
  for (const [name,id] of [["Team & door tools","187"],["Door & bar","213"]]) {
    await selection.selectOption(id);
    await page.getByRole("link",{name,exact:true}).tap();
    const back = page.getByRole("button",{name:"Back to Work"});
    await back.waitFor();
    assert.equal(new URL(page.url()).searchParams.get("event"),id);
    assert.equal(await page.locator(".hw-header,.hw-tabs,.hub-v2-drawer,nav.z-mobile-dock,header.site-header").count(),0);
    await page.getByText("Event Mode",{exact:true}).first().waitFor();
    await back.tap();
    assert.equal(await selection.inputValue(),id);
  }
  await page.goto("/hub?tab=work&event=8821&tool=team",{waitUntil:"domcontentloaded"});
  await page.getByText("This assignment is unavailable.",{exact:true}).waitFor();
  assert.equal(await page.getByText("Event Mode",{exact:true}).count(),0);
});

test("Demo B mobile Inbox opens, answers and revisits a cohost invite in the existing drawer", {
  skip: !base && "Set ZAYLIST_LOCAL_PREVIEW to a built Express server",
  timeout: 90_000,
}, async t => {
  assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname));
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined});
  t.after(() => browser.close());
  const page = await browser.newPage({
    baseURL:base, viewport:{width:Number(process.env.PHONE_WIDTH) || 390,height:844},
    hasTouch:true, isMobile:true, reducedMotion:"reduce", serviceWorkers:"block",
  });
  await isolateMobilePreview(page);
  await page.addInitScript(() => {
    for (const key of ["welcome", "skip"]) localStorage.setItem("zaylist:whats-new:2.0:912:"+key,"1");
  });

  const eventId = 42;
  const title = "Early doors";
  const thread = "cohost-invite-42-u912";
  const path = "/api/hub/workspace/cohost-invites/42";
  const message = {...received, id:18, threadId:thread, contextType:"EVENT_HOST", contextId:eventId,
    contextLabel:title, subject:"Cohost invite · Early doors", body:"Casey asked you to cohost Early doors."};
  let status = "pending";
  let session = member;
  const answers = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/**", async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() === "POST" && [path+"/accept",path+"/decline"].includes(pathname)) {
      answers.push(pathname);
      if (answers.length === 1) return route.fulfill({status:503,json:{error:"Please try again."}});
      status = pathname.endsWith("/accept") ? "accepted" : "declined";
      return route.fulfill({json:{status}});
    }
    if (request.method() !== "GET") return route.fulfill({json:{ok:true}});
    if (pathname === "/api/auth/session" && !session) return route.fulfill({status:401,json:{error:"Sign in"}});
    const responses = {
      "/api/auth/session":session,
      "/api/home/stats":{eventCount:2,placesCount:3,newUsers90Days:1},
      "/api/hub/workspace":{events:[],venues:[],personal:{}},
      "/api/me/zaylist":{entries:[]},
      "/api/hub/work-inbox":{items:[]},
      "/api/inbox/delivery":{items:[]},
      "/api/hub/feed":{items:[],nextCursor:null},
      "/api/hub/deck":{events:[],places:[]},
      "/api/messages/unread-count":{count:1},
      "/api/messages/inbox":[message,received],
      ["/api/messages/thread/"+thread]:{messages:[message],reveal:null},
      [path]:{eventId,eventTitle:title,dateStart:"2035-05-12T23:00:00Z",venueName:"Eastbank Hall",status,invitedBy:"Casey"},
    };
    return route.fulfill({json:responses[pathname] ?? []});
  });

  await page.goto("/b/?drawer=hub",{waitUntil:"domcontentloaded"});
  const inbox = page.locator(".b-inbox--world");
  await page.locator(".mobile-lip").getByRole("button",{name:/^Inbox/}).tap();
  await inbox.getByRole("button",{name:/Casey asked you to cohost/}).tap();
  const panel = inbox.getByRole("region",{name:"Cohost invitation"});
  await panel.getByText(/Eastbank Hall.*Casey/).waitFor();
  const accept = panel.getByRole("button",{name:"Accept",exact:true});
  await panel.getByRole("button",{name:"Decline",exact:true}).waitFor();
  if (process.env.COHOST_INBOX_SCREENSHOT) await page.screenshot({path:process.env.COHOST_INBOX_SCREENSHOT});
  await accept.tap();
  await panel.getByRole("alert").filter({hasText:"Please try again."}).waitFor();
  await accept.tap();
  await panel.getByRole("status").filter({hasText:/You're a cohost/}).waitFor();
  assert.equal(await accept.count(),0);
  await inbox.getByRole("button",{name:"Back to inbox"}).tap();
  await inbox.getByRole("button",{name:/Meet at six/}).waitFor();
  await inbox.getByRole("button",{name:"Close inbox"}).tap();
  await page.locator(".hb-tabs").waitFor();

  await page.goto("/inbox?thread="+thread,{waitUntil:"domcontentloaded"});
  await panel.getByRole("status").filter({hasText:/You're a cohost/}).waitFor();
  status = "pending";
  await page.reload({waitUntil:"domcontentloaded"});
  await panel.getByRole("button",{name:"Decline",exact:true}).tap();
  await panel.getByRole("status").filter({hasText:"You declined this invite."}).waitFor();
  assert.deepEqual(answers,[path+"/accept",path+"/accept",path+"/decline"]);

  session = null;
  await page.reload({waitUntil:"domcontentloaded"});
  await inbox.getByText("Sign in to open chats.").waitFor();
  assert.equal(await panel.count(),0);
  assert.deepEqual(errors,[]);
});
