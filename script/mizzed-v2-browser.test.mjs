// Real accounts and conversations ONLY on an isolated local Express preview.
// Keep every app request, including cold documents, on the built server.
import {test} from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import path from "node:path";
import {realpathSync} from "node:fs";
import {chromium} from "playwright";
import Database from "better-sqlite3";
import {isolateMobilePreview} from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
test("Mizzed post, two independent name shares and profile opt-ins, expiry and one-tap renewal", {
  timeout: 150_000,
  skip: (!baseURL || process.env.ZAYLIST_DISPOSABLE_DB !== "1" || !process.env.ZAYLIST_QA_DB) &&
    "Requires a disposable local preview and ZAYLIST_QA_DB",
}, async t => {
  assert.ok(["localhost","127.0.0.1"].includes(new URL(baseURL).hostname));
  const dbPath = realpathSync(process.env.ZAYLIST_QA_DB);
  assert.equal(path.dirname(dbPath), realpathSync(".local"));
  assert.match(path.basename(dbPath), /^preview-[a-zA-Z0-9_-]+$/);
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const pages=[], errors=[];
  t.after(async () => {
    if (t.passed === false) for (const page of pages) {
      t.diagnostic(page.url() + " " + (await page.locator("body").innerText()).slice(-690));
    }
    await browser.close();
    assert.deepEqual(errors,[]);
  });
  async function phone(width) {
    const context=await browser.newContext({baseURL,viewport:{width,height:844},isMobile:true,hasTouch:true,
      serviceWorkers:"block",reducedMotion:"reduce"});
    const page=await context.newPage();
    pages.push(page);
    page.setDefaultTimeout(15000);
    page.on("pageerror",error=>errors.push(error.message));
    await isolateMobilePreview(page);
    const preview=await context.request.get("/b/",{maxRedirects:0});
    assert.equal(preview.status(),200);
    assert.match(await preview.text(),/window\.__PDX_LOCAL_PREVIEW__=1/);
    const username="mizzed"+randomBytes(6).toString("hex");
    const signup=await context.request.post("/api/auth/register",{maxRedirects:0,
      data:{username,email:username+"@preview.invalid",password:randomBytes(20).toString("hex"),agreedToCommunityStandards:true}});
    assert.equal(signup.status(),200);
    const profile=await (await context.request.get("/api/auth/session")).json();
    assert.equal(profile.username,username);
    await page.addInitScript(id=>{
      for(const key of ["welcome","skip"]) localStorage.setItem("zaylist:whats-new:2.0:"+id+":"+key,"1");
    },profile.id);
    return {page,username,id:profile.id};
  }
  const owner=await phone(390), guest=await phone(320);
  const a=owner.page,b=guest.page;
  const title="Green scarf "+randomBytes(4).toString("hex");
  const create=await a.request.post("/api/missed-connections",{maxRedirects:0,
    data:{title,body:"You wore a green scarf by the window",scope:"board"}});
  assert.equal(create.status(),200);
  const post=await create.json();
  const board="/b?drawer=mizzed&board=mizzed";
  const direct=board+"&post=mizzed%3A"+post.id;
  async function visit(page,url) {
    assert.equal((await page.goto(url,{waitUntil:"domcontentloaded"})).status(),200);
  }
  async function action(page,button,endpoint) {
    const [response]=await Promise.all([page.waitForResponse(res=>res.url().endsWith(endpoint)&&res.request().method()==="POST"),button.tap()]);
    assert.equal(response.status(),200,endpoint);
    return endpoint.endsWith('/reply') ? response.json() : null;
  }
  await visit(b,direct);
  await b.getByLabel("Private reply").fill("Was that me?");
  const sent=await action(b,b.getByRole("button",{name:/^(This is me|Reply privately)$/}),"/"+post.id+"/reply");
  assert.match(sent.threadId,/^mc_[0-9a-f-]{36}$/);
  assert.doesNotMatch(JSON.stringify(sent),/user_?id|avatar|photo_?url|thread_\d+/i);
  const inbox="/inbox?thread="+sent.threadId;
  const legacy="thread_111111_"+guest.id+"_"+owner.id;
  const aliases=new Database(dbPath,{fileMustExist:true});
  try {
    assert.equal(aliases.prepare(`INSERT INTO mizzed_thread_aliases (legacy_id,thread_id) SELECT ?,thread_id
      FROM missed_connection_threads WHERE thread_id=? AND poster_user_id=? AND replier_user_id=?`)
      .run(legacy,sent.threadId,owner.id,guest.id).changes,1);
  } finally {aliases.close();}
  const reveal = page => page.getByRole("button",{name:"Reveal my profile"});
  const identity = page => page.locator(".inbox-exp-thread__identity");
  // Check the exact shared name as well as its V9 display typography.
  // A hidden username must not be present in the identity DOM in any case.
  async function privateIdentity(page,peer,shared) {
    const node=identity(page);
    const raw=await node.textContent();
    assert.ok(!raw.toLowerCase().includes(peer.username.toLowerCase()));
    if(shared) {
      assert.ok(raw.includes(shared));
      assert.ok((await node.innerText()).includes(shared.toUpperCase()));
    }
  }
  for (const [page,name] of [[a,"Sky"],[b,"Rio"]]) {
    await visit(page,page===a ? "/inbox?thread="+legacy : inbox);
    await page.getByLabel("Name for this chat").fill(name);
    assert.equal(await reveal(page).count(),0);
    assert.equal(new URL(page.url()).searchParams.get("thread"),sent.threadId);
    await privateIdentity(page,page===a ? guest : owner,page===b ? "Sky" : null);
    await action(page,page.getByRole("button",{name:"Share my name"}),"/share-name");
  }
  await action(b,reveal(b),"/reveal");
  await b.getByText(/You opted in/).waitFor();
  await visit(a,inbox);
  await reveal(a).waitFor();
  await privateIdentity(a,guest,"Rio");
  await action(a,reveal(a),"/reveal");
  await visit(b,inbox);
  for(const [page,peer] of [[a,guest],[b,owner]]) {
    await identity(page).getByText("@"+peer.username,{exact:true}).waitFor();
    assert.equal(await page.locator("header.site-header,nav.z-mobile-dock,.production-chrome").count(),0);
  }

  const db=new Database(dbPath,{fileMustExist:true});
  try {
    assert.equal(db.prepare("UPDATE missed_connections SET closes_at=? WHERE id=? AND user_id=? AND title=?")
      .run(new Date(Date.now()-1000).toISOString(),post.id,owner.id,title).changes,1);
  } finally {db.close();}
  await visit(b,direct);
  await b.getByText("Expired. New replies are closed.",{exact:true}).waitFor();
  assert.equal(await b.getByLabel("Private reply").count(),0);
  await visit(a,board);
  await a.getByRole("button",{name:"My posts",exact:true}).tap();
  const card=a.locator(".mbm-paper").filter({hasText:title});
  const renew=card.getByRole("button",{name:"Renew for 30 days"});
  await action(a,renew,"/"+post.id+"/renew");
  await renew.waitFor({state:"detached"});
  await card.getByText("My post",{exact:true}).waitFor();
  assert.equal((await b.reload({waitUntil:"domcontentloaded"})).status(),200);
  await b.getByLabel("Private reply").waitFor();

  const body="Blue rain coat and a red hat by the waterfall";
  const crossing=await a.request.post("/api/outz/wall",{maxRedirects:0,
    data:{placeId:"silver-falls",postKind:"MISSED_CONNECTION",body}});
  assert.equal(crossing.status(),200);
  const linked=await crossing.json();
  assert.ok(linked.mizzedId>0);
  await visit(b,board);
  const linkedCard=b.locator(".mbm-paper[data-source=outzide]").filter({hasText:body});
  await linkedCard.waitFor();
  assert.equal(await linkedCard.count(),1);
  await linkedCard.locator("a").tap();
  await b.getByLabel("Private reply").waitFor();
  assert.equal(new URL(b.url()).searchParams.get("post"),"mizzed:"+linked.mizzedId);
  await b.goBack();
  await linkedCard.waitFor();
  await visit(b,"/b?drawer=outzide&board=outz&post=outz%3A"+linked.id);
  await b.getByText(body,{exact:true}).first().waitFor();
  await b.getByLabel("Private reply").fill("Were we on the same trail?");
  const reply=await action(b,b.getByRole("button",{name:/^(This is me|Reply privately)$/}),"/"+linked.mizzedId+"/reply");
  assert.match(reply.threadId,/^mc_[0-9a-f-]{36}$/);
  assert.equal(reply.contextId,linked.mizzedId);
  assert.doesNotMatch(JSON.stringify(reply),/user_?id|avatar|photo_?url|thread_\d+/i);
});
