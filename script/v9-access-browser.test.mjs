import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
const screenshots = process.env.V9_SCREENSHOTS;
const destination = "/b?drawer=glitz&board=sellz";
const previewOnly = !baseURL || process.env.LOCAL_PREVIEW !== "1";

async function checkScreen(page, width, id) {
  const screen = page.locator('[data-access="' + id + '"]:visible');
  await screen.waitFor();
  if (id !== "A07") {
    const help = screen.getByRole("link", { name: /talk to someone in needz/i });
    assert.equal(await help.getAttribute("href"), "/needz?door=talk");
    assert.equal(await help.getAttribute("target"), "_blank");
    assert.match(await help.getAttribute("rel"), /noreferrer/);
  }
  await page.evaluate(() => document.fonts.ready);
  const buttons = await screen.locator(".access-primary:visible, .access-secondary:visible, .hub-access__back:visible, .access-step a:visible").evaluateAll(nodes => nodes.map(el => {
    const s = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const center = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    const exposed = el.contains(center) || (el.matches(":disabled") && s.pointerEvents === "none");
    return {
      family: s.fontFamily.split(",")[0].replaceAll('"', ""),
      weight: s.fontWeight, caps: s.textTransform,
      tracking: parseFloat(s.letterSpacing) / parseFloat(s.fontSize),
      text: el.textContent, box: box.toJSON(),
      visible: exposed && box.x >= -0.5 && box.right <= innerWidth + 0.5 &&
        box.y >= -0.5 && box.bottom <= innerHeight + 0.5 && box.height >= 44 &&
        el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1,
    };
  }));
  const label = id + " at " + width;
  if (["A02", "A03", "A04", "A05"].includes(id)) assert.ok(buttons.length, label + " missing primary action");
  for (const button of buttons) {
    assert.equal(button.family, "Barlow Semi Condensed", label);
    assert.equal(button.weight, "700", label);
    assert.equal(button.caps, "uppercase", label);
    assert.ok(Math.abs(button.tracking - 0.06) < 0.001, label + " action tracking");
    assert.ok(button.visible, label + " action is clipped, covered or under 44px tall " + JSON.stringify(button));
  }
  if (screenshots) await page.screenshot({ path: join(screenshots, "access-" + id + "-" + width + ".png") });
  return screen;
}

for (const width of [320, 402]) {
  test("V9 Access A01–A07 preserves the selected drawer and saves the new profile at " + width, {
    skip: previewOnly && "Requires a disposable local preview", timeout: 180_000,
  }, async t => {
    assert.match(baseURL, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
    const browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost",
        "--disable-background-networking", "--disable-webgl"],
    });
    t.after(() => browser.close());
    const ctx = await browser.newContext({
      baseURL, viewport: { width, height: 874 }, hasTouch: true, isMobile: true,
      reducedMotion: "reduce", serviceWorkers: "block", timezoneId: "America/Los_Angeles",
    });
    const root = await ctx.request.get("/", { maxRedirects: 0 });
    assert.match(await root.text(), /window\.__PDX_LOCAL_PREVIEW__=1/);
    if (screenshots) await mkdir(screenshots, {recursive: true});
    const page = await ctx.newPage();
    await isolateMobilePreview(page);
    // Stub the failure and acknowledgement locally. No request reaches a mail provider.
    let resets = 0;
    await page.route("**/api/auth/password/forgot*", route => {
      resets++;
      return route.fulfill({ status: resets === 1 ? 503 : 202, json: {} });
    });
    const guest = page.getByRole("button", { name: /join, sign in or learn/i });
    const button = (scope, name) => scope.getByRole("button", { name });
    const screen = id => checkScreen(page, width, id);
    const guestStart = async () => {
      await page.goto(destination, { waitUntil: "domcontentloaded" });
      await guest.click();
    };
    const read = async path => {
      const response = await ctx.request.get(path, { maxRedirects: 0 });
      assert.equal(response.status(), 200, path);
      return response.json();
    };
    const returned = async () => {
      await page.locator(".mobile-home:not([data-guest]) .mbm-segments [data-metal=sellz][aria-pressed=true]").waitFor();
      assert.equal(page.url(), baseURL + destination);
    };

    await guestStart();
    const chooser = await screen("A01");
    const joinNow = button(chooser, /join zaylist/i);
    await joinNow.waitFor();
    await button(chooser, /account help/i).waitFor();
    await chooser.getByText(/^explore hub$/i).waitFor();
    await button(chooser, /^log in$/i).click();
    const login = await screen("A02");
    const identifier = login.getByLabel(/^username or email$/i);
    const loginPassword = login.getByLabel(/^password$/i);
    await identifier.waitFor();
    await loginPassword.waitFor();
    await button(login, /forgot password/i).click();
    const recovery = await screen("A06");
    await recovery.getByLabel(/^email address$/i).fill("local@test.invalid");
    await button(recovery, /request reset link/i).click();
    await recovery.getByRole("alert").waitFor();
    await button(recovery, /request reset link/i).click();
    const acknowledgement = page.locator('[data-access="sent"]');
    await acknowledgement.getByRole("heading", { name: /check your email/i }).waitFor();
    await button(acknowledgement, /back to log in/i).click();
    await identifier.waitFor();
    assert.equal(resets, 2);
    await page.keyboard.press("Escape");
    await login.waitFor({state: "hidden"});
    if (!await chooser.isVisible()) await guest.click();
    await joinNow.click();

    const username = "access" + randomUUID().replaceAll("-", "").slice(0, 10);
    const password = randomUUID();
    const profile = { displayName: "Jordan", bio: "Live shows in Portland.", pronouns: "they/them" };
    const account = await screen("A03");
    await account.getByLabel(/^username$/i).fill(username);
    await account.getByLabel(/display name \(optional\)/i).fill("Jamie");
    await account.getByLabel(/^email address$/i).fill(username + "@test.invalid");
    await button(account, /^continue$/i).click();
    const choosePassword = await screen("A04");
    const first = choosePassword.getByLabel(/^password$/i);
    const repeat = choosePassword.getByLabel(/^repeat password$/i);
    for (const input of [first, repeat]) assert.equal(await input.getAttribute("minlength"), "8");
    // Exercise the toggle before a password is entered or captured.
    await button(choosePassword, /^show password$/i).first().click();
    assert.equal(await first.getAttribute("type"), "text");
    await button(choosePassword, /^hide password$/i).first().click();
    assert.equal(await first.getAttribute("type"), "password");
    await first.fill(password);
    const submit = button(choosePassword, /^join zaylist$/i);
    await repeat.fill("deliberately-different");
    await submit.click();
    await choosePassword.getByText("Passwords do not match.", { exact: true }).waitFor();
    await repeat.fill(password);

    // Hold one local registration to check the in-flight state and the retry path.
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    await page.route("**/api/auth/register", async route => {
      await pending;
      await route.fulfill({status: 409, json: {error: "Username already in use"}});
    }, {times: 1});
    try {
      await submit.click();
      await choosePassword.locator('form[aria-busy="true"] .access-primary:disabled').waitFor();
    } finally { release(); }
    await choosePassword.getByText("Username already in use", {exact: true}).waitFor();
    await submit.click();
    const setup = await screen("A05");
    await setup.getByText(/^account settings$/i).waitFor();
    await setup.getByLabel(/^display name$/i).fill(profile.displayName);
    await setup.getByLabel(/about me \(optional\)/i).fill(profile.bio);
    await setup.getByLabel(/pronouns \(optional\)/i).fill(profile.pronouns);
    await button(setup, /^save profile$/i).click();
    await setup.waitFor({state: "hidden"});
    await returned();
    const session = await read("/api/auth/session");
    assert.equal(session.username, username);
    assert.equal(session.displayName, profile.displayName);
    const saved = await read("/api/users/" + username);
    assert.equal(saved.bio, profile.bio);
    assert.equal(saved.pronouns, profile.pronouns);

    // Return through the same public link as a signed-out visitor, then log in for real.
    await ctx.clearCookies();
    await guestStart();
    await button(chooser, /^log in$/i).click();
    await identifier.fill(username);
    await loginPassword.fill(password);
    await button(login, /^log in$/i).click();
    await login.waitFor({state: "hidden"});
    await returned();
    assert.equal((await read("/api/auth/session")).id, session.id);
    assert.equal(await page.locator('[data-access="A05"]').count(), 0, "setup is for first visit only");

    // Verify the consolidated settings path with no saved location permission.
    await page.addInitScript(id => {
      for (const key of ["welcome", "skip"]) localStorage.setItem("zaylist:whats-new:2.0:"+id+":"+key, "1");
      window.locationRequests = 0;
      const deny = (_, failure) => {
        window.locationRequests++;
        failure?.({ code: 1, message: "Location declined" });
        return 0;
      };
      Object.defineProperty(navigator, "geolocation", {value:{getCurrentPosition:deny,watchPosition:deny,clearWatch(){}}});
    }, session.id);
    await page.goto("/dashboard?section=settings", {waitUntil:"domcontentloaded"});
    const settings = await screen("A07");
    const back = page.locator(".z2-account-return");
    assert.deepEqual(await back.evaluate(el => {
      const style = getComputedStyle(el);
      return [style.fontFamily.split(",")[0].replaceAll('"', ""), style.fontWeight, style.textTransform,
        Number((parseFloat(style.letterSpacing) / parseFloat(style.fontSize)).toFixed(3))];
    }), ["Barlow Semi Condensed", "700", "uppercase", 0.06]);
    assert.equal(await settings.getByRole("link",{name:"Back to profile",exact:true}).getAttribute("href"),"/u/"+username);
    assert.match(await settings.getByRole("link",{name:"Edit profile",exact:true}).getAttribute("href"), /builder=profile/);
    await button(settings,/change password/i).click();
    await recovery.waitFor();
    await button(recovery,/back to settings/i).click();
    await recovery.waitFor({state:"hidden"});
    await button(settings,/location privacy/i).click();
    const area = settings.locator('[data-access="U84"]');
    await area.waitFor();
    assert.equal(await page.evaluate(()=>window.locationRequests),0);
    const service = width===320 ? "Needz" : "Placez";
    await area.getByRole("link",{name:"Browse "+service}).click();
    await page.locator('.mobile-home[data-room="'+service.toLowerCase()+'"]').waitFor();
    assert.equal(await page.evaluate(()=>window.locationRequests),0,"browse by area must not request GPS");
    assert.equal(resets, 2);
    await ctx.close();
  });
}
