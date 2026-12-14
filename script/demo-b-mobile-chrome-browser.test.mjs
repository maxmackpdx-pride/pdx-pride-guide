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

test('drawer height keeps the world selected, diagonal drags do nothing, and guest Inbox uses the 2.0 panel', {
  skip: !base && 'Set ZAYLIST_LOCAL_PREVIEW to the built local app',
  timeout: 60_000,
}, async t => {
  const server = new URL(base);
  assert.ok(['localhost', '127.0.0.1'].includes(server.hostname));
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: browserArgs,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: {width:390, height:844}, isMobile:true, hasTouch:true, reducedMotion:'reduce',
    serviceWorkers:'block',
  });
  await isolateMobilePreview(page);
  const href = new URL('/b/?drawer=gigz', base).href;
  assert.equal((await page.goto(href)).status(), 200);
  const home = page.locator('.mobile-home[data-room="gigz"]');
  const grip = home.locator('.mobile-home__grip');
  const sheet = home.locator('.mobile-home__sheet');
  await grip.waitFor();
  const initial = await sheet.getAttribute('data-stop');
  assert.equal(initial, 'half');
  const touch = await page.context().newCDPSession(page);
  const swipe = async (dx, dy, target = grip) => {
    const box = await target.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await touch.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x,y}]});
    for (const step of [.15, .4, 1]) {
      await touch.send('Input.dispatchTouchEvent', {
        type:'touchMove', touchPoints:[{x:x + dx * step,y:y + dy * step}],
      });
    }
    await touch.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
  };
  await swipe(90, 90);
  assert.equal(await sheet.getAttribute('data-stop'), initial);
  assert.equal(page.url(), href);
  const picker = home.locator('.mobile-world-dock [aria-haspopup="dialog"]');
  await swipe(90, -90, picker);
  assert.equal(page.url(), href);
  assert.equal(await page.getByRole('dialog', {name:'All worlds'}).count(), 0);
  await swipe(0, 290);
  assert.equal(await sheet.getAttribute('data-stop'), 'peek');
  assert.equal(page.url(), href);
  await swipe(0, -400);
  assert.equal(await sheet.getAttribute('data-stop'), 'full');
  assert.equal(page.url(), href);
  await home.getByRole('button', {name:'Sign in to open inbox'}).tap();
  const inbox = home.locator('.b-inbox--world');
  await inbox.getByRole('tab', {name:'Chats', exact:true}).waitFor();
  await inbox.getByRole('tab', {name:'Notifications', exact:true}).tap();
  await inbox.getByText('Sign in to open notifications.').waitFor();
  await inbox.getByRole('button', {name:'Close inbox', exact:true}).tap();
  assert.equal(page.url(), href);
  assert.equal(await page.locator(legacy).count(), 0);

  assert.equal((await page.goto(new URL('/b/?drawer=glitz', base).href)).status(), 200);
  await page.locator('.mobile-home[data-room=boardz] .mobile-home__sheet[data-stop=full]').waitFor();
  assert.equal((await page.goto(new URL('/inbox?thread=example', base).href)).status(), 200);
  await page.locator('.b-inbox--world').getByRole('tab', {name:'Chats', exact:true}).waitFor();
  assert.equal(await page.locator(legacy).count(), 0);
});
