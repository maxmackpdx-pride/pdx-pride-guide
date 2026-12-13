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
    page.setDefaultTimeout(20_000);
    const open = async (url) => {
      const response = await page.goto(new URL(url, base).href, { waitUntil: 'domcontentloaded' });
      assert.equal(response?.status(), 200, url);
    };
    const noChrome = async () => assert.equal(await page.locator(legacy).filter({ visible: true }).count(), 0);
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
    await open('/outzide?mapRoom=outzide');
    await page.locator('.mobile-home[data-full-map="outzide"]').waitFor();
    await page.getByRole('button', { name: 'Map settings', exact: true }).waitFor();
    assert.equal(await page.getByRole('radiogroup', { name: 'Map modes' }).count(), 0);
    await noChrome();
    await open('/placez/map?mode=mapz&mapRoom=placez');
    await page.locator('.zaylist-maps-root header.production-chrome[data-map-host-chrome="retired"]').waitFor({ state: 'attached' });
    await page.locator('body > nav.z-mobile-dock[data-map-host-chrome="retired"][inert]').waitFor({ state: 'attached' });
    await page.locator('.mobile-home[data-full-map="placez"]').waitFor();
    assert.equal(await page.getByRole('radiogroup', { name: 'Map modes' }).count(), 0);
    await noChrome();
    await open('/placez/map?mode=mapz');
    await page.locator('.zaylist-maps-root header.production-chrome').waitFor({ state: 'attached' });
    assert.equal(await page.locator('.zaylist-maps-root header.production-chrome').getAttribute('data-map-host-chrome'), null);
  } finally {
    await browser.close();
  }
});
