// Local browser with synthetic assignments, attendees, shifts and passes only.
import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW,
  output = process.env.V9_SCREENSHOTS;
test(
  "Eventz B44–50 keeps performer, door, bar and attendee access separate",
  {
    timeout: 240000,
    skip: (!baseURL || process.env.LOCAL_PREVIEW !== "1") && "Local preview only",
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
      isMobile: true,
      hasTouch: true,
      reducedMotion: "reduce",
      serviceWorkers: "block",
      timezoneId: "America/Los_Angeles",
    });
    await isolateMobilePreview(page);
    const errors = [],
      writes = [];
    page.setDefaultTimeout(30000);
    page.on("pageerror", (e) => errors.push(e.message));
    t.after(async () => {
      if (!t.passed) {
        t.diagnostic(page.url() + " " + (await page.locator("body").innerText()).slice(-1000));
        if (output) await page.screenshot({ path: join(output, "eventz-night-failed.png") });
      }
      await browser.close();
      assert.deepEqual(errors, []);
    });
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
    let night = "operator",
      staff = [],
      scans = 0;
    let readGate,
      emptyAssignments = false,
      emptyPool = false;
    const workspace = "/api/hub/workspace";
    function pauseRead(url) {
      let resume;
      const wait = new Promise((resolve) => {
        resume = resolve;
      });
      readGate = { url, wait };
      return () => {
        readGate = undefined;
        resume();
      };
    }
    const event = { id: 7, title: "Phase", venueName: "Alder Hall", dateStart: "2026-12-26T21:00:00" };
    const path = "/api/events/7/zaylist/night",
      push = "/api/hub/push/events/7/",
      scan = "/api/zaylist/scan";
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
      for (const id of [912, 913, 914, 915])
        for (const key of ["welcome", "skip"])
          localStorage.setItem("zaylist:whats-new:2.0:" + id + ":" + key, "1");
      // Hold camera permission locally, then reject the request without accessing a real camera.
      window.attempts = 0;
      Object.defineProperty(navigator, "mediaDevices", {
        value: {
          getUserMedia: () =>
            new Promise((_, reject) => {
              window.attempts++;
              window.denyCamera = () => reject(new Error("Camera unavailable"));
            }),
        },
      });
    });
    await page.route("**/api/**", async (route) => {
      const req = route.request(),
        url = new URL(req.url()).pathname;
      if (req.method() !== "GET") {
        if (url.startsWith("/api/hub/push") || url.startsWith(path) || url.startsWith(scan)) {
          const body = req.postDataJSON();
          writes.push({ url, body, night });
          if (url === push + "preview")
            return route.fulfill({ json: { requestKey: "preview", reachable: 21, title: "Phase", ...body } });
          if (url === push + "send") return route.fulfill({ json: receipt, status: 202 });
          if (url === path + "/assignments") staff = [{ username: body.username, role: body.role }];
          if (url === scan)
            return route.fulfill({
              json:
                ++scans === 1
                  ? { result: "admitted" }
                  : { result: "already-in", firstScan: { at: "2026-12-27 04:04:00" } },
            });
          if (url === scan + "/inspect")
            return route.fulfill({ json: { drinks: [{ id: 1, kind: "comp", remaining: 1 }] } });
          if (url === scan + "/drink") return route.fulfill({ json: { remaining: 0, drinks: [] } });
        }
        return route.fulfill({ json: { ok: true } });
      }
      const operator = night === "operator";
      if (readGate?.url === url) {
        await readGate.wait;
        return route.fulfill({ status: 403, json: { error: "Assignment unavailable" } });
      }
      const fixture = {
        "/api/auth/session": {
          ...member,
          id: operator ? 912 : night === "door" ? 913 : night === "bar" ? 914 : 915,
        },
        "/api/home/stats": {},
        "/api/hub/feed": { items: [], nextCursor: null },
        "/api/hub/workspace": {
          events: emptyAssignments
            ? []
            : [
                {
                  ...event,
                  role: night || "Talent",
                  night,
                  canManageTeam: operator,
                  canManageList: operator,
                  canEditEvent: operator,
                },
              ],
          venues:
            operator && !emptyAssignments
              ? [{ id: 42, name: "Alder Hall", type: "venue", eventIds: [7] }]
              : [],
          personal: {},
        },
        "/api/hub/deck": { events: [], places: [] },
        "/api/me/zaylist": { entries: [] },
        "/api/messages/unread-count": { count: 0 },
        "/api/hub/work-inbox": { items: [] },
        "/api/inbox/delivery": { items: [] },
        "/api/hub/push": { allowed: operator && !emptyAssignments },
        [path]: {
          role: night,
          room: "Main room",
          maxCap: 220,
          poolSize: emptyPool ? 0 : 220,
          arrived: emptyPool ? 0 : 141 + Math.min(scans, 1),
          ...(operator
            ? {
                staff,
                canAssign: true,
                gigs: [{ id: 4, title: "Opening DJ" }],
                promoterUsed: 24,
                promoterSpots: 30,
                drinks: 37,
              }
            : {}),
        },
        "/api/hub/push/19/receipt": receipt,
      };
      return route.fulfill({ json: fixture[url] ?? [] });
    });
    const go = (id = 7) =>
      page.goto("/b?drawer=hub&tab=manage&section=events&event=" + id, { waitUntil: "domcontentloaded" });
    const card = page.locator(".venue-desk[data-venue]");
    const button = (name) => card.getByRole("button", { name });
    const manage = page.locator(".v9-manage");
    async function state(code, text) {
      const notice = manage.getByText(text).first();
      await notice.waitFor();
      assert.equal(await card.count(), 0, "No stale event or roster during " + code);
      await page.evaluate(() => document.fonts.ready);
      for (const width of [320, 402]) {
        await page.setViewportSize({ width, height: 874 });
        await manage.evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" }));
        assert.ok(await notice.isVisible());
        if (output) await page.screenshot({ path: join(output, "eventz-" + code + "-" + width + ".png") });
      }
    }
    async function check(code, proof = code) {
      await page.locator('[data-venue="' + code + '"]').waitFor();
      await page.evaluate(() => document.fonts.ready);
      for (const width of [320, 402]) {
        await page.setViewportSize({ width, height: 874 });
        await card.evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" }));
        const ok = await card.evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth + 1 &&
            [...el.querySelectorAll("button,a")]
              .filter((b) => b.getBoundingClientRect().height > 0)
              .every((b) => {
                const s = getComputedStyle(b);
                return (
                  b.getBoundingClientRect().height >= 44 &&
                  s.fontFamily.includes("Barlow Semi Condensed") &&
                  s.fontWeight === "700" &&
                  s.textTransform === "uppercase" &&
                  Math.abs(parseFloat(s.letterSpacing) / parseFloat(s.fontSize) - 0.06) < 0.002
                );
              }),
        );
        assert.ok(ok, code + " layout and type " + width);
        if (code === "B46" && proof !== "B46-opening") {
          const hint = card.getByText(/Camera scanning is not available/i);
          await hint.waitFor();
          assert.ok(
            await hint.evaluate(
              (el) =>
                el.scrollWidth <= el.clientWidth + 1 &&
                el.scrollHeight <= el.clientHeight + 1 &&
                getComputedStyle(el).whiteSpace !== "nowrap",
            ),
            "Manual entry instructions must wrap in full at " + width,
          );
        }
        if (output) await page.screenshot({ path: join(output, "eventz-" + proof + "-" + width + ".png") });
      }
    }
    const releaseAccess = pauseRead(workspace);
    await go();
    await state("B44-loading", /Loading team access/i);
    releaseAccess();
    await state("B44-retry", /Access unavailable/i);
    await manage.getByRole("button", { name: /try again/i }).click();
    await button(/preview attendee update/i).waitFor();
    await check("B44");
    await button(/preview attendee update/i).click();
    const body = "Phase doors open at 8 PM. The show starts at 9 PM.";
    await card.getByLabel("Message").fill(body);
    await check("B48");
    assert.match(await card.innerText(), /Phase attendees/i);
    await button(/Preview update/i).click();
    await check("B49");
    assert.deepEqual(writes, [{ url: push + "preview", body: { body }, night }]);
    await button(/Back to draft/i).click();
    assert.equal(await card.getByLabel("Message").inputValue(), body);
    await button(/Preview update/i).click();
    await button(/Confirm send/i).click();
    await check("B50");
    assert.deepEqual(writes.slice(1), [
      writes[0],
      { url: push + "send", body: { requestKey: "preview", body }, night },
    ]);
    await button(/Back to Phase/i).click();
    const releaseRoster = pauseRead(path);
    await button(/^Run tonight$/i).click();
    await state("B45-loading", /Loading team access/i);
    releaseRoster();
    await state("B45-retry", /Team access unavailable/i);
    await manage.getByRole("button", { name: /try again/i }).click();
    await check("B45");
    await button(/Staff assignments/i).click();
    await card.getByLabel("Member username").fill("sam");
    await button(/Assign shift/i).click();
    await card.getByText(/Staff assignments updated/i).waitFor();
    assert.deepEqual(writes[3], {
      url: path + "/assignments",
      body: { username: "sam", role: "door", previous: null },
      night,
    });
    await check("B47");
    await button(/Back to Run tonight/i).click();
    await button(/^Door team$/i).waitFor();
    night = "door";
    await go();
    await button(/Door check/i).click();
    await page.waitForFunction(() => window.attempts > 0);
    await card.locator("video").waitFor({ state: "attached" });
    await check("B46", "B46-opening");
    await page.evaluate(() => window.denyCamera());
    await card.getByText(/Camera scanning is not available/i).waitFor();
    await check("B46", "B46-camera");
    const attempts = await page.evaluate(() => window.attempts);
    await button(/Retry camera/i).click();
    await page.waitForFunction((before) => window.attempts > before, attempts);
    await page.evaluate(() => window.denyCamera());
    await card.getByText(/Camera scanning is not available/i).waitFor();
    const checkCode = async () => {
      await card.getByLabel("Entry code").fill("fixture-pass");
      await button(/Check code/i).click();
    };
    await checkCode();
    await card.getByText(/Entry recorded/i).waitFor();
    await checkCode();
    await card.getByText(/Already used/i).waitFor();
    assert.match(await card.innerText(), /142 of 220/);
    assert.doesNotMatch(
      await card.innerText(),
      /drink|bar team|promoter|staff assignments|open linked|message|pay/i,
    );
    assert.deepEqual(
      writes.slice(4),
      Array(2).fill({ url: scan, body: { token: "fixture-pass", eventId: 7 }, night }),
    );
    await check("B46");
    emptyPool = true;
    await go();
    await button(/Door check/i).click();
    await card.getByText(/No guest spots allocated/i).waitFor();
    await page.waitForFunction(() => window.attempts > 0);
    await page.evaluate(() => window.denyCamera());
    await check("B46", "B46-empty");
    emptyPool = false;
    night = "bar";
    await go();
    await button(/Bar service/i).click();
    await page.waitForFunction(() => window.attempts > 0);
    await page.evaluate(() => window.denyCamera());
    await checkCode();
    await button(/Serve comp/i).click();
    await card.getByText(/Drink redeemed/i).waitFor();
    assert.doesNotMatch(await card.innerText(), /door team|staff assignments|headcount/i);
    assert.deepEqual(
      writes.slice(6).map((w) => w.url),
      [scan + "/inspect", scan + "/drink"],
    );
    night = null;
    await go();
    await card.getByText("My guest spots", { exact: true }).waitFor();
    assert.doesNotMatch(await card.innerText(), /Door check|bar service|Run tonight|preview attendee/i);
    await go(999);
    await page.getByText("This assignment is unavailable.", { exact: true }).first().waitFor();
    assert.equal(await card.count(), 0);
    emptyAssignments = true;
    await go();
    await state("B44-empty", /No assigned events/i);
    assert.equal(writes.length, 8, "Read and camera retries must never admit anyone or send another alert");
  },
);
