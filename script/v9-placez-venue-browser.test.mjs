// Local-only production UI. All Placez writes, audience checks and sends end at this fixture.
import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW,
  output = process.env.V9_SCREENSHOTS;
test(
  "Placez B43, H68, H69 and B51–53 keep room editors and venue audiences separate",
  {
    timeout: 240000,
    skip: (!baseURL || process.env.LOCAL_PREVIEW !== "1") && "Only for the local preview",
  },
  async (t) => {
    assert.match(baseURL, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
    const browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      args: ["--disable-webgl", "--disable-background-networking"],
    });
    const page = await browser.newPage({
      baseURL,
      viewport: { width: 402, height: 874 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: "reduce",
      serviceWorkers: "block",
      timezoneId: "America/Los_Angeles",
    });
    const errors = [],
      writes = [];
    t.after(async () => {
      if (!t.passed) {
        t.diagnostic(page.url() + " " + (await page.locator("body").innerText()).slice(-1200));
        if (output) await page.screenshot({ path: join(output, "placez-venue-failed.png") });
      }
      await browser.close();
      assert.deepEqual(errors, []);
    });
    await isolateMobilePreview(page);
    page.on("pageerror", (err) => errors.push(err.message));
    page.setDefaultTimeout(30000);
    let owner = true;
    const member = {
      username: "member",
      displayName: "Jordan",
      email: "guest@localhost.invalid",
      accountStatus: "active",
      communityStandardsAgreedAt: "2026-12-01T00:00:00Z",
      communityStandardsVersion: "2026-07-15",
      isAdmin: false,
      isPrimaryOwner: false,
      avatarChoice: 1,
    };
    const venue = { id: 42, name: "Alder Hall" };
    const room = {
      id: 6,
      name: "East Studio",
      type: "Gallery",
      entrance: "East entrance",
      revision: 1,
      eventIds: [],
    };
    const main = { id: 8, name: "Main room", type: "Stage", entrance: "Lobby", revision: 1, eventIds: [7] };
    const assignmentPath = "/api/hub/workspace/places/42/shows/7";
    const event = {
      id: 7,
      title: "Phase",
      venueName: venue.name,
      canManageTeam: true,
      canManageList: true,
      dateStart: "2026-12-26T21:00:00",
    };
    const roomPath = "/api/hub/workspace/places/42/rooms";
    const pushPath = "/api/hub/push/venues/42/";
    const receipt = {
      id: 19,
      devices: 21,
      queued: 0,
      sending: 0,
      sent: 21,
      skipped: 0,
      unconfirmed: 0,
      failed: 0,
    };
    await page.addInitScript(() => {
      for (const id of [912, 913])
        for (const key of ["welcome", "skip"])
          localStorage.setItem("zaylist:whats-new:2.0:" + id + ":" + key, "1");
    });
    await page.route("**/api/**", (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname;
      if (req.method() !== "GET") {
        if (path.startsWith("/api/hub/push") || path.startsWith("/api/hub/workspace/")) {
          const data = req.postDataJSON();
          writes.push({ path, data, owner });
          if (path === pushPath + "preview")
            return route.fulfill({
              json: { requestKey: "opaque", reachable: 21, title: venue.name, ...data },
            });
          if (path === pushPath + "send") return route.fulfill({ json: receipt, status: 202 });
          if (path === assignmentPath && req.method() === "PATCH") {
            for (const entry of [room, main]) entry.eventIds = data.roomId === entry.id ? [7] : [];
            return route.fulfill({ json: { ok: true } });
          }
          if (path === roomPath + "/6") {
            room.entrance = data.entrance;
            room.revision++;
            return route.fulfill({ json: room });
          }
        }
        return route.fulfill({ json: { ok: true } });
      }
      const fixture = {
        "/api/auth/session": { ...member, id: owner ? 912 : 913 },
        "/api/home/stats": {},
        "/api/hub/feed": { items: [], nextCursor: null },
        "/api/hub/workspace": {
          events: owner ? [event] : [],
          venues: [owner ? { ...venue, type: "venue", eventIds: [7] } : { ...venue, roomOnly: true }],
          personal: {},
        },
        "/api/hub/deck": { events: [], places: [] },
        "/api/me/zaylist": { entries: [] },
        "/api/messages/unread-count": { count: 0 },
        "/api/hub/work-inbox": { items: [] },
        "/api/inbox/delivery": { items: [] },
        "/api/hub/push": { allowed: true },
        [roomPath]: { owner, rooms: owner ? [{ ...room, editorUsername: "jay" }, main] : [room] },
        "/api/hub/push/19/receipt": receipt,
      };
      return route.fulfill({ json: fixture[path] ?? [] });
    });
    const card = page.locator(".venue-desk[data-venue]");
    const button = (name) => card.getByRole("button", { name });
    const go = () => page.goto("/b?drawer=hub&tab=manage&section=venues", { waitUntil: "domcontentloaded" });
    async function check(code) {
      await page.locator('[data-venue="' + code + '"]').waitFor();
      await page.evaluate(() => document.fonts.ready);
      for (const width of [320, 402]) {
        await page.setViewportSize({ width, height: 874 });
        await card.evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" }));
        const ok = await card.evaluate((el) => {
          if (el.scrollWidth > el.clientWidth + 1) return false;
          const title = el.closest(".v9-manage").querySelector("h2");
          const viewport = el.closest(".mobile-home__body");
          if (title.getBoundingClientRect().top < viewport.getBoundingClientRect().top) return false;
          return [...el.querySelectorAll("button,a")].every((control) => {
            const s = getComputedStyle(control);
            return (
              control.getBoundingClientRect().height >= 44 &&
              s.fontFamily.includes("Barlow Semi Condensed") &&
              s.fontWeight === "700" &&
              s.textTransform === "uppercase" &&
              Math.abs(parseFloat(s.letterSpacing) / parseFloat(s.fontSize) - 0.06) < 0.002
            );
          });
        });
        assert.ok(ok, code + " layout, tap size and type at " + width);
        if (output) await page.screenshot({ path: join(output, "placez-" + code + "-" + width + ".png") });
      }
    }
    await go();
    await button(/Notify venue followers/i).waitFor();
    await check("B43");
    assert.match(
      await card.getByRole("link", { name: /Run tonight/i }).getAttribute("href"),
      /section=events&event=7&night=1$/,
    );
    assert.match(
      await card.getByRole("link", { name: /Phase/i }).getAttribute("href"),
      /section=events&event=7$/,
    );
    await button(/Notify venue followers/i).click();
    const body = "Alder Hall opens at 8 PM tonight. Please use the main entrance.";
    await card.getByLabel("Message").fill(body);
    await check("B51");
    assert.deepEqual(writes, []);
    await button(/Preview update/i).click();
    await check("B52");
    assert.deepEqual(writes, [{ path: pushPath + "preview", owner: true, data: { body } }]);
    await button(/Back to draft/i).click();
    assert.equal(await card.getByLabel("Message").inputValue(), body);
    await button(/Preview update/i).click();
    await button(/Confirm send/i).click();
    await check("B53");
    assert.deepEqual(writes.slice(1), [
      writes[0],
      { path: pushPath + "send", owner: true, data: { body, requestKey: "opaque" } },
    ]);
    await button(/Back to Alder Hall/i).click();
    const select = card.getByRole("combobox", { name: "Room", exact: true });
    assert.equal(await select.inputValue(), "8");
    await select.selectOption("6");
    assert.equal(writes.length, 3, "choosing a room alone must never save");
    await button(/Save room/i).click();
    await card.getByText(/Room saved/i).waitFor();
    assert.equal(await select.inputValue(), "6");
    await select.selectOption("");
    await button(/Save room/i).click();
    await card.getByText(/Room saved/i).waitFor();
    assert.equal(await select.inputValue(), "");
    assert.deepEqual(writes.slice(3), [
      { path: assignmentPath, owner: true, data: { roomId: 6, previousRoomId: 8 } },
      { path: assignmentPath, owner: true, data: { roomId: null, previousRoomId: 6 } },
    ]);
    await button(/East Studio/i).click();
    await card.locator("summary").click();
    assert.equal(await card.getByLabel("Editor username").inputValue(), "jay");
    owner = false;
    await go();
    await button(/East Studio/i).waitFor();
    assert.equal(await select.count(), 0);
    assert.doesNotMatch(await card.innerText(), /Night System|notify venue|Venue details|Gigz|add a room/i);
    await button(/East Studio/i).click();
    assert.equal(await card.getByLabel("Editor username").count(), 0);
    const entrance = "East entrance, blue gallery door";
    await card.getByLabel("Proposed directions").fill(entrance);
    await check("H68");
    await button(/Update East Studio only/i).click();
    await check("H69");
    assert.ok((await card.innerText()).includes(entrance));
    assert.deepEqual(writes.slice(5), [
      { path: roomPath + "/6", owner: false, data: { entrance, revision: 1 } },
    ]);
    await button(/Back to review/i).click();
    await button(/blue gallery door/i).waitFor();
  },
);
