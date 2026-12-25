import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
const screenshotDir = process.env.V9_SCREENSHOTS;
const glitz = "rgb(212, 175, 55)";
const actions = {
  artitz: "rgb(229, 181, 165)",
  giftz: "rgb(255, 218, 104)",
  sellz: "rgb(224, 229, 236)",
  mine: glitz,
};

test("Glitz keeps its gold label while its exchange actions follow the active market", {
  skip: !baseURL && "Requires a disposable local preview", timeout: 180_000,
}, async t => {
  assert.match(baseURL, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost", "--disable-background-networking", "--disable-webgl"],
  });
  t.after(() => browser.close());
  for (const width of [320, 402]) {
    const ctx = await browser.newContext({
      baseURL, viewport: { width, height: 874 }, isMobile: true, hasTouch: true,
      reducedMotion: "reduce", serviceWorkers: "block",
    });
    const root = await ctx.request.get("/", { maxRedirects: 0 });
    assert.match(await root.text(), /window\.__PDX_LOCAL_PREVIEW__=1/);
    const page = await ctx.newPage();
    await isolateMobilePreview(page);
    const color = el => getComputedStyle(el).color;
    const dock = page.locator(".mobile-world-dock__title");
    await page.goto("/?drawer=glitz", {waitUntil:"domcontentloaded"});
    await page.locator('.mobile-home[data-guest][data-room="boardz"] .mobile-world-dock__title').waitFor();
    assert.equal(await dock.evaluate(color), glitz, "guest label");
    const username = "market" + randomUUID().replaceAll("-", "").slice(0, 10);
    const signup = await ctx.request.post("/api/auth/register", {
      maxRedirects: 0, headers: { Origin: baseURL },
      data: { username, email: username+"@test.invalid", password: randomUUID(), agreedToCommunityStandards: true },
    });
    assert.equal(signup.status(), 200);
    const session = await (await ctx.request.get("/api/auth/session")).json();
    assert.equal(session.username, username);
    await page.addInitScript(id => {
      for (const key of ["welcome","skip"]) localStorage.setItem("zaylist:whats-new:2.0:"+id+":"+key,"1");
    }, session.id);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator(".mobile-home:not([data-guest]) .mbm-segments").waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const [market, expected] of Object.entries(actions)) {
      const tab = page.locator('button[data-metal="'+market+'"]');
      await tab.click();
      const button = page.locator('.mbm [data-section="'+market+'"] .gx-launch button');
      await button.waitFor();
      const actual = await button.evaluate(el => {
        const style = getComputedStyle(el);
        const probe = document.createElement("span");
        probe.style.color = "color-mix(in srgb, " + style.color + " 40%, #000)";
        document.body.append(probe);
        const edge = getComputedStyle(probe).color;
        probe.remove();
        return { label: style.color, border: style.borderTopColor, shadow: style.boxShadow, edge };
      });
      assert.equal(await dock.evaluate(color), glitz, market+" world identity");
      assert.equal(actual.label, expected, market+" label");
      assert.equal(actual.border, expected, market+" outline");
      assert.ok(actual.shadow.includes(actual.edge), market+" shadow must use the local accent: "+actual.shadow);
      const post = page.locator(".mbm-intro .mbm-metal");
      for (const control of [button, post]) {
        const type = await control.evaluate(el => {
          const style = getComputedStyle(el);
          return { font: style.fontFamily.split(",")[0].replaceAll('"',""),
            weight: style.fontWeight, caps: style.textTransform, tracking: parseFloat(style.letterSpacing)/parseFloat(style.fontSize) };
        });
        assert.equal(type.font, "Barlow Semi Condensed");
        assert.equal(type.weight, "700");
        assert.equal(type.caps, "uppercase");
        assert.ok(Math.abs(type.tracking - 0.06) < 0.001);
      }
      assert.deepEqual(await tab.evaluate(el => {
        const style = getComputedStyle(el);
        return [style.fontFamily.split(",")[0].replaceAll('"',""), style.fontSize, style.textTransform];
      }), ["Barlow Condensed", "15px", "uppercase"]);
      assert.ok(await page.locator(".mbm-search input").evaluate(input => {
        const ctx = document.createElement("canvas").getContext("2d");
        ctx.font = getComputedStyle(input).font;
        return ctx.measureText(input.placeholder).width <= input.clientWidth;
      }), market+" search hint must fit at "+width);
      if (screenshotDir) await page.screenshot({path: join(screenshotDir, "glitz-"+market+"-"+width+".png")});
    }
    await page.evaluate(() => document.documentElement.classList.add("calm-mode"));
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".mobile-world-dock__title")).color === "rgb(229, 229, 229)");
    // The detail replaces its tab. Exercise direct links too, without relying
    // on an inherited color from a previously selected tab.
    if (width === 320) {
      const item = { id: 923, userId: 98231, title: "Portland print", description: "Small framed print.",
        createdAt: new Date().toISOString(), neighborhood: "Buckman", category: "Art", photoUrls: [] };
      const fixtures = {
        gifting: { ...item, status: "OPEN", postType: "GIVING" },
        sellz: { ...item, status: "ACTIVE", priceCents: 2000, condition: "Good" },
      };
      for (const [path, row] of Object.entries(fixtures)) {
        await page.route("**/api/"+path, route => route.fulfill({json: [row]}));
        await page.route("**/api/"+path+"/"+row.id, route => route.fulfill({json: row}));
      }
      for (const market of ["artitz", "giftz", "sellz"]) {
        const board = market === "giftz" ? "giftz" : "sellz";
        const query = new URLSearchParams({drawer:"glitz", board, post:board+":"+item.id, listing:"1"});
        if (market === "artitz") query.set("art", "1");
        await page.goto("/b?"+query, {waitUntil:"domcontentloaded"});
        const detail = page.locator(".mbm-detail");
        const reply = detail.locator("button.mbm-cta");
        await reply.waitFor();
        assert.equal(await detail.getAttribute("data-section"), market);
        assert.deepEqual(await reply.evaluate(el => {
          const style = getComputedStyle(el);
          return [style.backgroundColor, style.backgroundImage];
        }), [actions[market], "none"], market+" reply");
        assert.equal(await detail.locator(".mbm-copy h2").evaluate(el => getComputedStyle(el).textTransform), "uppercase");
      }
    }
    await ctx.close();
  }
});
