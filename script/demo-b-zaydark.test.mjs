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
  const form=host.room.locator("form").filter({hasText:/Create private night/i});
  await form.getByLabel(/Party name/i).fill("Local private night");
  const start=form.locator('[name="start"]');
  await start.fill(await start.getAttribute("max"));
  await form.getByLabel(/Private address/i).fill("Test studio");
  await form.getByLabel(/^Cohost/i).fill("@"+other.username);
  await form.getByRole("checkbox",{name:/Show my Zaylist display name Night Host/i}).check();
  await host.tap(/^Create private night$/i);
  await host.room.getByText(/Cohost invite/i).waitFor();
  await other.tap(/^Nights$/i);
  await other.tap(/Local private night/i);
  await other.room.getByText(/As cohost/i).waitFor();
  assert.doesNotMatch(await other.room.innerText(),/Test studio/);
  await other.room.getByRole("checkbox",{name:/Show my Zaylist display name Second Host/i}).check();
  await other.tap(/Accept cohost role/i);
  await other.room.getByText("Test studio",{exact:false}).waitFor();
  assert.ok(await other.room.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"no overflow in 320px cohost view");
  await other.tap(/Party chat in Inbox/i);
  const chat=other.page.getByTestId("inbox-zaydark-party-chat");
  await chat.getByRole("button",{name:/enter chat/i}).tap();
  await chat.getByRole("textbox",{name:/Message the group/i}).waitFor();
  await chat.getByRole("button",{name:/Report/i}).waitFor();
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
