import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";
import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';

// Run with the built Express preview (npm run preview:local). Do not intercept
// documents: the HTTP status on a cold request is part of the contract.
const base = process.env.ZAYLIST_LOCAL_PREVIEW;
const legacy = 'header.site-header, nav.z-mobile-dock, [aria-label="Site mobile navigation"]';
const browserArgs = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

test('2.0 phone: Flyer Wall, account routes and both maps own their chrome', {
  skip: !base && 'Set ZAYLIST_LOCAL_PREVIEW to the built local app',
  timeout: 120_000,
}, async () => {
  const server = new URL(base);
  assert.ok(['localhost', '127.0.0.1'].includes(server.hostname), 'Use only an isolated local preview');
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: browserArgs,
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    // Keep the built preview isolated. A live closures refresh fans out to third-party sites.
    await page.route(url => /^https?:$/.test(url.protocol) &&
      (url.origin !== new URL(base).origin || url.pathname === "/api/outz/closures"), route => route.abort("blockedbyclient"));
    await isolateMobilePreview(page);
    page.setDefaultTimeout(20_000);
    const open = async (url) => {
      const response = await page.goto(new URL(url, base).href, { waitUntil: 'domcontentloaded' });
      assert.equal(response?.status(), 200, url);
    };
    const noChrome = async () => assert.equal(await page.locator(legacy).count(), 0);
    const absent = await page.request.get(new URL('/__unregistered-flyer-wall', base).href);
    assert.equal(absent.status(), 404);
    await open('/flyer-wall');
    await page.getByRole('region', { name: 'Flyer Wall', exact: true }).waitFor();
    assert.equal(await page.locator('.dbfw-grid').count(), 1);
    assert.equal(await page.getByRole('searchbox', { name: 'Search flyers' }).count(), 0);
    await noChrome();
    await page.getByRole('link', { name: 'Back', exact: true }).click();
    assert.equal(new URL(page.url()).pathname, '/b');
    assert.equal(new URL(page.url()).searchParams.get('drawer'), 'eventz');
    await page.goBack();
    await page.getByRole('region', { name: 'Flyer Wall', exact: true }).waitFor();
    await noChrome();
    await open('/settings/notifications');
    await page.getByRole('link', { name: 'Back to Hub' }).waitFor();
    await noChrome();
    const oneDrawer = async room => {
      await page.locator(`.mobile-home[data-full-map="${room}"]`).waitFor();
      assert.equal(await page.locator('.mobile-home__sheet').count(), 1);
      assert.equal(await page.locator('[data-mode-switcher], .drawer-toggle, #discovery-drawer, .map-room-drawer').count(), 0);
      await noChrome();
    };
    for (const route of ['/outzide', '/outzide?mapRoom=outzide']) {
      await open(route);
      await page.locator('.outz-new-canvas .maplibregl-canvas').waitFor();
      await oneDrawer('outzide');
      const settings = page.getByRole('button', { name: 'Map settings', exact: true });
      assert.equal(await settings.count(), 1);
      await settings.tap();
      await page.getByRole('combobox', { name: 'National forest or area' }).waitFor();
      await page.getByRole('button', { name: 'Done', exact: true }).tap();
      assert.equal(await page.locator('.maplibregl-ctrl-zoom-in').count(), 1);
      assert.equal(await page.locator('.maplibregl-ctrl-zoom-out').count(), 1);
    }
    for (const route of ['/placez/map?mode=mapz&mapRoom=placez', '/placez/map', '/mapz']) {
      await open(route);
      await page.locator('.zaylist-maps-root .map-controls').waitFor();
      await oneDrawer('placez');
      assert.equal(await page.locator('.map-controls').count(), 1);
      const toggle = page.getByRole('button', {name:'Show map controls', exact:true});
      if (await toggle.isVisible()) await toggle.tap();
      for (const name of ['Zoom in', 'Zoom out', 'Use my location']) {
        assert.equal(await page.locator(`.map-controls button[aria-label="${name}"]`).count(), 1);
      }
    }
  } finally {
    await browser.close();
  }
});
