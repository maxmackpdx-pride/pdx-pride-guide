import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;

test("ZayDark has an in-drawer City Chat tab, Swipez and private Nights without a front Needz row", {
  skip: !baseURL && "Use a local built Express server", timeout: 100_000,
}, async t => {
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname));
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    serviceWorkers: "block", reducedMotion: "reduce",
  });
  await isolateMobilePreview(page);
  page.setDefaultTimeout(16_000);
  const errors = [], requests = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", req => requests.push(new URL(req.url()).pathname));
  for (const width of [390, 320]) {
    await page.setViewportSize({width, height: 844});
    const response=await page.goto(width===390?"/zaydark":"/b?drawer=zaydark",{waitUntil:"domcontentloaded"});
    assert.equal(response.status(),200);
    const drawer=page.locator('#home-drawer:not([inert]) .b-night[data-night="zaydark"]');
    const tabs=drawer.getByRole("navigation",{name:"ZayDark"});
    await tabs.getByRole("button",{name:/^Swipez$/i,pressed:true}).waitFor();
    const location=page.url();
    assert.equal(await drawer.getByRole("link",{name:/Needz/i}).count(),0);
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await tabs.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"All ZayDark tabs fit at "+width);
    await tabs.getByRole("button",{name:/^City Chat$/i}).tap();
    await drawer.getByText(/Your display name appears on every message/).waitFor();
    assert.equal(page.url(),location);
    await tabs.getByRole("button",{name:/^Nights$/i}).tap();
    await drawer.getByText(/Enter ZayDark to invite a cohost/).waitFor();
    assert.equal(await drawer.locator('a[href*="afterz"]').count(),0);
    assert.equal(page.url(),location);
    await tabs.getByRole("button",{name:/^Swipez$/i}).tap();
    await drawer.getByRole("heading",{name:/Portland Live/i}).waitFor();
    assert.equal(await page.locator("header.site-header, nav.z-mobile-dock, .production-chrome").count(),0);
  }
  assert.equal(requests.some(path=>/^\/api\/maps\/v1\/zaydark\/(live|city-chat|parties)/.test(path)),false);
  assert.deepEqual(errors,[]);
});

test("ZayDark member can claim a City seat, host in Nights and accept a cohost invitation from another account", {
  skip: (!baseURL || process.env.ZAYLIST_DISPOSABLE_DB!=="1") && "Use a local built Express server and disposable database",
  timeout: 140_000,
}, async t => {
  assert.ok(["localhost","127.0.0.1"].includes(new URL(baseURL).hostname));
  const browser = await chromium.launch({
    executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"],
  });
  t.after(()=>browser.close());
  const errors=[];
  async function person(displayName,width) {
    const context=await browser.newContext({
      baseURL,viewport:{width,height:844},isMobile:true,hasTouch:true,
      serviceWorkers:"block",reducedMotion:"reduce",
    });
    const home=await context.request.get("/",{maxRedirects:0});
    assert.match(await home.text(),/window\.__PDX_LOCAL_PREVIEW__=1/);
    const username="qa"+crypto.randomUUID().replaceAll("-","").slice(0,12);
    const signup=await context.request.post("/api/auth/register",{maxRedirects:0,data:{
      username,displayName,email:username+"@preview.invalid",password:crypto.randomUUID(),agreedToCommunityStandards:true,
    }});
    assert.equal(signup.status(),200);
    const account=await signup.json();
    await context.addInitScript(id=>{
      for (const key of ["welcome","skip"]) localStorage.setItem("zaylist:whats-new:2.0:"+id+":"+key,"1");
    },account.id);
    const page=await context.newPage();
    await isolateMobilePreview(page);
    page.setDefaultTimeout(16_000);
    page.on("pageerror",error=>errors.push(error.message));
    const response=await page.goto("/zaydark",{waitUntil:"domcontentloaded"});
    assert.equal(response.status(),200);
    const room=page.locator('#home-drawer:not([inert]) .b-night[data-night="zaydark"]');
    const tap=name=>room.getByRole("button",{name}).tap();
    await tap(/18\+.*Enter/i);
    await room.getByRole("button",{name:/Go Live/i}).waitFor();
    return {username,page,room,tap};
  }
  const host=await person("Night Host",390);
  const other=await person("Second Host",320);
  await host.tap(/^Go Live$/i);
  await host.room.getByText(/10 of 10 swipes/).waitFor();
  await host.tap(/^City Chat$/i);
  await host.room.getByText(/room sees your messages as/).waitFor();
  await host.room.getByLabel("City chat message").fill("Hello Portland");
  await host.tap(/^Send$/i);
  await host.room.getByRole("log").getByText(/Night Host.*Hello Portland/).waitFor();
  await host.room.getByText(/4 of 4 open/).tap();
  await host.tap(/Claim a moderator spot/i);
  await host.room.getByText(/3 of 4 open/).waitFor();
  await host.tap(/^Swipez$/i);
  await host.tap(/^Go Live$/i);
  await host.room.getByText(/25 of 25 swipes/).waitFor();
  await host.tap(/^Nights$/i);
  await host.tap(/^Host a private night/i);
  await host.room.getByRole("link",{name:/^Venue · Public Eventz$/i}).waitFor();
  assert.match(await host.room.getByRole("link",{name:/^Venue · Public Eventz$/i}).getAttribute("href"),/source=zaydark/);
  await host.tap(/^Hotel$/i);
  const form=host.room.locator("form").filter({hasText:/Create private night/i});
  await form.getByLabel(/Party name/i).fill("Local private night");
  await form.getByLabel(/Neighborhood/i).selectOption({label:"Buckman"});
  const cap=form.locator('[name="maxGuests"]');
  assert.equal(await cap.getAttribute("max"),"40");
  await cap.fill("21");
  await form.getByText(/but you do you boo$/).waitFor();
  await form.getByRole("button",{name:/^Hangout$/i}).tap();
  const start=form.locator('[name="start"]');
  await start.fill(await start.getAttribute("max"));
  await form.getByLabel(/Private address/i).fill("Test studio");
  await form.getByLabel(/^Cohost/i).fill("@"+other.username);
  await form.getByRole("checkbox",{name:/Show my Zaylist display name Night Host/i}).check();
  await host.tap(/^Create private night$/i);
  await host.room.getByText(/^Cohost invite$/i).waitFor();
  assert.match(host.page.url(),/night=[0-9a-f-]{36}/);
  assert.ok(await host.room.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"no overflow at 390px");
  await host.page.reload({waitUntil:"domcontentloaded"});
  await host.room.getByText("Test studio",{exact:false}).waitFor();
  await other.tap(/^Nights$/i);
  await other.tap(/Local private night/i);
  await other.room.getByText(/As cohost/i).waitFor();
  assert.doesNotMatch(await other.room.innerText(),/Test studio/);
  await other.room.getByRole("checkbox",{name:/Show my Zaylist display name Second Host/i}).check();
  assert.ok(await other.room.getByRole("button",{name:/Accept cohost role/i}).isDisabled());
  await other.room.getByRole("checkbox",{name:/I agree to the house rules/i}).check();
  await other.tap(/Accept cohost role/i);
  await other.room.getByText(/Address and door instructions unlock/i).waitFor();
  assert.doesNotMatch(await other.room.innerText(),/Test studio/);
  assert.match(await other.room.innerText(),/Buckman/i);
  assert.ok(await other.room.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"no overflow in 320px cohost view");
  await other.tap(/Party chat in Inbox/i);
  const chat=other.page.getByTestId("inbox-zaydark-party-chat");
  await chat.getByRole("button",{name:/enter chat/i}).tap();
  await chat.getByRole("textbox",{name:/Message the group/i}).waitFor();
  await chat.getByRole("button",{name:/Report this chat/i}).waitFor();
  await chat.getByRole("link",{name:/0 going.*Open invitation/i}).waitFor();
  assert.equal(await chat.getByText(/Moderator desk/i).count(),0);
  await chat.getByRole("textbox",{name:/Message the group/i}).fill("See you there");
  await chat.getByRole("button",{name:/^Send$/i}).tap();
  await chat.getByText(/Second Host.*See you there/).waitFor();
  await host.tap(/^All chats/i);
  const inbox=host.page.locator(".b-inbox--world");
  await inbox.getByRole("button",{name:/Private night.*ZayDark/i}).tap();
  const otherChat=host.page.getByTestId("inbox-zaydark-party-chat");
  await otherChat.getByRole("button",{name:/enter chat/i}).tap();
  await otherChat.getByText(/Second Host.*See you there/).waitFor();
  assert.equal(await other.page.locator("header.site-header, nav.z-mobile-dock, .production-chrome").count(),0);
  assert.deepEqual(errors,[]);
});

test("Private ZayDark invite, request, house rules, exact room, address, share door, vault and arrival stay in the drawer", {
  skip: (!baseURL || process.env.ZAYLIST_DISPOSABLE_DB!=="1") && "Use a local built Express server and disposable database",
  timeout: 140_000,
}, async t=>{
  assert.ok(["localhost","127.0.0.1"].includes(new URL(baseURL).hostname));
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  t.after(()=>browser.close());
  const errors=[],root="/api/maps/v1/zaydark/parties";
  async function member(displayName,width){
    const context=await browser.newContext({baseURL,isMobile:true,hasTouch:true,viewport:{width,height:844},
      serviceWorkers:"block",reducedMotion:"reduce"});
    const home=await context.request.get("/",{maxRedirects:0});
    assert.match(await home.text(),/window\.__PDX_LOCAL_PREVIEW__=1/);
    const username="qa"+crypto.randomUUID().replaceAll("-","").slice(0,12);
    const post=async(path,data)=>{
      const res=await context.request.post(path,{maxRedirects:0,data,headers:{Origin:baseURL}});
      assert.equal(res.status(),200,path+" "+(await res.text()).slice(0,65));
      return res.json();
    };
    const {id}=await post("/api/auth/register",{username,displayName,email:username+"@preview.invalid",
      password:crypto.randomUUID(),agreedToCommunityStandards:true});
    await post("/api/maps/v1/zaydark/consent",{confirmed18:true});
    await context.addInitScript(id=>{
      for (const key of ["welcome","skip"]) localStorage.setItem("zaylist:whats-new:2.0:"+id+":"+key,"1");
    },id);
    const page=await context.newPage();
    page.setDefaultTimeout(18_000);
    page.on("pageerror",error=>errors.push(error.message));
    await isolateMobilePreview(page);
    const room=page.locator('#home-drawer:not([inert]) .b-night[data-night="zaydark"]');
    return {username,viewerId:id,shareName:displayName,page,room,post};
  }
  const host=await member("Host",390), guest=await member("First",320);
  const pacific=ms=>new Date(ms).toLocaleString("sv-SE",{timeZone:"America/Los_Angeles"}).slice(0,16).replace(" ","T");
  let soon=Date.now()+20*60_000;
  if (pacific(soon).slice(11,13)==="05" && pacific(soon).slice(14)>="49") soon-=12*60_000;
  const start=pacific(soon), end=pacific(soon+10*60_000);
  const {id}=await host.post(root,{requestId:crypto.randomUUID(),viewerId:host.viewerId,shareName:host.shareName,
    placeType:"house",maxGuests:1,title:"Local invitation",address:"Studio B",neighborhood:"Buckman",doorNotes:"Ring twice",
    rules:"No photos",start,end,arriveFrom:start,arriveBy:end});
  await host.post(root+"/"+id,{action:"invite",username:guest.username});
  const link="/b?drawer=zaydark&night="+id;
  const open=async(person,extra="")=>{
    const res=await person.page.goto(link+extra,{waitUntil:"domcontentloaded"});
    assert.equal(res.status(),200);
    await person.room.getByRole("heading",{name:"Local invitation"}).waitFor();
    assert.equal(await person.page.locator("header.site-header, nav.z-mobile-dock, .production-chrome").count(),0);
  };
  await open(guest);
  assert.doesNotMatch(await guest.room.innerText(),/Studio B|Ring twice/);
  const request=guest.room.getByRole("button",{name:"Request to join"});
  assert.ok(await request.isDisabled());
  await guest.room.getByRole("checkbox",{name:/house rules/i}).check();
  await guest.room.getByRole("checkbox",{name:/display name First/i}).check();
  await request.tap();
  await guest.room.getByText(/Waiting for host approval/i).waitFor();
  assert.doesNotMatch(await guest.room.innerText(),/Studio B|Ring twice/);
  await open(host);
  await host.room.getByRole("button",{name:"Approve",exact:true}).tap();
  await host.room.getByRole("heading",{name:/Guest list/i}).waitFor();
  await open(guest,"&share=1");
  await guest.room.getByText("Studio B",{exact:false}).waitFor();
  await guest.room.getByRole("button",{name:/Share for up to 1 hour/i}).waitFor();
  await guest.room.getByRole("button",{name:/Yes, I'm coming/i}).tap();
  await guest.room.getByText(/You're confirmed/i).waitFor();
  await guest.room.getByText(/Private photo vault/i).tap();
  const {default:sharp}=await import("sharp");
  const jpeg=await sharp({create:{width:48,height:32,channels:3,background:"#ffffff"}}).jpeg().toBuffer();
  await guest.room.getByLabel("Choose photo").setInputFiles({name:"sample.jpg",mimeType:"image/jpeg",buffer:jpeg});
  await guest.room.getByRole("button",{name:"Share photo"}).tap();
  await guest.room.getByAltText("Shared party photo").waitFor();
  await guest.room.getByRole("button",{name:"Remove photo"}).tap();
  await guest.room.getByAltText("Shared party photo").waitFor({state:"detached"});
  await guest.room.getByRole("button",{name:/I'm here/i}).tap();
  await guest.room.getByText(/Checked in at/i).waitFor();
  assert.equal(await guest.room.getByRole("button",{name:/Share for up to 1 hour/i}).count(),0);
  assert.ok(await guest.room.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"no overflow at 320px");
  await guest.room.getByRole("button",{name:/Back to Nights/i}).tap();
  await guest.room.getByRole("button",{name:/Host a private night/i}).waitFor();
  assert.deepEqual(errors,[]);
});
