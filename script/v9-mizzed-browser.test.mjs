// Use a disposable local Express database. No external requests or real accounts.
import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {chromium} from "playwright";
import {isolateMobilePreview} from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
const proof = process.env.V9_SCREENSHOTS;
const board = "/b?drawer=hub&tab=mizzed";
const endpoint = "/api/missed-connections";

for (const width of [320,402]) test("Mizzed from Placez, draft, private receipt and original poster at " + width, {
  timeout: 180000, skip: (!baseURL || process.env.LOCAL_PREVIEW !== "1") && "Requires a disposable local preview",
}, async t => {
  assert.match(baseURL, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--disable-webgl","--disable-background-networking","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"],
  });
  const pages = [], errors = [];
  t.after(async () => {
    if (!t.passed) for (const page of pages) {
      t.diagnostic(page.url()+" "+(await page.locator("body").innerText()).slice(-700));
      if (proof) await page.screenshot({path: join(proof,"failed-"+width+"-"+pages.indexOf(page)+".png")});
    }
    await browser.close();
    assert.deepEqual(errors,[]);
  });
  async function phone() {
    const context = await browser.newContext({baseURL,viewport:{width,height:874},isMobile:true,
      hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/Los_Angeles"});
    assert.match(await (await context.request.get("/",{maxRedirects:0})).text(),/window\.__PDX_LOCAL_PREVIEW__=1/);
    const username = "mz"+randomUUID().slice(0,9);
    const login = await context.request.post("/api/auth/register",{data:{
      username,email:username+"@test.invalid",password:randomUUID(),agreedToCommunityStandards:true,
    }});
    assert.equal(login.status(),200);
    await context.addInitScript(id=>{
      for(const key of ["welcome","skip"]) localStorage.setItem("zaylist:whats-new:2.0:"+id+":"+key,"1");
    }, (await login.json()).id);
    const page = await context.newPage();
    await isolateMobilePreview(page);
    page.on("pageerror",error=>errors.push(error.message));
    page.setDefaultTimeout(30000);
    pages.push(page);
    return page;
  }
  async function shot(page, id, scope) {
    await scope.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    const art = scope.locator(".mz-venue").first();
    if (await art.count()) {
      await art.evaluate(img => img.decode());
      assert.ok(await art.evaluate(img => img.naturalWidth > 0));
    }
    assert.ok(await scope.evaluate(el=>el.scrollWidth<=el.clientWidth+1),id+" fits the phone");
    if(proof) await page.screenshot({path:join(proof,"mizzed-"+id+"-"+width+".png")});
  }
  const go = (page,path) => page.goto(path,{waitUntil:"domcontentloaded"});
  const posted = (page, path) => page.waitForResponse(res => new URL(res.url()).pathname === path && res.request().method() === "POST");
  const owner = await phone();
  const places = await (await owner.request.get("/api/directory")).json();
  const venue = places.find(p=>p.id===(width===320?1:5)) ?? places.find(p=>p.active!==false);
  const title = width===320 ? "Green scarf at the door" : "Red scarf by the bar";
  const body = "You laughed at my jacket. I meant to ask about your scarf.";
  const secret = "Was it the jacket with the silver stars?";
  await go(owner,"/mizzed/new?place="+venue.id);
  const form = owner.locator('.mbuild[data-builder="mizzed"]');
  const place = form.getByLabel(/Which Placez card/);
  await place.locator("option[value='"+venue.id+"']").waitFor({state:"attached"});
  assert.equal(await place.inputValue(),String(venue.id));
  await shot(owner,"compose",form);
  await form.getByPlaceholder(/Mesh top/).fill(title);
  const text = form.getByPlaceholder(/What happened/);
  await text.fill(body);
  await form.getByText("Preview your post",{exact:true}).click();
  await form.getByRole("checkbox",{name:/I agree/}).check();
  const post = form.getByRole("button",{name:/^post it/i});
  await owner.route("**"+endpoint, route => route.fulfill({status:503,json:{error:"Posting is temporarily unavailable."}}),{times:1});
  await post.click();
  await form.getByRole("alert").filter({hasText:"Your draft is still here"}).waitFor();
  assert.equal(await text.inputValue(),body);
  await shot(owner,"failedPost",form);
  const [creation] = await Promise.all([posted(owner,endpoint),post.click()]);
  assert.equal(creation.status(),200);
  const {id} = await creation.json();
  const path = endpoint+"/"+id;
  const direct = board+"&board=mizzed&post=mizzed%3A"+id+"&listing=1";
  const get = async (page,url) => {
    const response = await page.request.get(url);
    assert.equal(response.status(),200,url);
    return response.json();
  };
  await form.getByRole("link",{name:/View your post/i}).waitFor();
  await shot(owner,"posted",form);
  await form.getByRole("link",{name:/View your post/i}).click();
  const received = owner.locator('[data-mizzed="MZ1"]');
  await received.getByText(/No private replies yet/i).waitFor();
  await shot(owner,"empty",received);
  const sender = await phone();
  let recover = false;
  const intercept = route => recover ? route.continue() : route.fulfill({status:503,json:{error:"Try again."}});
  await sender.route("**"+endpoint,intercept);
  await go(sender,board);
  const feed = sender.locator('[data-mizzed="U38"]');
  const boardRetry = sender.getByRole("button",{name:/^Try again$/i});
  await boardRetry.waitFor();
  await shot(sender,"boardError",feed);
  recover = true;
  await boardRetry.click();
  await sender.unroute("**"+endpoint,intercept);
  const item = sender.locator(".mbm-paper").filter({hasText:title});
  await item.waitFor();
  await feed.getByRole("button",{name:/^Filters$/i}).click();
  await feed.getByLabel("By date").fill("2001-01-01");
  const nothing = feed.getByText(/No connections match these filters/);
  await nothing.waitFor();
  await nothing.scrollIntoViewIfNeeded();
  await shot(sender,"noMatch",feed);
  await feed.getByRole("button",{name:/^Clear filters$/i}).click();
  await item.scrollIntoViewIfNeeded();
  await shot(sender,"U38",item);
  await item.locator("a").first().click();
  const draft = sender.locator('[data-mizzed="U79"]');
  const input = draft.getByLabel("Private reply");
  await input.fill(secret);
  assert.ok((await draft.innerText()).toLowerCase().includes(venue.name.toLowerCase()));
  await shot(sender,"U79",draft);
  await draft.getByRole("button",{name:/save & back/i}).click();
  await item.waitFor();
  await item.locator("a").first().click();
  await input.waitFor();
  await sender.reload({waitUntil:"domcontentloaded"});
  await input.waitFor();
  assert.equal(await input.inputValue(),secret);
  assert.equal(await sender.locator('[data-mizzed="MZ1"]').count(),0);
  assert.ok(new URL(sender.url()).searchParams.get("post").endsWith(":"+id));
  const send = draft.getByRole("button",{name:/^send to /i});
  // Lose one acknowledgement after the real write. Retrying must not send twice.
  await sender.route("**"+path+"/reply",async route=>{
    const response = await route.fetch();
    assert.equal(response.status(),200);
    await route.fulfill({status:503,json:{error:"Couldn’t confirm delivery. Please try again."}});
  },{times:1});
  await send.click();
  await draft.getByRole("alert").waitFor();
  assert.equal(await input.inputValue(),secret);
  await shot(sender,"retry",draft);
  const [sent] = await Promise.all([posted(sender,path+"/reply"),send.click()]);
  assert.equal(sent.status(),200);
  const {threadId} = await sent.json();
  assert.match(threadId,/^mc_[0-9a-f-]{36}$/);
  const receipt = sender.locator('[data-mizzed="R2"]');
  await receipt.getByText(secret,{exact:true}).waitFor();
  await shot(sender,"R2",receipt);
  assert.equal(await sender.getByRole("button",{name:/^Share( original post)?$/i}).count(),0);
  assert.equal(await sender.evaluate(value=>Object.values(sessionStorage).some(item=>item.includes(value)),secret),false);
  const thread = "/api/messages/thread/"+threadId;
  for (const page of [owner,sender]) {
    const data = await get(page,thread);
    assert.equal(data.messages.filter(m=>m.body===secret).length,1);
    assert.equal(data.peer,undefined);
  }
  const stranger = await phone();
  for (const page of [sender,stranger]) assert.equal((await page.request.get(path+"/replies")).status(),404);
  assert.equal((await stranger.request.get(thread)).status(),404);
  const summary = await get(stranger,"/api/content/SPOTTED/"+id+"/replies");
  assert.equal(summary.count,0);
  assert.deepEqual(summary.replies,[]);
  for (const url of [path,endpoint,"/api/messages/inbox"]) {
    const data = JSON.stringify(await get(stranger,url));
    assert.ok(!data.includes(secret) && !data.includes(threadId));
  }
  await go(stranger,direct);
  const other = stranger.getByLabel("Private reply");
  await other.waitFor();
  assert.equal(await other.inputValue(),"");
  assert.equal(await stranger.getByText(secret,{exact:true}).count(),0);
  await receipt.getByRole("link",{name:/Open messages/i}).click();
  await sender.waitForURL(url => url.searchParams.get("thread")===threadId);
  await sender.getByText(secret,{exact:true}).first().waitFor();
  await shot(sender,"thread",sender.locator("body"));
  await received.getByRole("button",{name:/Back to Mizzed/i}).click();
  const mine = owner.getByRole("button",{name:/^My posts$/i});
  await mine.click();
  const mineCard = owner.locator(".mbm-paper").filter({hasText:title});
  await mineCard.waitFor();
  await owner.route("**"+path+"/replies",route=>route.fulfill({status:503,json:{error:"Unavailable"}}),{times:2});
  await mineCard.locator("a").first().click();
  const retry = received.getByRole("button",{name:/Try again/i});
  await retry.waitFor();
  await shot(owner,"unavailable",received);
  await retry.click();
  await received.getByText(secret,{exact:true}).waitFor();
  assert.equal(await received.locator("a").count(),1);
  await shot(owner,"MZ1",received);
  await received.locator("a").click();
  await owner.waitForURL(url => url.searchParams.get("thread")===threadId);
  await owner.getByText(secret,{exact:true}).first().waitFor();
});
