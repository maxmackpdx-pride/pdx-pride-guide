// All rides, people and API writes below are intercepted in a local mobile preview.
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { join } from "node:path";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";
const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW,
  dir = process.env.V9_PROOF_DIR || process.env.V9_SCREENSHOTS;
const day = "2026-12-26",
  depart = Date.parse(day + "T20:20:00-08:00"),
  start = Date.parse(day + "T20:45:00-08:00");
const member = {
  id: 912,
  username: "Sam",
  displayName: "Sam",
  email: "sam@demo.invalid",
  accountStatus: "active",
  avatarChoice: 1,
  communityStandardsAgreedAt: "2026-10-01T00:00:00Z",
  communityStandardsVersion: "2026-07-15",
  isAdmin: false,
  isPrimaryOwner: false,
};
const phase = {
  id: 821,
  title: "Phase",
  venueName: "Alder Hall",
  dateStart: day + "T20:45:00",
  dateEnd: day + "T23:30:00",
  dayOfWeek: "SAT",
  description: "Social dance",
  eventTypes: '["DANCE"]',
  posterImageUrl: null,
  address: "123 Example Street",
  lat: 45.52,
  lng: -122.67,
  admission: "FREE",
  ageRequirement: "21_PLUS",
  status: "LIVE",
  isPublic: true,
  isPrivate: false,
};
const plan = "/api/events/821/occurrences/" + day + "/planning",
  offerPath = plan + "/rides",
  ridePath = offerPath + "/301",
  pickup = "/api/ridez/pickups";
const payload = {
  kind: "carpool",
  area: "Central Eastside",
  meeting: "Bay B, south curb",
  leaveBy: depart,
  estimatedArrivalAt: Date.parse(day + "T20:35:00-08:00"),
  seats: 2,
  oneWay: false,
  friendsOnly: true,
};

for (const width of [320, 402])
  test(
    "Ridez offer, driver decisions and proposed pickup at " + width,
    {
      timeout: 205000,
      skip: (!baseURL || process.env.LOCAL_PREVIEW !== "1") && "Local preview only",
    },
    async (t) => {
      assert.match(baseURL, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
      const browser = await chromium.launch({
        executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
        args: ["--disable-webgl", "--disable-background-networking"],
      });
      const page = await browser.newPage({
        baseURL,
        viewport: { width, height: 874 },
        isMobile: true,
        hasTouch: true,
        serviceWorkers: "block",
        reducedMotion: "reduce",
        timezoneId: "Asia/Tokyo",
      });
      const errors = [],
        writes = [];
      t.after(async () => {
        if (!t.passed) {
          t.diagnostic(page.url() + " " + (await page.locator("body").innerText()).slice(-1120));
          if (dir) await page.screenshot({ path: join(dir, "ridez-driver-failed-" + width + ".png") });
        }
        await browser.close();
        assert.deepEqual(errors, []);
      });
      page.setDefaultTimeout(32000);
      page.on("pageerror", (e) => errors.push(e.message));
      await isolateMobilePreview(page);
      await page.clock.setFixedTime(new Date(day + "T17:05:00-08:00"));
      await page.addInitScript(() => {
        for (const key of ["welcome", "skip"]) localStorage.setItem("zaylist:whats-new:2.0:912:" + key, "1");
      });
      let offer = false,
        friendsOnly = true,
        approve = false,
        reject = false,
        proposedAt = null,
        fail = width === 320;
      await page.route("**/api/**", (route) => {
        const r = route.request(),
          url = new URL(r.url()),
          path = url.pathname;
        if (r.method() !== "GET") {
          if (path.startsWith(plan) || path.startsWith(pickup)) {
            const body = r.postData() ? r.postDataJSON() : null;
            writes.push({ method: r.method(), path, body, ticket: url.searchParams.get("ticket") });
            if (path === offerPath) {
              if (fail) {
                fail = false;
                return route.fulfill({
                  status: 503,
                  json: { error: "Couldn’t post this offer. Try again." },
                });
              }
              offer = true;
            }
            if (path === ridePath + "/audience") friendsOnly = body.friendsOnly;
            if (path === ridePath + "/requests/21") approve = true;
            if (path === ridePath + "/requests/22") reject = true;
            if (path === pickup + "/seat1") proposedAt = body.proposedAt;
          }
          return route.fulfill({ json: { ok: true } });
        }
        const requests = [
          {
            id: 21,
            username: "Jordan",
            accepted: approve ? 1 : 0,
            ticket: approve ? "current-seat" : "jordan-pending",
          },
          ...(reject ? [] : [{ id: 22, username: "Lee", accepted: 0, ticket: "lee-pending" }]),
        ];
        const ride = {
          id: 301,
          area: payload.area,
          driver: "Sam",
          mine: true,
          remaining: approve ? 1 : 2,
          myRequest: null,
          declined: false,
          ticket: "driver-offer",
          plan: {
            ...payload,
            meetingDisclosure: "authorized-exact",
            friendsOnly,
            publicLandmark: phase.venueName,
            departed: false,
          },
          requests,
          faces: [],
        };
        const seat = {
          id: "seat1",
          offerId: 301,
          driver: true,
          peer: "Jordan",
          eventId: 821,
          day,
          title: "Phase",
          kind: "carpool",
          meeting: payload.meeting,
          ticket: "current-seat",
          version: proposedAt ? 1 : 0,
          eventStartsAt: start,
          pickupAt: depart,
          proposedAt,
          reminderAt: depart - 600000,
          decision: null,
        };
        const fixtures = {
          "/api/auth/session": member,
          "/api/home/stats": {},
          "/api/hub/feed": { items: [], nextCursor: null },
          "/api/hub/workspace": { events: [], venues: [], personal: {} },
          "/api/hub/deck": { events: [], places: [] },
          "/api/me/zaylist": { entries: [] },
          "/api/messages/unread-count": { count: 0 },
          "/api/hub/work-inbox": { items: [] },
          "/api/inbox/delivery": { items: [] },
          "/api/events": [
            phase,
            ...[
              ["Matinee", "10:00", "18:00"],
              ["Encore", "15:00", "16:36"],
              ["Closed", "15:00", "16:35"],
              ["Too early", "17:36", "19:00"],
            ].map(([title, from, until], index) => ({
              ...phase, id: 822 + index, title,
              dateStart: day + "T" + from + ":00", dateEnd: day + "T" + until + ":00",
            })),
          ],
          "/api/events/mine/drawer-plans": { upcoming: [], past: [] },
          "/api/users/me/ride-audience": { enabled: false },
          "/api/ridez/needs/mine/coming": { needs: [] },
          "/api/ridez/needs/mine/responses": { needs: [] },
          "/api/live-position/ride/301": {
            points: [],
            canSend: false,
            opens: start,
            closes: start + 600000,
            now: depart,
            activeUntil: null,
          },
          [plan]: {
            title: "Phase",
            venue: "Alder Hall",
            eventStartsAt: start,
            destination: "Downtown",
            attending: true,
            checked: false,
            open: true,
            gigs: [],
            needs: [],
            rideNeeds: [],
            rides: offer ? [ride] : [],
          },
          [pickup]: approve ? [seat] : [],
        };
        return route.fulfill({ json: fixtures[path] ?? [] });
      });
      const screen = (id) => page.locator('[data-ridez="' + id + '"]');
      const button = (root, name) => root.getByRole("button", { name });
      const panel = page.locator(".event-planning");
      async function shot(id) {
        const el = screen(id);
        await el.waitFor();
        await page.evaluate(() => document.fonts.ready);
        if (id !== "draft") await el.evaluate((n) => n.scrollIntoView({ block: "start", behavior: "instant" }));
        const issues = await el.evaluate((n) => {
          const bad = [];
          if (n.scrollWidth > n.clientWidth + 1 || n.getBoundingClientRect().right > window.innerWidth + 1)
            bad.push("overflow");
          for (const item of n.querySelectorAll("button,h2,h3,strong")) {
            const s = getComputedStyle(item),
              cta = item.matches("button");
            if (
              !s.fontFamily.includes("Barlow Semi Condensed") ||
              s.fontWeight !== (cta ? "700" : "900") ||
              s.textTransform !== "uppercase" ||
              Math.abs(parseFloat(s.letterSpacing) / parseFloat(s.fontSize) - (cta ? 0.06 : 0.015)) > 0.002 ||
              (cta && item.getBoundingClientRect().height < 44)
            )
              bad.push([item.textContent, s.fontFamily, s.fontWeight, s.textTransform, s.letterSpacing]);
            if (cta && ["U57", "draft"].includes(n.dataset.ridez) &&
              (item.getBoundingClientRect().top < 0 || item.getBoundingClientRect().bottom > window.innerHeight))
              bad.push(["clipped action", item.textContent]);
          }
          const action = n.querySelector(".ride-commit,.rz-primary");
          if (!action || getComputedStyle(action).backgroundColor !== "rgb(255, 123, 0)")
            bad.push(["action color", action && getComputedStyle(action).backgroundColor]);
          return bad;
        });
        if (dir) await page.screenshot({ path: join(dir, "ridez-" + id + "-" + width + ".png") });
        assert.deepEqual(issues, [], id + " type, action and overflow at " + width);
      }
      await page.goto("/b?drawer=ridez", { waitUntil: "domcontentloaded" });
      const tabs = page.getByRole("navigation", { name: /Ride type/i });
      await button(tabs, /^Offer seats$/i).waitFor();
      if (!(await page.locator('.mobile-home__sheet[data-stop="full"]').count())) {
        await page.locator(".mobile-home__grip").press("ArrowUp");
        await page.locator('.mobile-home__sheet[data-stop="full"]').waitFor();
      }
      await button(tabs, /^Ride home$/i).click();
      const results = page.locator("button.rz-result");
      await results.filter({ hasText: /Matinee/i }).waitFor();
      assert.deepEqual(await results.locator("strong").allTextContents(), ["Matinee", "Encore"]);
      await button(tabs, /^Offer seats$/i).click();
      const styles = await button(tabs, /^Offer seats$/i).evaluate((el) => {
        const s = getComputedStyle(el);
        return [s.fontFamily.includes("Barlow Condensed"), s.fontSize, s.color];
      });
      assert.deepEqual(styles, [true, "15px", "rgb(255, 123, 0)"]);
      await button(page, /offering a ride later/i).click();
      await page.getByPlaceholder("Search an event or venue").fill("Phase");
      await page.locator("button.rz-result").filter({ hasText: /Phase/i }).click();
      const form = screen("U54"),
        preview = screen("U57");
      const first = form.getByLabel("Friends first"),
        point = form.locator("[name=meeting]"),
        leave = form.locator("[name=leaveBy]"),
        eta = form.locator("[name=estimatedArrivalAt]");
      assert.equal(await first.isChecked(), true);
      await point.fill("Draft only");
      const back = page.locator("[data-ride-back]");
      const prompt = page.getByRole("dialog", { name: /Discard your trip edits/i });
      const keep = button(prompt, /Keep editing/i);
      await back.click();
      await keep.waitFor();
      assert.equal(await keep.evaluate(n => n === document.activeElement), true);
      await shot("draft");
      await keep.click();
      assert.equal(await point.inputValue(), "Draft only");
      await button(panel, /^Departing$/i).click();
      await keep.waitFor();
      await page.keyboard.press("Escape");
      await prompt.waitFor({ state: "hidden" });
      assert.equal(await point.inputValue(), "Draft only");
      await back.click();
      await button(prompt, /^Discard$/i).click();
      await results.filter({ hasText: /Phase/i }).click();
      await form.waitFor();
      assert.equal(await point.inputValue(), "");
      assert.deepEqual(writes, []);
      await form.locator("select[name=area]").selectOption(payload.area);
      await point.fill("Bay B");
      await leave.fill(day + "T20:20");
      await button(form, /Review offer/i).click();
      await preview.waitFor();
      assert.doesNotMatch(await preview.innerText(), /estimated arrival/i);
      await back.click();
      await keep.click();
      await preview.waitFor();
      assert.deepEqual(writes, []);
      await button(preview, /Back to offer/i).click();
      assert.equal(await first.isChecked(), true);
      assert.equal(await point.inputValue(), "Bay B");
      assert.equal(await leave.inputValue(), day + "T20:20");
      await point.fill(payload.meeting);
      await eta.fill(day + "T20:20");
      await button(form, /Review offer/i).click();
      await form.getByRole("alert").waitFor();
      assert.deepEqual(writes, []);
      await eta.fill(day + "T20:35");
      await button(form, /Review offer/i).click();
      await button(preview, /Back to offer/i).click();
      assert.equal(await eta.inputValue(), day + "T20:35");
      await shot("U54");
      await button(form, /Review offer/i).click();
      await shot("U57");
      assert.match(await preview.innerText(), /friends first/i);
      assert.match(await preview.innerText(), /8:20 PM/i);
      assert.match(await preview.innerText(), /8:35 PM/i);
      assert.deepEqual(writes, []);
      if (width === 320) {
        await button(preview, /Offer 2 seats/i).click();
        await panel.getByRole("alert").waitFor();
        assert.equal(offer, false);
        assert.match(await preview.innerText(), /Bay B, south curb/i);
      }
      await button(preview, /Offer 2 seats/i).click();
      await button(panel, /Your ride/i).click();
      assert.deepEqual(
        writes,
        [...Array(width === 320 ? 2 : 1)].map(() => ({
          method: "POST",
          path: offerPath,
          ticket: null,
          body: payload,
        })),
      );
      await button(panel, /Review request from Jordan/i).click();
      await shot("RD1");
      await button(panel, /Back to ride/i).click();
      assert.equal(approve, false);
      await button(panel, /Review request from Lee/i).click();
      await button(panel, /Decline request/i).click();
      await button(panel, /Review request from Jordan/i).click();
      await button(panel, /Confirm seat/i).click();
      await button(panel, /Open to everyone/i).click();
      await button(panel, /^Friends first$/i).waitFor();
      assert.equal(friendsOnly, false);
      await button(panel, /Propose a pickup change/i).click();
      const proposal = screen("RD2");
      await shot("RD2");
      assert.equal(await proposal.getByLabel("Proposed pickup").inputValue(), day + "T20:25");
      assert.match(await proposal.innerText(), /8:15 PM/i);
      await button(proposal, /Keep original time/i).click();
      assert.equal(proposedAt, null);
      await button(panel, /Propose a pickup change/i).click();
      await button(proposal, /Send change/i).click();
      await panel.getByText(/Waiting for Jordan to accept/i).waitFor();
      assert.match(await panel.innerText(), /Pickup at 8:20 PM/i);
      assert.deepEqual(writes.slice(width === 320 ? 2 : 1), [
        { method: "DELETE", path: ridePath + "/requests/22", ticket: "lee-pending", body: null },
        { method: "PUT", path: ridePath + "/requests/21", ticket: "jordan-pending", body: null },
        { method: "PUT", path: ridePath + "/audience", ticket: "driver-offer", body: { friendsOnly: false } },
        {
          method: "POST",
          path: pickup + "/seat1",
          ticket: null,
          body: { action: "propose", version: 0, proposedAt: depart + 300000 },
        },
      ]);
    },
  );
