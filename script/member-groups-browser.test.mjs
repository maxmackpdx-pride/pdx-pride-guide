import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
const options = {timeout:130000, skip:!baseURL && "Requires a local disposable preview"};

async function member(browser, width) {
  assert.equal(process.env.ZAYLIST_DISPOSABLE_DB, "1");
  assert.ok(["127.0.0.1","localhost"].includes(new URL(baseURL).hostname));
  const ctx=await browser.newContext({
    baseURL, viewport:{width,height:844}, isMobile:true, hasTouch:true, reducedMotion:"reduce",
    serviceWorkers:"block",
  });
  const html=await ctx.request.get("/",{maxRedirects:0});
  assert.match(await html.text(),/window\.__PDX_LOCAL_PREVIEW__=1/);
  const username="qa"+randomUUID().replaceAll("-","").slice(0,12);
  const auth=await ctx.request.post("/api/auth/register",{maxRedirects:0,data:{
    username,displayName:"Guest "+width,email:username+"@preview.invalid",password:randomUUID(),agreedToCommunityStandards:true,
  }});
  assert.equal(auth.status(),200);
  const account=await auth.json();
  await ctx.addInitScript(id=>{
    for (const flag of ["welcome","skip"]) localStorage.setItem("zaylist:whats-new:2.0:"+id+":"+flag,"1");
  },account.id);
  const page=await ctx.newPage();
  await isolateMobilePreview(page);
  page.setDefaultTimeout(20000);
  return page;
}

async function directory(page,world) {
  const res=await page.goto("/"+world,{waitUntil:"domcontentloaded"});
  assert.equal(res.status(),200);
  const drawer=page.locator("#home-drawer");
  if (world==="zaydark") {
    await drawer.getByRole("button",{name:/18\+.*Enter/i}).tap();
    const nav=drawer.getByRole("navigation",{name:"ZayDark"});
    await nav.getByRole("button",{name:/^Groups$/i}).tap();
    assert.ok(await nav.evaluate(n=>n.scrollWidth<=n.clientWidth+1),"ZayDark tabs fit");
  } else {
    await drawer.getByRole("button",{name:/^Board$/i}).tap();
    await drawer.getByRole("button",{name:/Club chats/i}).tap();
  }
  const list=drawer.getByRole("region",{name:"Member chats"});
  await list.waitFor();
  assert.equal(await page.locator("header.site-header,nav.z-mobile-dock").count(),0);
  assert.ok(await list.evaluate(n=>n.scrollWidth<=n.clientWidth+1),"Directory fits");
  return list;
}

for (const world of ["scenez","zaydark"]) test(world+" groups open through the drawer, return to Inbox and respect founder deletion",options,async t=>{
  const browser=await chromium.launch({
    executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"],
  });
  t.after(()=>browser.close());
  const host=await member(browser,390), guest=await member(browser,320);
  const title="Walking club "+randomUUID().slice(0,8);
  const directoryHost=await directory(host,world);
  await directoryHost.getByRole("button",{name:/Create chat/i}).tap();
  await directoryHost.getByLabel("Group name").fill(title);
  await directoryHost.getByRole("button",{name:/Start chat/i}).tap();
  const chat=page=>page.getByRole("region",{name:"Member group chat"});
  const room=chat(host);
  await room.getByText(title,{exact:true}).waitFor();
  await room.getByLabel("Message",{exact:true}).fill("Welcome friends");
  await room.getByRole("button",{name:"Send",exact:true}).tap();
  await room.getByText("Welcome friends").waitFor();
  await room.getByRole("button",{name:"Back to inbox"}).tap();
  await host.locator(".wi-row--group").filter({hasText:title}).tap();
  await room.getByText("Welcome friends").waitFor();
  const directoryGuest=await directory(guest,world);
  await directoryGuest.getByRole("button",{name:new RegExp(title,"i")}).tap();
  const other=chat(guest);
  await other.getByText("Welcome friends").waitFor();
  assert.equal(await other.getByRole("button",{name:"Delete group"}).count(),0);
  assert.ok(await other.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"Inbox fits at 320px");
  await other.getByText(/2 of 2 open/).tap();
  await other.getByRole("button",{name:/Claim a moderator spot/i}).tap();
  await other.getByText(/1 of 2 open/).waitFor();
  host.once("dialog",dialog=>dialog.accept());
  await room.getByRole("button",{name:"Delete group"}).tap();
  await room.waitFor({state:"detached"});
  await host.locator(".wi-row--group").filter({hasText:title}).waitFor({state:"detached"});
  await other.getByText(/This chat is unavailable/i).waitFor();
  const budget=await host.request.get("/api/member-groups/"+world);
  assert.equal((await budget.json()).monthlyAvailable,true);
});
