import {chromium} from "playwright";
import {join} from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import {isolateMobilePreview} from "./isolate-mobile-preview.mjs";

const baseURL=process.env.ZAYLIST_LOCAL_PREVIEW,out=process.env.V9_SCREENSHOTS;
for(const width of [320,402])test("Eventz and Flyer Wall independent loading, retry and empty at "+width,{
  timeout:180000,skip:(!baseURL||process.env.LOCAL_PREVIEW!=="1")&&"Only isolated local preview",
},async t=>{
  assert.match(baseURL,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,
    args:["--disable-webgl","--disable-background-networking"]});
  t.after(()=>browser.close());
  const page=await browser.newPage({baseURL,viewport:{width,height:874},isMobile:true,hasTouch:true,
    reducedMotion:"reduce",serviceWorkers:"block"});
  await isolateMobilePreview(page);
  page.setDefaultTimeout(36000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  let state;
  await page.route("**/api/**",async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==="/api/events"){
      const gate=state;
      await gate.promise;
      if(!gate.retry)return route.fulfill({status:503,json:{error:"Try later"}});
    }
    if(path==="/api/auth/session")return route.fulfill({status:401,json:{}});
    return route.fulfill({json:[]});
  });
  for(const [key,uri,selector,waiting,failed,empty] of [
    ["days","/b?drawer=eventz",".ez-shows",/Loading shows/i,/Shows couldn’t load/i,/No shows listed/i],
    ["flyers","/flyer-wall",".dbfw",/Loading the wall/i,/Flyers couldn’t load/i,/No postings match/i],
  ]){
    state=Promise.withResolvers();
    await page.goto(uri,{waitUntil:"domcontentloaded"});
    const scope=page.locator(selector);
    async function shot(s,text){
      const el=scope.getByText(text).first();
      await el.waitFor();
      await el.scrollIntoViewIfNeeded();
      await page.evaluate(()=>document.fonts.ready);
      if(s!=="Empty")assert.equal(await scope.getByText(empty).count(),0);
      if(out)await page.screenshot({path:join(out,"eventz-"+key+s+"-"+width+".png")});
    }
    await shot("Loading",waiting);
    state.resolve();
    await shot("Error",failed);
    state.retry=true;
    await scope.getByRole("button",{name:/^(Try again|Retry)$/i}).click();
    await shot("Empty",empty);
    assert.equal(await scope.getByText(failed).count(),0);
  }
  assert.deepEqual(errors,[]);
});
