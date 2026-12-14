import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { chromium } from 'playwright';

// Set ZAYLIST_LOCAL_PREVIEW to a built Express server with a disposable DB.
// No synthetic responses. The member case registers a local account.
const base = process.env.ZAYLIST_LOCAL_PREVIEW;
const rooms = [
  'hub', 'placez', 'afterz', 'outzide', 'zaydark', 'mizzed', 'ridez',
  'houz', 'needz', 'gigz', 'boardz', 'scenez', 'eventz',
];
const tabs = {
  afterz: /^Invites$/i, outzide: /^Trail Mate$/i, zaydark: /^Nights$/i,
  mizzed: /^7 days$/i, houz: /^Rooms$/i, gigz: /^Find work$/i,
  boardz: /^Sellz$/i, scenez: /^Chats$/i, eventz: /^This weekend/i,
};
const legacy = 'header.site-header, nav.z-mobile-dock, [aria-label="Site mobile navigation"], .site-hub-mobile-bar, .production-chrome';
const navigation = { waitUntil: 'domcontentloaded' };

async function drag(touch, target, dx, dy) {
  const box = await target.boundingBox();
  for (let i = 0; i <= 6; i++) {
    const x = box.x + box.width / 2 + dx * (i / 6 - 0.5);
    const y = box.y + box.height / 2 + dy * (i / 6 - 0.5);
    await touch.send('Input.dispatchTouchEvent', {
      type: i === 0 ? 'touchStart' : 'touchMove', touchPoints: [{ x, y }],
    });
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function localMember(context) {
  const html = await context.request.get('/b/', { maxRedirects: 0 });
  assert.equal(html.status(), 200);
  assert.match(await html.text(), /window\.__PDX_LOCAL_PREVIEW__=1/);
  const username = 'journey' + randomBytes(6).toString('hex');
  const signup = await context.request.post('/api/auth/register', {
    maxRedirects: 0,
    data: { username, email: username + '@preview.invalid', password: randomBytes(20).toString('hex'),
      agreedToCommunityStandards: true },
  });
  assert.equal(signup.status(), 200);
  const session = await context.request.get('/api/auth/session');
  const profile = await session.json();
  assert.equal(profile.username, username);
  // Exercise the drawers without the first-run dialog and world tips.
  await context.addInitScript(id => {
    for (const key of ['welcome', 'skip']) localStorage.setItem('zaylist:whats-new:2.0:' + id + ':' + key, '1');
  }, profile.id);
}

for (const member of [false, true]) {
  test('phone journeys through all 13 worlds as ' + (member ? 'member' : 'guest'), {
    timeout: 360_000, skip: !base && 'Set ZAYLIST_LOCAL_PREVIEW to an isolated local build',
  }, async t => {
    assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
    const browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    t.after(() => browser.close());
    const context = await browser.newContext({
      baseURL: base, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      reducedMotion: 'reduce', serviceWorkers: 'block',
    });
    if (member) await localMember(context);
    const page = await context.newPage();
    await isolateMobilePreview(page);
    page.setDefaultTimeout(22_000);
    const errors = [];
    page.on('pageerror', e => errors.push([page.url(), e.message]));
    const touch = await context.newCDPSession(page);
    const picker = page.getByRole('slider', { name: 'Choose a world' });
    // The center of the rim is now a native Open/Close link above the swipe rail.
    const openSelected = page.locator('.mobile-home__band').getByRole('link', { name: /^Open /i });
    const home = page.getByRole('navigation', { name: 'Explore Portland' });
    const drawer = page.locator('#home-drawer');
    const tour = drawer.locator('.world-tour article[aria-hidden=false]');
    const button = name => drawer.getByRole('button', { name });
    async function roomReady(room) {
      await page.locator('.mobile-home[data-room="' + room + '"] #home-drawer:not([inert])').waitFor();
      assert.equal(new URL(page.url()).searchParams.get('drawer'), room);
      if (room === 'hub') await (member ? drawer.locator('.hb-tabs') : tour).waitFor();
      else if (room === 'placez') await drawer.locator('#pzrFilter').waitFor();
      else if (room === 'ridez') await button(/I need a ride later/i).waitFor();
      else if (room === 'needz') await drawer.getByLabel('Service area').waitFor();
      else await button(tabs[room]).waitFor();
      assert.equal(await page.locator('.mobile-world-dock').count(), 1);
      assert.equal(await page.locator(legacy).filter({ visible: true }).count(), 0, room);
      assert.ok(await drawer.evaluate(node => node.scrollWidth <= node.clientWidth + 1), room + ' fits');
      assert.equal(await picker.getAttribute('aria-valuenow'), String(rooms.indexOf(room) + 1));
    }

    await t.test('Home shortcuts return to the closed drawer', async () => {
      for (const room of ['placez', 'eventz', 'hub']) {
        // Re-enter Home with the picker on Hub, independent of the last world.
        assert.equal((await page.goto('/', navigation)).status(), 200);
        await home.waitFor();
        if (room === 'hub') await (member ? home.getByRole('button', { name: /my hub/i }) : openSelected).tap();
        else await home.locator('a[href$="drawer=' + room + '"]').tap();
        await roomReady(room);
        await page.goBack(navigation);
        await home.waitFor();
      }
    });

    async function pick(room) {
      await page.locator('.mobile-world-dock [aria-haspopup="dialog"]').tap();
      const dialog = page.getByRole('dialog', { name: 'All worlds' });
      const label = { houz: 'My Hoüz', boardz: 'Glitz' }[room] || room;
      await dialog.getByRole('button', { name: new RegExp('^' + label + '$', 'i') }).tap();
      await dialog.waitFor({ state: 'hidden' });
    }

    await t.test('All worlds opens every room from closed Home including the current selection', async () => {
      await page.goto('/', navigation);
      for (const room of rooms) {
        await home.waitFor();
        await pick(room);
        await roomReady(room);
        await page.goBack(navigation);
        await home.waitFor();
      }
    });

    if (!member) await t.test('Explicit world picks open the drawer and Back restores the active Hub tour slide', async () => {
      await page.goto('/?drawer=hub', navigation);
      await roomReady('hub');
      await page.locator('.mobile-world-dock').getByRole('button', { name: 'Next world, Placez' }).tap();
      await drawer.locator('.world-tour article[aria-hidden=false][aria-label="Placez"]').waitFor();
      for (const room of ['placez', 'needz']) {
        await pick(room);
        await roomReady(room);
        await page.goBack(navigation);
        await tour.waitFor();
        assert.equal(await tour.getAttribute('aria-label'), 'Placez');
      }
    });

    if (!member) await t.test('Home tour opens each world and Back restores its slide', async () => {
      await page.goto('/b/', navigation);
      await page.getByRole('button', { name: 'Explore worlds' }).tap();
      await tour.waitFor();
      for (const room of rooms.slice(1)) {
        await button(/^Next world$/i).tap();
        const title = await tour.getAttribute('aria-label');
        await openSelected.tap();
        await roomReady(room);
        await page.goBack(navigation);
        await tour.waitFor();
        assert.equal(await tour.getAttribute('aria-label'), title);
      }
    });

    await t.test('Touch picker cycles through all worlds without leaving the drawer', async () => {
      await page.goto('/b/', navigation);
      await home.waitFor();
      for (const room of [...rooms.slice(1), 'hub']) {
        // Travel beyond a quarter of the viewport even on a slow renderer.
        await drag(touch, picker, -130, 0);
        await roomReady(room);
      }
      await page.goBack(navigation);
      await home.waitFor();
    });

    for (const room of rooms) await t.test(room + ' direct GET, refresh and interaction', async () => {
      const path = '/b?drawer=' + room;
      assert.equal((await page.goto(path, navigation)).status(), 200);
      await roomReady(room);
      assert.equal((await page.reload(navigation)).status(), 200);
      await roomReady(room);
      if (room === 'hub' && !member) {
        await button(/^Sign up for Zaylist$/i).tap();
        await page.getByRole('dialog').getByText('Your account', { exact: true }).waitFor();
      } else if (room === 'placez') {
        const filter = drawer.locator('#pzrFilter');
        await filter.tap();
        assert.equal(await filter.getAttribute('aria-expanded'), 'true');
      } else if (room === 'ridez') {
        await button(/I need a ride later/i).tap();
        await button('Change ride type').waitFor();
      } else if (room === 'needz') {
        await drag(touch, drawer, 0, -220);
        await page.waitForFunction(() => document.getElementById('home-drawer')?.scrollTop > 0);
        assert.equal(new URL(page.url()).searchParams.get('drawer'), 'needz');
      } else {
        const control = button(room === 'hub' ? /^Updates/i : tabs[room]);
        await control.tap();
        assert.equal(await control.getAttribute('aria-pressed'), 'true');
      }
      assert.equal(await page.locator(legacy).filter({ visible: true }).count(), 0, room);
    });
    assert.deepEqual(errors, []);
  });
}
