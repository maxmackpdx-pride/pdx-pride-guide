import { chromium } from "playwright";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";
const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW,
  out = process.env.V9_SCREENSHOTS;
const day = "2027-02-13";
const at = (time) => Date.parse(day + "T" + time + "-08:00");
const member = {
  id: 912,
  username: "member",
  displayName: "Jordan",
  email: "member@demo.invalid",
  accountStatus: "active",
  avatarChoice: 1,
  communityStandardsAgreedAt: "2026-10-01T00:00:00Z",
  communityStandardsVersion: "2026-07-15",
  isAdmin: false,
  isPrimaryOwner: false,
};
const hall = {
  id: 6,
  name: "Alder Hall",
  type: "venue",
  active: true,
  status: "OPEN",
  address: "1 Test Ave",
  description: "Music venue",
  hours: "Daily 11am to 11pm",
};
const show = {
  id: 8101,
  title: "Phase",
  venue: "Alder Hall",
  startsAt: at("21:00"),
  poster: "/stock/portland/nightlife.jpg",
  day: "SAT",
};
const plan = {
  id: "6fc182ba-dc55-43ed-949d-be757cd4b802",
  city: "Portland",
  name: "Saturday night",
  creator: { id: 912, name: "Jordan" },
  startsAt: at("18:30"),
  poll: {
    revision: 2,
    closesAt: at("17:00"),
    closed: true,
    choices: [
      { eventId: show.id, show, votes: 2 },
      { eventId: 8102, show: { ...show, id: 8102, title: "Echo", startsAt: at("22:00") }, votes: 1 },
    ],
    needsAnswer: false,
    pick: show.id,
    myVote: show.id,
    confirmedBy: 913,
  },
  invited: false,
  privateStops: [{ at: at("23:45"), label: "Private stop" }],
  members: ["Jordan", "Lee", "Sam"].map((name, i) => ({
    id: 912 + i,
    name,
    status: "joined",
    attendance: i === 2 ? "maybe" : "confirmed",
  })),
};
const seat = {
  id: "b",
  version: 2,
  offerId: 31,
  eventId: show.id,
  day,
  title: show.title,
  peer: "Sam",
  driver: false,
  proposedAt: null,
};
for (const width of [320, 402])
  test(
    "Dinner, private stop and independent group retries at " + width,
    { timeout: 165000, skip: (!baseURL || process.env.LOCAL_PREVIEW !== "1") && "Requires local build" },
    async (t) => {
      assert.equal(new URL(baseURL).hostname, "127.0.0.1");
      const browser = await chromium.launch({
        executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
        args: ["--disable-webgl", "--disable-background-networking"],
      });
      t.after(() => browser.close());
      const page = await browser.newPage({
        baseURL,
        viewport: { width, height: 874 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: "reduce",
        serviceWorkers: "block",
        timezoneId: "America/Los_Angeles",
      });
      t.after(async () => {
        if (!t.passed && !page.isClosed()) console.log((await page.locator("body").innerText()).slice(-850));
      });
      await isolateMobilePreview(page);
      page.setDefaultTimeout(22000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.clock.setFixedTime(new Date(at("17:50")));
      await page.addInitScript(() => {
        for (const key of ["welcome", "skip"]) localStorage.setItem("zaylist:whats-new:2.0:912:" + key, "1");
      });
      let decision = "accepted";
      const writes = [];
      const dinner = {
        name: "Sidecar",
        placeId: 9,
        startsAt: at("18:30"),
        partySize: 3,
        revision: 1,
        notifyFailed: true,
      };
      await page.route("**/api/**", (route) => {
        const r = route.request(),
          path = new URL(r.url()).pathname;
        if (r.method() === "POST" && path.startsWith("/api/friend-plans")) {
          writes.push({ path, body: r.postDataJSON() });
          dinner.notifyFailed = false;
          return route.fulfill({ json: { id: plan.id } });
        }
        if (r.method() !== "GET") return route.fulfill({ json: { ok: true } });
        const kept = decision === "kept";
        const fixtures = {
          "/api/auth/session": member,
          "/api/directory": [hall],
          "/api/directory/6": hall,
          "/api/directory/6/rooms": { rooms: [] },
          "/api/home/stats": {},
          "/api/hub/feed": { items: [], nextCursor: null },
          "/api/hub/workspace": { events: [], venues: [], personal: {} },
          "/api/hub/deck": { events: [], places: [] },
          "/api/me/zaylist": { entries: [] },
          "/api/messages/unread-count": { count: 0 },
          "/api/hub/work-inbox": { items: [] },
          "/api/inbox/delivery": { items: [] },
          ["/api/events/" + show.id + "/occurrences/" + day + "/planning"]: {
            title: show.title,
            venue: show.venue,
            destination: "Downtown",
            eventStartsAt: show.startsAt,
            open: true,
            needs: [],
            rideNeeds: [],
            attending: true,
            homeArea: null,
            checked: false,
            onSiteWindow: false,
            poster: null,
            canPostGig: false,
            gigs: [],
            rides: [],
          },
          "/api/friend-plans": [
            {
              ...plan,
              poll: { ...plan.poll, myArrival: decision === "open" ? "open" : "ride" },
              dinner,
              dinnerRevision: dinner.revision,
            },
          ],
          "/api/ridez/pickups":
            decision === "open"
              ? []
              : [
                  {
                    ...seat,
                    decision,
                    pickupAt: at(kept ? "20:20" : "20:25"),
                    reminderAt: at(kept ? "20:10" : "20:15"),
                  },
                ],
        };
        return route.fulfill({ json: fixtures[path] ?? [] });
      });
      const schedule = page.locator(".hub-schedule"),
        dialog = page.locator(".fp-panel");
      async function shot(id, target) {
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(270);
        assert.ok(await target.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
        if (out) await page.screenshot({ path: join(out, "hub-stills-" + id + "-" + width + ".png") });
      }
      for (decision of ["accepted", "kept", "open"]) {
        const kept = decision === "kept";
        await page.goto("/b?drawer=hub&tab=schedule&date=" + day, { waitUntil: "domcontentloaded" });
        await schedule.locator(".schedule-open").waitFor();
        if (decision === "open") {
          await schedule.locator(".schedule-open").click();
          const hubRoute = dialog.locator('[data-plan="W046"]');
          await hubRoute.waitFor();
          await dialog.evaluate((el) => el.scrollTo({ top: 0, behavior: "instant" }));
          await shot("W046-start", dialog);
          await hubRoute.evaluate((el) => el.scrollIntoView({ block: "center" }));
          assert.match(await hubRoute.innerText(), /Sidecar to Alder Hall[\s\S]*8:45 PM/i);
          await shot("W046", dialog);
          await dialog.getByRole("button", { name: /^find a ride$/i }).tap();
          const goal = dialog.locator('[data-ridez="W209"]');
          await goal.waitFor();
          assert.match(await goal.innerText(), /Sidecar[\s\S]*Alder Hall[\s\S]*8:45 PM/i);
          await goal.evaluate((el) => el.scrollIntoView({ block: "center" }));
          const choices = dialog.locator(".event-planning .ridez-choices button");
          assert.equal(await choices.count(), 4);
          for (const choice of await choices.all()) {
            assert.ok(
              await choice.evaluate((el) => {
                const s = getComputedStyle(el);
                return (
                  s.fontFamily.includes("Barlow Semi Condensed") &&
                  s.fontWeight === "700" &&
                  s.textTransform === "uppercase" &&
                  Math.abs(parseFloat(s.letterSpacing) / parseFloat(s.fontSize) - 0.06) < 0.001 &&
                  el.getBoundingClientRect().height >= 44
                );
              }),
            );
          }
          assert.ok(
            await dialog
              .locator(".event-planning select[name=area]")
              .evaluate((el) => el.getBoundingClientRect().height >= 44),
          );
          await shot("W209", dialog);
          assert.equal(writes.length, 1);
          break;
        }
        await schedule.locator('[data-ride="pickup"]').waitFor();
        assert.match(await schedule.innerText(), kept ? /8:20 PM/ : /8:25 PM/);
        assert.match(await schedule.innerText(), /Dinner at Sidecar/i);
        await schedule.locator(".schedule-day").evaluate((el) => el.scrollIntoView({ block: "center" }));
        await shot(kept ? "XKEEPCAL" : "U37", schedule);
        await schedule.locator(".schedule-open").click();
        await dialog.locator(".fp-pickup").waitFor();
        assert.match(await dialog.locator(".fp-pickup").innerText(), kept ? /8:20 PM/ : /8:25 PM/);
        const privateRow = dialog.locator(".fp-times > div").last();
        assert.match((await privateRow.innerText()).replace(/\s+/g, " ").trim(), /^11:45 PM Private stop$/i);
        assert.equal(await privateRow.locator("a,button,img").count(), 0);
        assert.equal(await dialog.locator('[data-plan="W046"]').count(), 0);
        const stops = dialog.locator(".fp-times");
        assert.match(await stops.innerText(), /Dinner at Sidecar/i);
        await stops.evaluate((el) => el.scrollIntoView({ block: "center" }));
        if (!kept) {
          await dialog.evaluate((el) => el.scrollTo({ top: 0, behavior: "instant" }));
          await shot("U33", dialog);
        }
        await dialog.locator(".fp-pickup").evaluate((el) => el.scrollIntoView({ block: "center" }));
        await shot(kept ? "XKEEPPLAN" : "U21", dialog);
        const retry = dialog.getByRole("button", { name: /retry message/i });
        if (!kept) {
          await retry.evaluate((el) => el.scrollIntoView({ block: "center" }));
          await shot("W515", dialog);
          await retry.tap();
          await retry.waitFor({ state: "hidden" });
          assert.deepEqual(writes, [
            { path: "/api/friend-plans/" + plan.id, body: { action: "retryDinner", expectedRevision: 1 } },
          ]);
          assert.match(await dialog.innerText(), /Dinner at Sidecar/i);
          assert.match(await dialog.locator(".fp-pickup").innerText(), /8:25 PM/);
          const venue = dialog.locator('[data-plan="W048"]');
          await venue.evaluate((el) => el.scrollIntoView({ block: "center" }));
          await shot("W048-picked", dialog);
        } else assert.equal(await retry.count(), 0);
      }
      await dialog.getByRole("button", { name: "Close plans" }).click();
      await schedule.locator(".schedule-strip button").nth(3).click();
      await schedule.getByText(/Nothing on your schedule/).waitFor();
      assert.match(await schedule.innerText(), /Sunday/i);
      await shot("XSUN", schedule);
      const openPlan = () =>
        page.evaluate(
          (id) => window.dispatchEvent(new CustomEvent("zaylist:friend-plan", { detail: { id } })),
          plan.id,
        );
      await openPlan();
      const back = dialog.locator('[data-plan="W048"]');
      await back.waitFor();
      await back.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await shot("W048", dialog);
      await back.click();
      await page.waitForURL((url) => url.pathname === "/directory/6/alder-hall");
      await dialog.waitFor({ state: "hidden" });
      const drawer = page.locator("#home-drawer");
      await drawer.getByText("Alder Hall", { exact: true }).first().waitFor();
      await shot("W048-return", drawer);
      const state = () =>
        drawer.evaluate((el) => ({
          path: location.href,
          count: history.length,
          stop: el.dataset.stop,
          top: el.scrollTop,
        }));
      const before = await state();
      await openPlan();
      await back.click();
      await dialog.waitFor({ state: "hidden" });
      await page.waitForTimeout(240);
      assert.deepEqual(await state(), before);
      assert.deepEqual(errors, []);
    },
  );
