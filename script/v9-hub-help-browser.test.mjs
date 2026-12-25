import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
const capture = process.env.V9_SCREENSHOTS;

for (const width of [320, 402])
  test(
    "Help, About and missing links stay in the Hub drawer at " + width,
    {
      timeout: 160000,
      skip: (!baseURL || process.env.LOCAL_PREVIEW !== "1") && "Requires disposable preview",
    },
    async (t) => {
      assert.match(baseURL, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
      const browser = await chromium.launch({
        executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
        args: ["--disable-webgl", "--disable-background-networking"],
      });
      t.after(() => browser.close());
      const page = await browser.newPage({
        baseURL,
        viewport: { width, height: 874 },
        isMobile: true,
        hasTouch: true,
        serviceWorkers: "block",
        reducedMotion: "reduce",
      });
      await isolateMobilePreview(page);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const drawer = page.locator("#home-drawer");
      const proof = async (id, selector) => {
        const panel = page.locator(selector);
        await panel.waitFor();
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await drawer.count(), 1);
        assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), id + " fits");
        if (capture) await page.screenshot({ path: join(capture, "hub-" + id + "-" + width + ".png") });
      };
      const open = async (path) => {
        await page.goto(path, { waitUntil: "domcontentloaded" });
        await drawer.waitFor();
      };
      const home = drawer.locator(".page-recovery");
      const checkActions = async (scope) => {
        const metrics = await scope.evaluateAll((list) =>
          list
            .filter((el) => el.getClientRects().length)
            .map((el) => {
              const s = getComputedStyle(el);
              return [
                s.fontFamily.split(",")[0].replaceAll('"', ""),
                s.fontWeight,
                s.textTransform,
                parseFloat(s.letterSpacing) / parseFloat(s.fontSize),
                el.getBoundingClientRect().height,
              ];
            }),
        );
        assert.ok(metrics.length);
        for (const [family, weight, caps, space, height] of metrics) {
          assert.deepEqual([family, weight, caps], ["Barlow Semi Condensed", "700", "uppercase"]);
          assert.ok(Math.abs(space - 0.06) < 0.001 && height >= 44);
        }
      };
      await open("/missing-v9-bookmark");
      await home.getByRole("link", { name: /open help/i }).waitFor();
      await proof("W059", ".page-recovery");
      await checkActions(home.locator(".pdxBtn"));
      await home.getByRole("link", { name: /open help/i }).tap();
      await drawer.locator(".hub-help-topics").waitFor();
      await drawer.getByText("Access and safety", { exact: true }).first().tap();
      const calm = drawer.getByRole("button", { name: /calm mode/i });
      await calm.tap();
      assert.equal(await calm.getAttribute("aria-pressed"), "true");
      await proof("W058", ".hub-help-topics");
      assert.equal(
        await page.locator(".hub-help").evaluate((el) => getComputedStyle(el).backgroundColor),
        "rgb(0, 0, 0)",
      );
      assert.equal(await drawer.locator(".zl-root:has(.hub-help)").count(), 0);
      await checkActions(drawer.locator(".hub-help-action"));
      await calm.tap();
      await drawer.locator("#guide").evaluate((el) => el.scrollIntoView({ block: "start" }));
      await proof("W058-guide", '.hub-help-guide[aria-label="Walkthrough"]');
      await page.goBack();
      await home.getByRole("link", { name: /return to hub/i }).tap();
      await page.waitForURL((url) => url.searchParams.get("drawer") === "hub");
      await page.locator('.mobile-home[data-room="hub"]').waitFor();
      await open("/about");
      const topics = drawer.locator(".hub-about-topics");
      for (const name of [
        /accounts and posting/i,
        /contact/i,
        /legal/i,
        /access and safety/i,
        /support zaylist/i,
      ]) {
        await topics.waitFor();
        if (!(await topics.evaluate((el) => el.open))) await topics.locator("summary").tap();
        await topics.getByRole("link", { name }).tap();
        const back = drawer.getByRole("link", { name: /back to about/i });
        await back.waitFor();
        if (name.source.includes("support")) {
          await proof("W058-support", '[data-help="support"]');
          await checkActions(drawer.locator(".tip-support__btn"));
        }
        await back.tap();
        await page.waitForURL((url) => url.pathname === "/about");
      }
      await topics.waitFor();
      if (!(await topics.evaluate((el) => el.open))) await topics.locator("summary").tap();
      await proof("W058-about", ".hub-about-topics");
      await checkActions(topics.locator("nav a, nav button"));
      const idea = drawer.locator(".idea-toggle");
      for (const element of [idea.locator(".open-label"), idea.locator(".t b")]) {
        const [family, weight, transform, tracking] = await element.evaluate((el) => {
          const s = getComputedStyle(el);
          return [
            s.fontFamily,
            s.fontWeight,
            s.textTransform,
            parseFloat(s.letterSpacing) / parseFloat(s.fontSize),
          ];
        });
        assert.match(family, /Barlow Semi Condensed/i);
        assert.equal(weight, "700");
        assert.equal(transform, "uppercase");
        assert.ok(Math.abs(tracking - 0.06) < 0.002);
      }
      await topics.getByRole("button", { name: /send feedback/i }).tap();
      const dialog = page.getByRole("dialog", { name: /tech feedback/i });
      await dialog.waitFor();
      await proof("W058-feedback", '[aria-label="Soft launch tech feedback"] > div');
      await checkActions(dialog.locator("button[type=submit]"));
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      await topics.waitFor();
      assert.deepEqual(errors, []);
    },
  );
