// Signed-in mobile rehearsal. All people, memberships and updates are local fixtures.
import { chromium } from "playwright";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
const out = process.env.V9_PROOF_DIR || process.env.V9_SCREENSHOTS;
const member = {
  id: 912,
  username: "jo",
  displayName: "Jo",
  email: "jo@demo.invalid",
  accountStatus: "active",
  avatarChoice: 1,
  communityStandardsAgreedAt: "2026-10-01T00:00:00Z",
  communityStandardsVersion: "2026-07-15",
  isAdmin: false,
  isPrimaryOwner: false,
};
const clubPath = "/api/communities/portland-pups";
const updatePath = clubPath + "/events/701/meetup";
const starts = "2026-12-27T11:00:00";
const stamp = "2026-12-21T16:00:00.000Z";
const clubs = [
  {
    id: "pups",
    slug: "portland-pups",
    name: "Portland Pups",
    description: "Picnics and walks for pups and friends.",
    imageUrl: "/scenez-native/pup-pride.webp",
    memberCount: 83,
    event: {
      id: 701,
      title: "Pups in the Park",
      dateStart: starts,
      dateEnd: "2026-12-27T13:00:00",
      venueName: "East Plaza",
      url: "/events/701/pups-in-the-park?date=2026-12-27",
    },
  },
  {
    id: "runners",
    slug: "tuesday-run",
    name: "Tuesday Run",
    description: "Meet for a weekly group run in the park.",
    imageUrl: null,
    memberCount: 32,
    event: {
      id: 702,
      title: "Tuesday Run",
      dateStart: "2026-12-22T18:00:00",
      dateEnd: "2026-12-22T19:30:00",
      venueName: "Laurelhurst Park",
      url: "/events/702/tuesday-run?date=2026-12-22",
    },
  },
];
for (const width of [320, 402])
  test(
    "Scenez club, meeting, late arrival and organizer retry at " + width,
    {
      timeout: 220000,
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
        reducedMotion: "reduce",
        serviceWorkers: "block",
        timezoneId: "Asia/Tokyo",
      });
      const errors = [],
        writes = [];
      t.after(async () => {
        if (!t.passed) {
          t.diagnostic(page.url() + " " + (await page.locator("body").innerText()).slice(-1040));
          if (out) await page.screenshot({ path: join(out, "scenez-failed-" + width + ".png") });
        }
        await browser.close();
        assert.deepEqual(errors, []);
      });
      await isolateMobilePreview(page);
      page.setDefaultTimeout(35000);
      page.on("pageerror", (e) => errors.push(e.message));
      await page.clock.setFixedTime(new Date("2026-12-22T18:12:00-08:00"));
      await page.addInitScript(() => {
        for (const key of ["welcome", "skip"]) localStorage.setItem("zaylist:whats-new:2.0:912:" + key, "1");
      });
      let moderator = false,
        published = 0;
      const updates = [
        {
          postId: 101,
          eventId: 701,
          dateStart: starts,
          authorName: "Jo",
          updatedAt: stamp,
          meetingPoint: "East Plaza, east gate",
          arrivalCue: "Look for the blue picnic blanket by the first bench.",
        },
        {
          postId: 102,
          eventId: 702,
          dateStart: clubs[1].event.dateStart,
          authorName: "Lee",
          updatedAt: stamp,
          meetingPoint: "Main notice board",
          arrivalCue: "Wait by the board for the group to return.",
        },
      ];
      await page.route("**/api/**", (route) => {
        const request = route.request(),
          path = new URL(request.url()).pathname;
        if (request.method() !== "GET") {
          if (path.startsWith("/api/communities/") || path.startsWith("/api/scenez/")) {
            const body = request.postDataJSON();
            writes.push({ method: request.method(), path, body, moderator });
            if (!moderator || path !== updatePath)
              return route.fulfill({ status: 403, json: { error: "No access" } });
            if (writes.length === 1)
              return route.fulfill({ status: 503, json: { error: "Posting failed. Try again." } });
            published++;
            updates[0] = {
              ...updates[0],
              postId: 103,
              meetingPoint: body.meetingPoint,
              arrivalCue: body.arrivalCue,
              updatedAt: "2026-12-23T02:12:00.000Z",
            };
            return route.fulfill({ status: 201, json: updates[0] });
          }
          return route.fulfill({ json: { ok: true } });
        }
        const summary = clubs.map(({ event, ...club }, i) => {
          const canManage = moderator && i === 0;
          return {
            ...club,
            sceneCategory: "club",
            neighborhood: "Portland",
            visibility: "public",
            membershipPolicy: "open",
            viewerFollowing: true,
            viewerRole: canManage ? "moderator" : "member",
            viewerMembershipStatus: "active",
            canManage,
            sourcePlaceId: null,
            isClaimable: false,
            hasPendingClaim: false,
            nextEvent: { ...event, posterImageUrl: null, canUpdateMeetup: canManage, meetup: updates[i] },
          };
        });
        const posts = summary.map(({ slug, name, nextEvent: event }, i) => ({
          id: updates[i].postId,
          title: event.title,
          body: updates[i].meetingPoint + " · " + updates[i].arrivalCue,
          meetup: updates[i],
          slug,
          name,
        }));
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
          "/api/communities": summary,
          "/api/scenez/board/posts": posts,
        };
        summary.forEach((c, i) => {
          fixtures["/api/communities/" + c.slug] = {
            ...c,
            rules: [],
            posts: [posts[i]],
            events: { upcoming: [c.nextEvent], past: [] },
            related: [],
            moderators: [],
            members: [{ name: "Private roster canary" }],
          };
        });
        return route.fulfill({ json: fixtures[path] ?? [] });
      });
      const go = (url) => page.goto(url, { waitUntil: "domcontentloaded" });
      const screen = (id) => page.locator('[data-scenez="' + id + '"]');
      const pups = page.locator(".bdis-summary").filter({ hasText: /Portland Pups/i });
      async function shot(id) {
        const target = screen(id.split("-")[0]);
        await target.waitFor();
        const grip = page.locator(".mobile-home__grip");
        if ((await page.locator('.mobile-home__sheet[data-stop="full"]').count()) === 0) {
          await grip.press("ArrowUp");
          await page.locator('.mobile-home__sheet[data-stop="full"]').waitFor();
        }
        await page.evaluate(() => document.fonts.ready);
        await target.evaluate((el) => el.closest(".mobile-home__body")?.scrollTo({ top: 0, behavior: "instant" }));
        await target.evaluate((el) =>
          Promise.all([...el.querySelectorAll("img")].map((img) => img.decode().catch(() => {}))),
        );
        const issues = await target.evaluate((el) => {
          const issues = [];
          if (el.scrollWidth > el.clientWidth + 1)
            issues.push("horizontal overflow " + el.scrollWidth + " / " + el.clientWidth);
          const titles = "h2,h3,.bdis-summary strong,.bdis-board > div > strong,.sc-meet-link strong,.meet-field > span";
          for (const item of el.querySelectorAll(
            titles + ",button,.sc-view,.sc-edit,.scene-meeting footer a,.bdis-tools a",
          )) {
            if (!item.getBoundingClientRect().height || !item.textContent.trim()) continue;
            const title = item.matches(titles);
            const s = getComputedStyle(item);
            const display = s.fontFamily.includes("Barlow Semi Condensed");
            const tracking = parseFloat(s.letterSpacing) / parseFloat(s.fontSize);
            const worldTab = !!item.closest(".bdis-tabs");
            const good = worldTab
              ? s.fontFamily.includes("Barlow Condensed") && parseFloat(s.fontSize) === 15
              : display &&
                s.textTransform === "uppercase" &&
                s.fontWeight === (title ? "900" : "700") &&
                Math.abs(tracking - (title ? 0.015 : 0.06)) < 0.002;
            if (!good)
              issues.push([
                item.textContent,
                s.fontFamily,
                s.fontWeight,
                s.fontSize,
                s.textTransform,
                tracking,
              ]);
          }
          return issues;
        });
        assert.doesNotMatch(await target.innerText(), /private roster canary/i);
        if (out) await page.screenshot({ path: join(out, "scenez-" + id + "-" + width + ".png") });
        assert.deepEqual(issues, [], id + " type and layout at " + width);
      }
      await go("/b?drawer=scenez");
      await pups.waitFor();
      await shot("U41");
      await screen("U41")
        .getByRole("button", { name: /^Directory$/i })
        .click();
      const run = screen("U106")
        .locator(".bdis-summary")
        .filter({ hasText: /Tuesday Run/i });
      await run.waitFor();
      assert.match(await run.innerText(), /in progress/i);
      await shot("U106");
      await pups.click();
      await shot("U104");
      assert.equal(await screen("U104").locator(".sc-edit").count(), 0);
      await screen("U104")
        .getByRole("link", { name: /Pups in the Park/i })
        .click();
      await shot("U105");
      const info = screen("U105");
      assert.match(await info.innerText(), /East Plaza, east gate/i);
      assert.match(await info.innerText(), /Sunday, Dec 27/i);
      assert.match(await info.innerText(), /11:00 AM/i);
      assert.match(await info.innerText(), /Attendance stays private/i);
      assert.equal(await info.getByRole("button", { name: /Update the meetup/i }).count(), 0);
      assert.equal(
        await info.getByRole("link", { name: /Open event/i }).getAttribute("href"),
        clubs[0].event.url,
      );
      await go("/b?drawer=scenez&tab=directory");
      await run.click();
      await shot("U108");
      assert.match(await screen("U108").innerText(), /Started at 6:00 PM/i);
      assert.match(await screen("U108").innerText(), /Main notice board/i);
      assert.match(await screen("U108").innerText(), /Wait by the board/i);
      await screen("U108")
        .getByRole("button", { name: /Back to the board/i })
        .click();
      await screen("U107")
        .getByRole("heading", { name: /club updates/i })
        .waitFor();
      assert.deepEqual(writes, []);
      moderator = true;
      await go("/b?drawer=hub&tab=manage&section=teams");
      await page.getByRole("link", { name: /Portland Pups.*Manage club/i }).click();
      await screen("U104")
        .getByRole("link", { name: /Update the meetup/i })
        .click();
      const editor = screen("SC1");
      const point = editor.getByLabel("Public meeting point"),
        cue = editor.getByLabel("Arrival cue");
      const submit = editor.getByRole("button", { name: /post club update/i });
      assert.equal(await point.inputValue(), updates[0].meetingPoint);
      assert.ok(await submit.isDisabled(), "unchanged meetup cannot post again");
      const url = page.url();
      const updated = {
        meetingPoint: "East Plaza, east gate by the first bench",
        arrivalCue: "Look for the blue picnic blanket.",
      };
      await point.fill(updated.meetingPoint);
      await cue.fill(updated.arrivalCue);
      await shot("SC1");
      await submit.click();
      await editor.getByRole("alert").waitFor();
      await shot("SC1-error");
      assert.equal(await point.inputValue(), updated.meetingPoint);
      assert.equal(await cue.inputValue(), updated.arrivalCue);
      assert.equal(published, 0);
      await editor.getByRole("button", { name: /try again/i }).click();
      await screen("U107").getByText(updated.arrivalCue, { exact: true }).waitFor();
      await shot("U107");
      assert.equal(published, 1);
      const requestId = writes[0].body.requestId;
      assert.match(requestId, /^[0-9a-f-]{36}$/i);
      assert.deepEqual(
        writes,
        [0, 1].map(() => ({
          path: updatePath,
          method: "POST",
          moderator: true,
          body: { requestId, dateStart: starts, previousUpdate: stamp, ...updated },
        })),
      );
      assert.equal(await pups.count(), 1);
      await pups.click();
      await info.getByText(updated.arrivalCue, { exact: true }).waitFor();
      assert.match(await info.innerText(), /east gate by the first bench/i);
      moderator = false;
      await page.reload({ waitUntil: "domcontentloaded" });
      await info.getByText(updated.arrivalCue, { exact: true }).waitFor();
      assert.equal(await info.getByRole("button", { name: /Update the meetup/i }).count(), 0);
      await shot("U105-updated");
      await go(url);
      await page.getByText("You can’t edit this meetup.", { exact: true }).waitFor();
      assert.equal(await editor.count(), 0);
      await go(url.replace("2026-12-27", "2026-12-28").replace("&editMeetup=1", ""));
      await page.getByText("This meetup is unavailable.", { exact: true }).waitFor();
      assert.equal(await info.count(), 0);
      assert.equal(writes.length, 2);
    },
  );
