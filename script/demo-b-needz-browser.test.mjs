import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";

const base = process.env.ZAYLIST_LOCAL_PREVIEW;
test("2.0 Needz support stays in one drawer on direct entry, reload, taps and Back", {
  skip: !base && "Set ZAYLIST_LOCAL_PREVIEW to the built local app",
  timeout: 120_000,
}, async () => {
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      reducedMotion: "reduce", serviceWorkers: "block",
    });
    await isolateMobilePreview(page);
    page.setDefaultTimeout(15_000);
    const open = async path => {
      const response = await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded" });
      assert.equal(response?.status(), 200, path);
    };
    const room = page.locator('#home-drawer [data-bdis="needz"]');
    const search = room.getByRole("searchbox", { name: "Search services or organizations" });
    const back = room.getByRole("button", { name: "Back to resources" });
    const checkRoom = async () => {
      await room.waitFor();
      assert.equal(await page.locator("#home-drawer").count(), 1);
      assert.equal(await page.locator('header.site-header, nav.z-mobile-dock, [aria-label="Site mobile navigation"]').count(), 0);
      assert.ok(await room.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
    };
    // Check the destination of each action without initiating a call or a text.
    const talk = async () => {
      await room.locator('#talk-988 a[href="tel:988"]').waitFor();
      await room.locator('#talk-988 a[href="sms:988"]').waitFor();
      await room.locator('a[href="sms:678678?body=START"]').waitFor();
      await checkRoom();
    };
    await open("/needz?door=talk");
    await talk();
    assert.equal((await page.reload({ waitUntil: "domcontentloaded" }))?.status(), 200);
    await talk();
    await page.getByRole("button", { name: "Search Zaylist" }).tap();
    await page.getByRole("combobox", { name: "Search all of Zaylist" }).fill("Q Center");
    await page.getByRole("option", { name: /^Q Center/i }).first().tap();
    await page.getByRole("dialog").getByRole("heading", { name: "Q Center", exact: true }).waitFor();
    await page.getByRole("button", { name: "Close resource" }).tap();
    await talk();
    await back.tap();
    await search.waitFor();

    await open("/b/?drawer=needz");
    await room.getByRole("link", { name: "Talk to someone", exact: true }).tap();
    await talk();
    await page.goBack();
    await search.fill("urgent help");
    await room.getByRole("link", { name: "Open crisis lines and support options" }).tap();
    await talk();
    assert.equal(new URL(page.url()).searchParams.has("q"), false);
    await back.tap();
    assert.equal(await search.inputValue(), "urgent help");

    await room.getByRole("link", { name: "Urgent help", exact: true }).tap();
    await room.locator('a[href="tel:911"]').waitFor();
    await room.locator('a[href="sms:911"]').waitFor();
    const help = room.getByRole("region", { name: "Urgent help across Oregon" });
    await help.locator('a[href="tel:988"]').waitFor();
    await help.locator('a[href="sms:988"]').waitFor();
    await help.locator('a[href="https://988lifeline.org/chat/"]').waitFor();
    await checkRoom();
    await page.goBack();
    assert.equal(await search.inputValue(), "urgent help");
    await open("/needz?door=urgent");
    await help.locator('a[href="sms:988"]').waitFor();
    await checkRoom();
    await open("/resources?door=talk");
    await talk();
    await open("/needz?cat=community,youth");
    await room.getByRole("heading", { name: "Youth & Mentorship + Find Your People" }).waitFor();
    await open("/needz?resource=q-center");
    await page.getByRole("dialog").getByRole("heading", { name: "Q Center", exact: true }).waitFor();
    await page.getByRole("button", { name: "Close resource" }).tap();
    await search.waitFor();
    await checkRoom();

    for (const world of ["placez", "zaydark"]) {
      await open("/b/?drawer=" + world);
      await page.locator("#home-drawer").getByRole("link", { name: /^Needz/i }).tap();
      await search.waitFor();
      await checkRoom();
      await page.goBack();
      await page.locator(`.mobile-home[data-room="${world}"]`).waitFor();
    }
  } finally {
    await browser.close();
  }
});
