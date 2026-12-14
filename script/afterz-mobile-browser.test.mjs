import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

// The local app's own HTTP server, session cookies, guest decisions and
// reports. No live requests or response fixtures.
const preview = process.env.ZAYLIST_LOCAL_PREVIEW;
test("Afterz mobile host, private invitation, approval and Inbox report", {
  skip: !preview && "Set ZAYLIST_LOCAL_PREVIEW to a local built app", timeout: 180_000,
}, async t => {
  assert.ok(["127.0.0.1", "localhost"].includes(new URL(preview).hostname));
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  t.after(() => browser.close());
  let report;
  const errors = [];
  async function phone(width) {
    const context = await browser.newContext({ baseURL: preview, viewport: {width,height:844},
      isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block" });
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
    page.setDefaultTimeout(18_000);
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
  await host.getByRole("button",{name:/Host now/i}).tap();
  await host.getByPlaceholder("Name your Afterz").fill("Late night");
  await host.getByLabel("Max Spots").fill("1");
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
  await host.getByText("Waitlist · 0").waitFor();
  const [{ id }] = await (await host.request.get("/api/afterz/gatherings")).json();
  const sms = await host.locator(".az-text-invite a").getAttribute("href");
  const link = new URL(decodeURIComponent(sms.split("body=")[1]).split("\n").at(-1));
  assert.equal(link.origin, new URL(preview).origin);
  assert.equal(link.searchParams.get("gathering"),id);
  const guest = await phone(320);
  await open(guest,link.href);
  await door(guest,"Get on the Zay'list");
  await guest.getByLabel("ZayDark name").fill("Midnight");
  await guest.getByRole("checkbox",{name:/18 or older/i}).check();
  await guest.locator("button:has(.az-door-label)").first().tap();
  await guest.getByText(/waiting for the host/i).first().waitFor();
  await host.reload({waitUntil:"domcontentloaded"});
  await host.locator(".bn-party .az-bring").getByText("towels").waitFor();
  await host.locator(".bn-party button:has(.az-door-label)").tap();
  await host.locator(".afterz-guest").getByText("Midnight").waitFor();
  assert.doesNotMatch(await host.locator(".afterz-guest").textContent(),/afterz[a-z0-9]{12}/i);
  await host.getByRole("button",{name:/^Accept$/i}).tap();
  await host.getByText("Accepted · 1 / 1").waitFor();
  await guest.reload({waitUntil:"domcontentloaded"});
  await door(guest,"You're on Zay'list");
  await open(guest,"/afterz?gathering="+id);
  await door(guest,"You're on Zay'list");
  assert.equal(await guest.locator("header.site-header,nav.z-mobile-dock").count(),0);
  await host.getByRole("button",{name:/Party chat in Inbox/i}).tap();
  await host.locator(".adult-gate__enter").tap();
  await host.getByRole("button",{name:/Report this chat/i}).tap();
  await host.locator(".az-chat-report textarea").fill("Test report");
  await host.getByRole("button",{name:/Send private report/i}).tap();
  await host.getByText(/Report #\d+ received/).waitFor();
  assert.equal(report.inAppReplies,true);
  assert.match(report.pageUrl,new RegExp(id));
  assert.deepEqual(errors,[]);
});
