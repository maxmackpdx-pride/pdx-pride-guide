import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";

const base = process.env.ZAYLIST_LOCAL_PREVIEW;
test("2.0 Needz support stays in one drawer on direct entry, reload, taps and Back", {
  skip: !base && "Set ZAYLIST_LOCAL_PREVIEW to the built local app",
  timeout: 300_000,
}, async () => {
  assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
  const browser = await chromium.launch({
    args: ["--disable-webgl", "--disable-background-networking"],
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
      const local = room.locator("#talk-15032355333");
      await local.getByText(/Portland local line/).waitFor();
      await local.locator('a[href="tel:15032355333"]').waitFor();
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
    const service = help.locator("article", { hasText: "Call to Safety" });
    await service.locator('a[href="tel:15032355333"]', { hasText: "Local" }).waitFor();
    await service.locator('a[href="tel:18882355333"]', { hasText: "Toll-free" }).waitFor();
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

    await open("/needz?resource=evergreen-urgent-care");
    const calls = page.getByRole("dialog").locator('a[href^="tel:"]');
    await calls.first().waitFor();
    assert.equal(await calls.count(), 1);
    assert.equal(await calls.first().getAttribute("href"), "tel:+15034797713");

    await page.setViewportSize({ width: 320, height: 720 });
    await open("/needz?door=find&community=cascade-aids-project-cap-and-our-house");
    const panel = page.getByRole("dialog");
    await panel.getByRole("heading", { name: "CAP Northwest & Our House", exact: true }).waitFor();
    await panel.locator(".rg-org-locations > summary").tap();
    assert.equal(await panel.locator(".rg-org-locations .rg-org-section").count(), 5);
    await panel.locator('.rg-org-locations a[href="tel:+13609863500"]').waitFor();
    await panel.locator(".rg-org-programs > summary").tap();
    await panel.locator('.rg-org-programs a[href="tel:+15032235907"]').waitFor();
    await panel.locator(".z-community-detail--embedded").waitFor();
    await panel.getByRole("button", { name: "Close resource" }).tap();
    await search.waitFor();
    await open("/needz?community=oregon-pride-in-business");
    await panel.locator('a[href="sms:+19714423224"]').waitFor();
    await panel.locator('a[href="tel:+19714423224"]').waitFor();
    await page.setViewportSize({ width: 390, height: 844 });

    await open("/b/?drawer=placez");
    await page.locator("#home-drawer").getByRole("link", { name: /^Needz/i }).tap();
    await search.waitFor();
    await checkRoom();
    await page.goBack();
    await page.locator('.mobile-home[data-room="placez"]').waitFor();
    // ZayDark intentionally no longer promotes Needz on its front.
    await open("/b/?drawer=zaydark");
    const dark = page.locator("#home-drawer .zd-live-room");
    await dark.getByRole("button", { name: /^sign in$/i }).waitFor();
    assert.equal(await dark.getByRole("button", { name: /City Chat/i }).count(), 0);
    assert.equal(await page.locator("#home-drawer").getByRole("link", { name: /^Needz/i }).count(), 0);
    await page.setViewportSize({ width: 1366, height: 900 });
    await open("/needz?need=food");
    await page.locator("#needz-food-zip").fill("97205");
    assert.equal(await page.locator("#needz-food-zip").inputValue(), "97205");
    await open("/needz?need=talk");
    const discovery = page.locator("#needz-talk");
    for (const href of ["tel:988", "sms:988", "https://988lifeline.org/chat/"]) {
      await discovery.locator('a[href="' + href + '"]').waitFor();
    }
    await open("/needz?door=urgent");
    await help.locator('a[href="tel:988"]').waitFor();
    await checkRoom();
    await back.click();
    await search.waitFor();
    await checkRoom();
  } finally {
    await browser.close();
  }
});
