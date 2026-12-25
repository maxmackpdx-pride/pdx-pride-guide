import assert from "node:assert/strict";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

// The local app's own HTTP server, session cookies, guest decisions and
// reports. No live requests or response fixtures.
const preview = process.env.ZAYLIST_LOCAL_PREVIEW;
test("Afterz mobile host, private invitation, approval and Inbox report", {
  skip: !preview && "Set ZAYLIST_LOCAL_PREVIEW to a local built app", timeout: 300_000,
}, async t => {
  assert.ok(["127.0.0.1", "localhost"].includes(new URL(preview).hostname));
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1", "--disable-background-networking", "--disable-gpu", "--disable-webgl"],
  });
  t.after(async () => {
    await Promise.all(browser.contexts().map(context => context.close()));
    await browser.close();
  });
  async function capture(page, locator, name) {
    if (!process.env.V9_SCREENSHOTS) return;
    await page.locator(".mobile-home__grip").press("ArrowUp");
    await page.locator('.mobile-home__sheet[data-stop="full"]').waitFor();
    await page.evaluate(() => document.fonts.ready);
    await locator.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
    await page.screenshot({path:join(process.env.V9_SCREENSHOTS, name+".png")});
  }
  let report;
  const errors = [];
  async function phone(width) {
    const context = await browser.newContext({ baseURL: preview, viewport: {width,height:844},
      isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block" });
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      return url.origin === new URL(preview).origin && url.pathname !== "/api/outz/closures"
        ? route.continue() : route.abort("blockedbyclient");
    });
    const html = await context.request.get("/", { maxRedirects:0 });
    assert.equal(html.status(),200);
    assert.match(await html.text(),/window\.__PDX_LOCAL_PREVIEW__=1/);
    const username = "afterz" + randomBytes(6).toString("hex");
    const signup = await context.request.post("/api/auth/register", {
      maxRedirects:0, data:{username, email:username+"@preview.invalid", password:randomBytes(20).toString("hex"),
        agreedToCommunityStandards:true},
    });
    assert.equal(signup.status(),200);
    const profile = await (await context.request.get("/api/auth/session")).json();
    assert.equal(profile.username,username);
    await context.addInitScript(id => {
      for (const key of ["welcome","skip"]) localStorage.setItem("zaylist:whats-new:2.0:" + id + ":" + key, "1");
    }, profile.id);
    const page = await context.newPage();
    await isolateMobilePreview(page);
    page.setDefaultTimeout(60_000);
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", req => {
      if (new URL(req.url()).pathname === "/api/feedback") report = req.postDataJSON();
    });
    return page;
  }
  const open = async (page, path) => {
    assert.equal((await page.goto(path,{waitUntil:"domcontentloaded"})).status(),200);
  };
  const door = async (page, label) => {
    const text = page.locator(".az-door-label").filter({ hasText:label }).first();
    await text.waitFor();
    assert.equal(await text.textContent(), label);
    assert.equal(await text.locator("b").evaluate(el => getComputedStyle(el).color), "rgb(255, 221, 0)");
    assert.ok(await text.evaluate(el => el.getBoundingClientRect().right <= window.innerWidth));
  };

  const host = await phone(390);
  await open(host, "/afterz");
  await host.getByRole("navigation", { name: "Afterz" }).getByRole("button", { name: "Host", exact: true }).tap();
  await host.getByRole("button",{name:/Host now/i}).tap();
  await host.getByPlaceholder("Name your Afterz").fill("Late night");
  const place=host.getByLabel("Place type");
  assert.deepEqual(await place.locator("option").allTextContents(),["Apartment","House","Hotel"]);
  await place.selectOption("house");
  assert.equal(await host.getByLabel("Max Spots").getAttribute("max"),"100");
  await place.selectOption("hotel");
  const cap=host.getByLabel("Max Spots");
  assert.equal(await cap.getAttribute("max"),"40");
  await cap.fill("21");
  await host.getByText(/but you do you boo$/).waitFor();
  await cap.fill("1");
  await host.getByLabel("Neighborhood",{exact:true}).selectOption({label:"Hawthorne"});
  await host.getByRole("textbox",{name:/^house rules$/i}).fill("Respect the neighbors");
  await host.getByRole("textbox",{name:/^door instructions$/i}).fill("Ring the tiny bell");
  await host.getByLabel("Theme").selectOption("sex party");
  await host.getByLabel("Guest profiles").selectOption("zaydark");
  await host.getByRole("button",{name:/towels/i}).tap();
  await host.getByLabel("Custom Please Bring item").fill("Cards");
  await host.locator(".az-bring-editor").getByRole("button",{name:/^Add$/i}).tap();
  await host.getByRole("button",{name:/Review invite/i}).tap();
  await host.locator(".az-bring").getByText("Cards").waitFor();
  await host.getByRole("checkbox",{name:/18 or older/i}).check();
  await host.getByRole("button",{name:/Create Afterz/i}).tap();
  await door(host,"Manage Zay'list");
  await host.getByRole("heading",{name:"Waitlist · 0",exact:true}).waitFor();
  const [{ id }] = await (await host.request.get("/api/afterz/gatherings")).json();
  const privateLocation = "/api/afterz/gatherings/" + id + "/chat/location";
  const shared = await host.request.put(privateLocation, {
    data: { confirm: true, address: "918 Synthetic Street", lat: 45.517321, lng: -122.653912 },
  });
  assert.equal(shared.status(), 200);
  const sms = await host.locator(".az-text-invite a").getAttribute("href");
  const link = new URL(decodeURIComponent(sms.split("body=")[1]).split("\n").at(-1));
  assert.equal(link.origin, new URL(preview).origin);
  assert.equal(link.searchParams.get("gathering"),id);
  const guest = await phone(320);
  await open(guest,link.href);
  await door(guest,"Get on the Zay'list");
  await guest.getByRole("button",{name:/^use an alias$/i,pressed:true}).waitFor();
  await guest.getByRole("textbox",{name:/^ZayDark name$/i}).fill("Midnight");
  await guest.getByRole("checkbox",{name:/18 or older/i}).check();
  assert.equal(await guest.getByText("Ring the tiny bell").count(),0);
  assert.ok(await guest.locator("button:has(.az-door-label)").first().isDisabled());
  await guest.getByRole("checkbox",{name:/I agree to the house rules/i}).check();
  await guest.locator("button:has(.az-door-label)").first().tap();
  await guest.getByText(/waiting for the host/i).first().waitFor();
  assert.equal((await guest.request.get(privateLocation)).status(), 403);
  assert.equal(await guest.getByText("918 Synthetic Street", { exact: true }).count(), 0);
  await host.reload({waitUntil:"domcontentloaded"});
  await host.getByRole("button", { name: /Your room · Late night/i }).tap();
  await host.locator(".afterz-room .az-bring").getByText("towels").waitFor();
  const requests = host.getByRole("button",{name:"Requests · 1",exact:true});
  await requests.locator(".ui-request-cue").waitFor();
  await requests.tap();
  assert.equal(await host.evaluate(()=>document.activeElement?.getAttribute("aria-label")),"Guest requests");
  await host.locator(".afterz-guest").getByText("Midnight").waitFor();
  assert.doesNotMatch(await host.locator(".afterz-guest").textContent(),/afterz[a-z0-9]{12}/i);
  await host.getByRole("button",{name:/^Accept$/i}).tap();
  await host.getByText("Accepted · 1 / 1").waitFor();
  await capture(host,host.getByRole("button",{name:"Invite as greeter"}),"afterz-host");
  async function inspectButton(locator){
    const style=await locator.evaluate(el=>{
      const s=getComputedStyle(el);
      return [s.fontFamily.split(",")[0].replaceAll('"',""),s.fontWeight,s.textTransform,
        Math.round(1000*parseFloat(s.letterSpacing)/parseFloat(s.fontSize))/1000];
    });
    return style;
  }
  const actionStyle=["Barlow Semi Condensed","700","uppercase",0.06];
  assert.deepEqual(await inspectButton(host.getByRole("button",{name:"Requests · 0",exact:true})),actionStyle);
  await host.getByRole("button",{name:"Invite as greeter"}).tap();
  await host.getByRole("button",{name:"Cancel greeter invite"}).waitFor();
  await guest.reload({waitUntil:"domcontentloaded"});
  await door(guest,"You're on Zay'list");
  await open(guest,"/afterz?gathering="+id);
  await door(guest,"You're on Zay'list");
  assert.equal(await guest.locator("header.site-header,nav.z-mobile-dock").count(),0);
  await open(guest,"/?drawer=afterz&gathering="+id+"&share=1");
  const confirmAttendance = guest.getByRole("button",{name:/^I’m going$/i});
  await confirmAttendance.waitFor();
  await capture(guest,confirmAttendance,"afterz-confirm");
  assert.equal(await guest.getByText("Ring the tiny bell").count(),0);
  assert.equal(await guest.getByText("918 Synthetic Street",{exact:true}).count(),0);
  const directions=guest.getByRole("link",{name:"Open directions in Maps",exact:true});
  assert.equal(await directions.count(),0);
  assert.equal((await (await guest.request.get(privateLocation)).json()).location,null);
  await confirmAttendance.tap();
  const meeting=guest.getByRole("region",{name:"Private gathering location",exact:true});
  await meeting.getByRole("heading",{name:/^Hawthorne$/i}).waitFor();
  await meeting.getByText(/^private address$/i).waitFor();
  await meeting.getByText("Ring the tiny bell",{exact:true}).waitFor();
  // The disclosure remains in the accessibility tree when door instructions are visible.
  assert.match(await meeting.ariaSnapshot(),/Shared with approved guests/i);
  const street=meeting.getByRole("heading",{name:/^918 Synthetic Street$/i});
  await street.waitFor();
  assert.equal(await directions.getAttribute("href"),privateLocation+"/directions");
  await capture(guest,street,"afterz-revealed");
  assert.equal(await guest.getByRole("button",{name:/I'm here|I’m here/i}).count(),0);
  await guest.getByRole("button",{name:"Confirmed",exact:true}).waitFor();
  const trip="/api/live-position/afterz/"+id;
  await guest.context().grantPermissions(["geolocation"],{origin:new URL(preview).origin});
  await guest.context().setGeolocation({latitude:45.54,longitude:-122.65});
  const share=guest.getByRole("button",{name:/Share for up to 1 hour/});
  await share.waitFor();
  const hostPoints=async ()=>(await (await host.request.get(trip)).json()).points;
  assert.deepEqual(await hostPoints(),[]);
  const update=guest.waitForResponse(r=>new URL(r.url()).pathname===trip&&r.request().method()==="PUT");
  await share.tap();
  assert.equal((await update).status(),200);
  const dots=await hostPoints();
  assert.equal(dots.length,1);
  assert.equal(dots[0].name,"Midnight");
  assert.equal(dots[0].lat,45.54);
  assert.equal(dots[0].expires-dots[0].seen<=120000,true);
  const removed=guest.waitForResponse(r=>new URL(r.url()).pathname===trip&&r.request().method()==="DELETE");
  await guest.getByRole("button",{name:/Stop sharing · ends/}).tap();
  assert.equal((await removed).status(),204);
  assert.deepEqual(await hostPoints(),[]);
  await guest.getByRole("button",{name:"Accept greeter invite"}).tap();
  await guest.getByRole("heading",{name:"Door list"}).waitFor();
  assert.ok(await guest.locator(".afterz-room").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  const sent=await guest.request.post("/api/afterz/gatherings/"+id+"/chat",{
    data:{body:"Test message for review",requestId:randomBytes(16).toString("hex")},
  });
  assert.equal(sent.status(),200);
  await host.getByRole("button",{name:/Party chat in Inbox/i}).tap();
  await host.locator(".adult-gate__enter").tap();
  const thread=host.getByRole("region",{name:"Afterz group chat"});
  await thread.getByRole("button",{name:"Check address timing"}).tap();
  await thread.locator(".az-chat-timing time[datetime]").waitFor();
  await thread.locator(".afterz-chat time[datetime]").first().waitFor();
  assert.doesNotMatch(await thread.innerText(),/918 Synthetic Street|Ring the tiny bell/i);
  if(process.env.V9_SCREENSHOTS)
    await host.screenshot({path:join(process.env.V9_SCREENSHOTS,"afterz-timing.png")});
  assert.deepEqual(await inspectButton(thread.getByRole("button",{name:/Report this chat/i})),actionStyle);
  assert.deepEqual(await inspectButton(host.locator('[data-testid="inbox-afterz-chat"] .inbox-group-chat__title')),
    ["Barlow Semi Condensed","900","uppercase",0.015]);
  await thread.getByRole("button",{name:"Hide address timing"}).tap();
  await host.getByRole("button",{name:/Report this chat/i}).tap();
  await host.locator(".az-chat-report textarea").fill("Test report");
  await host.getByRole("button",{name:/Send private report/i}).tap();
  await host.getByText(/Report #\d+ received/).waitFor();
  assert.equal(report.inAppReplies,true);
  assert.match(report.pageUrl,new RegExp(id));
  const selected=host.locator(".afterz-chat li").filter({hasText:"Test message for review"});
  await selected.getByRole("button",{name:"Report message"}).tap();
  await selected.locator("textarea").fill("Please review this particular message");
  await selected.getByRole("button",{name:"Send private report"}).tap();
  await selected.getByText(/Report #\d+ received/).waitFor();
  assert.equal(report.partyMessage.kind,"afterz");
  assert.equal(report.partyMessage.partyId,id);
  assert.equal(typeof report.partyMessage.messageId,"number");
  const closed=await host.request.post("/api/afterz/gatherings/"+id+"/close",{data:{}});
  assert.equal(closed.status(),200);
  if(process.env.ZAYLIST_QA_DB) {
    const {default:Database}=await import("better-sqlite3");
    const db=new Database(process.env.ZAYLIST_QA_DB,{readonly:true});
    try {
      assert.equal(db.prepare("SELECT 1 FROM afterz_chat WHERE gathering_id=?").get(id),undefined);
      const record=db.prepare("SELECT body FROM owner_desk_items WHERE json_extract(meta_json,'$.partyId')=?").get(id);
      assert.match(record.body,/Test message for review/);
    } finally {db.close();}
  }
  const eligible=await (await host.request.get("/api/afterz/eligible-events")).json();
  const event=eligible.find(item=>item.endsAt>Date.now()+60000);
  if(event){
    await open(host,"/afterz?event="+event.id);
    await host.locator(".bn-linked").getByRole("button",{name:/Host after/}).first().tap();
    await host.getByPlaceholder("Name your Afterz").fill("Event night");
    await host.getByRole("button",{name:/Review invite/i}).tap();
    await host.getByRole("checkbox",{name:/18 or older/i}).check();
    await host.getByRole("button",{name:/Create Afterz/i}).tap();
    await door(host,"Manage Zay'list");
    await open(host,"/afterz");
    await host.getByRole("navigation", { name: "Afterz" }).getByRole("button", { name: "Host", exact: true }).tap();
    const linked=host.getByRole("article",{name:"Event night"});
    await linked.getByText("Event night",{exact:true}).waitFor();
    assert.ok((await linked.textContent()).includes(event.title));
    assert.equal(await linked.getByRole("button",{name:/Event rides/i}).count(),0);
    assert.equal(await linked.locator("a[href*='ridez']").count(),0);
    t.diagnostic("Event-linked Afterz host card checked. No public ride actions.");
  }else t.diagnostic("No eligible upcoming event in local preview. Linked card not tested.");
  assert.deepEqual(errors,[]);
});
