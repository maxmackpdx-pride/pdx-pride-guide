import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
const output = process.env.V9_SCREENSHOTS;

// Exercise an actual release boundary without overriding the clock, responses or account permissions.
test("Afterz catalog U30 to U31, same room, stable controls and private plan", {
  timeout: 180_000, skip: !baseURL && "Start a local disposable preview",
}, async t => {
  assert.ok(["127.0.0.1","localhost"].includes(new URL(baseURL).hostname));
  const browser = await chromium.launch({
    executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args:["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost","--disable-background-networking","--disable-webgl"],
  });
  t.after(()=>browser.close());
  const errors=[];
  async function session(name) {
    const ctx=await browser.newContext({baseURL,viewport:{width:402,height:874},hasTouch:true,isMobile:true,reducedMotion:"reduce",serviceWorkers:"block"});
    const home = await ctx.request.get("/",{maxRedirects:0});
    assert.match(await home.text(),/window\.__PDX_LOCAL_PREVIEW__=1/);
    const username=name+randomUUID().replaceAll("-","").slice(0,12);
    const registration=await ctx.request.post("/api/auth/register", {maxRedirects:0,
      data:{username,email:username+"@preview.invalid",password:randomUUID(),agreedToCommunityStandards:true}});
    assert.equal(registration.status(),200);
    const profile=await (await ctx.request.get("/api/auth/session")).json();
    assert.equal(profile.username,username);
    await ctx.addInitScript(id=>{
      for(const key of ["welcome","skip"])localStorage.setItem("zaylist:whats-new:2.0:"+id+":"+key,"1");
    },profile.id);
    return ctx;
  }
  const host=await session("alex"), guest=await session("jordan");
  async function send(ctx,path,data,method="POST"){
    const r=await ctx.request.fetch(path,{method,data,maxRedirects:0});
    if(!r.ok())assert.fail(path+" "+r.status()+" "+(await r.text()).slice(0,150));
    return r;
  }
  const worlds="/api/afterz/gatherings";
  const party=await send(host,worlds,{
    startsAt:Date.now()+86_400_000+60_000,placeType:"house",neighborhood:"Kerns",capacity:8,
    title:"After the Show",confirmed18:true,requestId:randomUUID(),instructions:"Ring the tiny bell.",
  });
  const {id}=await party.json();
  const room=worlds+"/"+id;
  t.after(async()=>{ await host.request.post(room+"/close",{data:{}}).catch(()=>{}); });
  const address="918 NE Ember Ave";
  await send(host,room+"/chat/location",{address,confirm:true},"PUT");
  await send(guest,room+"/request",{confirmed18:true,profileConsent:"alias",privateCard:{alias:"Midnight"}});
  const details=await (await host.request.get(room)).json();
  await send(host,room+"/guests/"+details.requests[0].userId,{status:"accepted"});
  await send(guest,room+"/confirm",{});
  const page=await guest.newPage();
  page.setDefaultTimeout(30_000);
  await isolateMobilePreview(page);
  page.on("pageerror",e=>errors.push(e.message));
  async function shot(name) {
    if(output)await page.screenshot({path:join(output,"afterz-"+name+".png")});
  }
  // share=1 is a separate deep link specifically requesting the live location controls.
  await page.goto("/?drawer=afterz&gathering="+id,{waitUntil:"domcontentloaded"});
  try {
    const badge=page.locator(".az-guest-address");
    await page.locator(".az-release-digits").waitFor();
    await page.evaluate(()=>document.fonts.ready);
    const shape=()=>page.evaluate(()=>[".mobile-home__sheet",".az-guest-address",".catalog-row",".az-guest-directions",".mobile-world-dock"].map(s=>{
      const {x,y,width,height}=document.querySelector(s).getBoundingClientRect();
      return [x,y,width,height].map(Math.round);
    }));
    const frames={};
    async function check(width,state) {
      await page.setViewportSize({width,height:874});
      await page.waitForTimeout(350);
      await shot(state+"-"+width);
      const boxes=await shape();
      t.diagnostic(width+" "+state+" "+JSON.stringify(boxes));
      if(state==="locked") frames[width]=boxes;
      else assert.deepEqual(boxes,frames[width],"Address reveal must keep room controls in place");
      for (const [x,,w] of boxes) assert.ok(x>=0 && x+w<=width+1);
      const styles=await page.locator(".az-guest-directions").evaluate(el=>{
        const s=getComputedStyle(el);
        return [s.fontFamily.split(",")[0].replaceAll('"',""),s.fontWeight,s.textTransform,s.letterSpacing,s.textDecorationLine];
      });
      assert.deepEqual(styles,["Barlow Semi Condensed","700","uppercase","0.96px","none"]);
      const actions=page.locator(".az-room-actions .catalog-row");
      assert.equal(await actions.count(),2);
      assert.equal(await actions.first().locator("strong").evaluate(el=>getComputedStyle(el).fontWeight),"900");
      assert.equal(await actions.first().locator(".catalog-row__copy > span").evaluate(el=>getComputedStyle(el).textTransform),"none");
      assert.ok(await page.locator(".afterz-room").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    }
    assert.doesNotMatch(await page.locator(".afterz-room").innerText(),/Ember Ave|tiny bell/i);
    assert.equal(await page.locator(".az-guest-directions[href]").count(),0);
    for(const w of [320,402]) await check(w,"locked");
    const hostPage = await host.newPage();
    await isolateMobilePreview(hostPage);
    await hostPage.goto("/?drawer=afterz&gathering="+id,{waitUntil:"domcontentloaded"});
    const preview = hostPage.getByRole("region",{name:"Confirmed guest preview"});
    await hostPage.getByRole("button",{name:"View as approved guest"}).tap();
    await preview.locator(".az-release-digits").waitFor();
    assert.doesNotMatch(await preview.innerText(),/Ember Ave|tiny bell/i);
    assert.equal(await preview.getByRole("link").count(),0);
    assert.doesNotMatch(await hostPage.locator(".az-private-meeting").innerText(),/Ember Ave|tiny bell/i);
    if(output) {
      await preview.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      await hostPage.screenshot({path:join(output,"afterz-host-preview.png")});
    }
    await badge.getByText(address,{exact:true}).waitFor({timeout:80_000});
    await badge.getByText("Ring the tiny bell.").waitFor();
    assert.equal(await page.locator(".az-guest-directions").getAttribute("href"),room+"/chat/location/directions");
    for(const w of [320,402]) await check(w,"revealed");
    await preview.getByText(address,{exact:true}).waitFor();
    await preview.getByText("Ring the tiny bell.",{exact:true}).waitFor();
    await hostPage.getByRole("button",{name:"Close guest preview"}).tap();
    assert.equal(await preview.count(),0);
    await page.getByRole("button",{name:"Add a private stop",exact:true}).tap();
    const stop=page.getByRole("dialog").filter({hasText:/Choose a plan/i});
    await stop.waitFor();
    assert.doesNotMatch(await stop.innerText(),/Ember Ave|tiny bell|After the Show/i);
    await shot("private-stop-402");
    await stop.getByRole("button",{name:"Close plans"}).tap();
    const mapLink=page.getByRole("link",{name:"Open Afterz map",exact:true});
    const mapHref=new URL(await mapLink.getAttribute("href"),baseURL);
    assert.equal(mapHref.searchParams.get("mode"),"afterz");
    for(const key of ["gathering","lat","lng","address"])assert.equal(mapHref.searchParams.has(key),false);
    await mapLink.tap();
    await page.waitForURL(mapHref.href);
    await page.locator('.mobile-home[data-full-map="afterz"]:not([data-inline-map])').waitFor();
    assert.equal(await page.locator(".catalog-afterz-cover:visible").count(),0);
    assert.deepEqual(errors,[]);
  } catch(error) {
    await shot("failure");
    t.diagnostic((await page.locator("body").innerText()).slice(0,1000));
    throw error;
  }
});
