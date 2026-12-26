import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { realpathSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import Database from "better-sqlite3";
import { chromium } from "playwright";

// A dedicated, disposable local owner and SQLite preview. Never use production identities.
const base = process.env.ZAYLIST_LOCAL_PREVIEW;
const ownerHandle = process.env.V9_TEST_OWNER;
const password = process.env.V9_TEST_PASSWORD;
test(
  "Hub manages company and building grants, publication and revocation across sessions",
  {
    skip: !(base && ownerHandle && password) && "Set a disposable local preview, owner and password",
    timeout: 360000,
  },
  async (t) => {
    assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):[0-9]+$/);
    assert.match(ownerHandle, /^v9owner[a-z0-9]*$/);
    const origin = { Origin: base };
    const errors = [];
    const pages = [];
    const browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1", "--disable-background-networking", "--disable-dev-shm-usage", "--disable-gpu", "--disable-webgl"],
    });
    t.after(async () => {
      if (t.passed === false)
        for (const p of pages) t.diagnostic((await p.locator("body").innerText()).slice(0, 400));
      await browser.close();
    });
    async function as(user, width = 402) {
      const c = await browser.newContext({
        timezoneId: "America/Los_Angeles",
        viewport: { width, height: 874 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: "reduce",
        serviceWorkers: "block",
        baseURL: base,
      });
      await c.route("**/*", (r) =>
        r
          .request()
          .url()
          .startsWith(base + "/") || r.request().url().startsWith("data:")
          ? r.continue()
          : r.abort(),
      );
      const p = await c.newPage();
      pages.push(p);
      p.setDefaultTimeout(55000);
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("response", (r) => {
        if (r.status() >= 400 && new URL(r.url()).pathname.startsWith("/api/"))
          errors.push(r.status() + " " + new URL(r.url()).pathname);
      });
      const data = {
        email: user + "@sample.invalid",
        username: user,
        password: user === ownerHandle ? password : randomUUID(),
        displayName: user,
        agreedToCommunityStandards: true,
      };
      let r = await c.request.post("/api/auth/register", { headers: origin, data });
      if (r.status() === 409 && user === ownerHandle)
        r = await c.request.post("/api/auth/login", { headers: origin, data });
      if (!r.ok()) throw Error("local sign in " + r.status() + ": " + (await r.text()).slice(0, 120));
      assert.equal((await r.json()).isPrimaryOwner, user === ownerHandle);
      return p;
    }
    const path = "/b?drawer=hub&tab=manage";
    const screen = async (p, label) => {
      assert.ok(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        label + " should fit",
      );
      if (process.env.V9_SCREENSHOTS) {
        await p.waitForTimeout(350);
        await p.screenshot({ path: join(process.env.V9_SCREENSHOTS, label + ".png") });
      }
    };
    const role = (p, name) => p.getByRole("button", { name, exact: true });
    const account = "v9pm" + Date.now().toString().slice(-7);
    const mgr = await as(account);
    await mgr.goto(path, { waitUntil: "domcontentloaded" });
    await mgr.locator(".v9-manage").waitFor();
    await mgr.locator(".v9-manage").getByText("My properties", { exact: true }).waitFor();
    await screen(mgr, "hub-home");
    await mgr.getByText("My properties", { exact: true }).click();
    await mgr.getByLabel("Company", { exact: true }).fill("Cedar Works " + account);
    await mgr.getByLabel("Rental website").fill("https://rental.example.invalid");
    await screen(mgr, "mgr-apply");
    await role(mgr, /request manager access/i).click();
    await mgr.getByText(/owner is reviewing/i).waitFor();
    const owner = await as(ownerHandle, 390);
    // The once-daily owner reminder is deliberately asynchronous. A fresh
    // fixture can receive it after the application record has opened; use the
    // same visible Later action the owner can choose, rather than racing it.
    await owner.addLocatorHandler(owner.getByRole("dialog").filter({
      has: owner.getByRole("heading", { name: "Your inbox needs you" }),
    }), async dialog => {
      await dialog.getByRole("button", { name: "Later", exact: true }).click();
    });
    await owner.goto(path, { waitUntil: "domcontentloaded" });
    const ownItem = owner
      .locator(".v9-activity")
      .getByText(/review manager application/i)
      .first();
    await ownItem.waitFor();
    const dismiss = async () => {
      const later = owner.getByRole("button", { name: /^later$/i }).first();
      if (await later.isVisible()) await later.click();
    };
    await dismiss();
    await screen(owner, "owner-hub");
    await ownItem.click();
    await owner
      .getByText("Cedar Works " + account, { exact: true })
      .first()
      .waitFor();
    const record = owner.locator(".v9-record").filter({ hasText: account });
    if (!(await record.locator("input[type=checkbox]").isVisible())) await record.locator("summary").click();
    await record.locator("input[type=checkbox]").check();
    await role(record, /Approve manager/i).click();
    await owner.getByText(/Manager approved/i).waitFor();
    await mgr.reload({ waitUntil: "domcontentloaded" });
    await mgr.getByLabel("Building name").fill("Cedar Lofts " + account);
    await mgr.getByLabel("Proof of authority").fill("Synthetic leasing office verification");
    await role(mgr, /Request building access/i).click();
    await mgr.getByText(/Building request sent/i).waitFor();
    await owner.goto(path + "&section=access", { waitUntil: "domcontentloaded" });
    const building = owner.locator(".v9-record").filter({ hasText: account });
    await building.locator("summary").first().waitFor();
    await dismiss();
    await building.locator("summary").first().click();
    await building.locator("input[type=checkbox]").first().check();
    await screen(owner, "approval");
    await role(building, /approve this building/i).click();
    await owner.getByText(/Access approved for this building/i).waitFor();
    await mgr.reload({ waitUntil: "domcontentloaded" });
    await mgr.getByText("Add a unit", { exact: true }).click();
    await mgr.getByLabel("Unit and headline").fill("Studio 302");
    await mgr.getByLabel("Monthly rent").fill("$1,350");
    await role(mgr, /Save draft/i).click();
    await mgr.getByText(/Draft saved/i).waitFor();
    await mgr.getByText("Studio 302", { exact: true }).click();
    await role(mgr, /Publish unit/i).click();
    await mgr.getByText(/Listing published/i).waitFor();
    await mgr.getByText("Studio 302", { exact: true }).click();
    await screen(mgr, "mgr-live");
    await t.test(
      "Haüz reminds the manager, opens the right unit, hides it after grace and supports relisting",
      {
        skip: process.env.ZAYLIST_DISPOSABLE_DB !== "1" && "Requires a disposable local SQLite preview",
      },
      async (clockTest) => {
        // Age only this run's freshly published fixture. Reject redirects, symlinks,
        // hard links and any database outside the dedicated local preview.
        assert.equal(new URL(mgr.url()).origin, base);
        assert.equal(await mgr.evaluate(() => window.__PDX_LOCAL_PREVIEW__), 1);
        const previewDb = resolve(".local/data.db");
        assert.equal(realpathSync(process.env.ZAYLIST_QA_DB), previewDb);
        assert.equal(realpathSync(process.env.DATABASE_PATH), previewDb);
        assert.equal(statSync(previewDb).nlink, 1);
        const db = new Database(previewDb, { fileMustExist: true });
        clockTest.after(() => db.close());
        const guest = await browser.newContext({ baseURL: base });
        clockTest.after(() => guest.close());
        const mine = await (await mgr.request.get("/api/housing/pm/me")).json();
        assert.equal(mine.units.length, 1);
        const unit = mine.units[0];
        assert.equal(unit.headline, "Studio 302");
        assert.equal(unit.vacancy.stage, "current");
        const shift = db.prepare(`
          UPDATE housing_pm_units SET vacancy_started_ms=?
          WHERE post_id=? AND vacancy_started_ms=? AND post_id IN (
            SELECT p.id FROM housing_posts p JOIN users u ON u.id=p.user_id
            WHERE u.username=? AND u.email=? AND p.name=? AND p.headline='Studio 302'
              AND p.type='MANAGED' AND p.status='ACTIVE'
          )`);
        const age = async (days) => {
          const data = await (await mgr.request.get("/api/housing/pm/me")).json();
          const start = data.units.find((u) => u.id === unit.id).vacancy.start;
          const next = Date.now() - days * 86_400_000;
          assert.equal(
            shift.run(next, unit.id, start, account, account + "@sample.invalid", "Cedar Lofts " + account).changes,
            1,
          );
        };
        const publicUnit = () => guest.request.get("/api/housing/" + unit.id);
        const row = mgr.locator(".v9-record .v9-record").filter({ hasText: "Studio 302" });
        const openReminder = async (title) => {
          await mgr.goto(path, { waitUntil: "domcontentloaded" });
          const item = mgr.locator(".v9-activity").getByText(title, { exact: true });
          await item.waitFor();
          assert.equal(await item.count(), 1);
          await item.click();
          await role(row, /confirm availability/i).waitFor();
          assert.equal(await mgr.evaluate(() => history.state.workFocus), "unit-" + unit.id);
          await row.locator("summary").first().scrollIntoViewIfNeeded();
        };
        await row.getByText(/remind you after 3 days/i).waitFor();
        await age(3);
        await openReminder("Check unit availability");
        await row.getByText(/still available\?/i).waitFor();
        await screen(mgr, "mgr-day-3");
        await age(7);
        await openReminder("Confirm before your unit is hidden");
        await row.getByText(/confirmation is overdue/i).waitFor();
        assert.equal((await publicUnit()).status(), 200);
        await screen(mgr, "mgr-grace");
        await role(row, /confirm availability/i).click();
        await mgr.getByText(/availability confirmed for 7 days/i).waitFor();
        assert.ok((await (await publicUnit()).json()).vacancyConfirmedUntil);
        await age(8);
        assert.equal((await publicUnit()).status(), 404);
        await mgr.goto(path + "&section=properties", { waitUntil: "domcontentloaded" });
        await row.getByText("Expired", { exact: true }).waitFor();
        const relist = role(row, /relist unit/i);
        if (!(await relist.isVisible())) await row.locator("summary").first().click();
        await row.getByText(/we hid this unit/i).waitFor();
        await screen(mgr, "mgr-expired");
        await relist.click();
        await mgr.getByText(/unit relisted/i).waitFor();
        assert.equal((await publicUnit()).status(), 200);
        await row.getByText("Expired", { exact: true }).waitFor({ state: "detached" });
      },
    );
    await building.locator("summary").first().waitFor();
    await dismiss();
    await building.locator("summary").first().click();
    await building.getByText("Remove access", { exact: true }).click();
    await building.getByLabel("Reason visible").fill("Test ended.");
    await building.getByLabel(/reviewed which listings/).check();
    await role(building, /Revoke/i).click();
    await owner.getByText(/access revoked\./i).waitFor();
    await mgr.reload({ waitUntil: "domcontentloaded" });
    await mgr
      .getByText(/Access revoked/i)
      .first()
      .waitFor();
    if (await mgr.getByText("Studio 302", { exact: true }).count()) throw Error("stale listing");
    await screen(mgr, "mgr-revoked");
    await mgr
      .getByRole("button", { name: /^Notifications/ })
      .first()
      .click();
    await mgr.locator(".wi-alerts").waitFor();
    await mgr
      .locator(".v9-activity")
      .getByText(/building access.*revoked/i)
      .first()
      .waitFor();
    await screen(mgr, "bell");

    assert.deepEqual(errors, []);
  },
);

for (const width of [320, 402])
  test(
    "Hub discovery, Mizzed links, Placez and saved delivery at " + width + "px",
    {
      skip: !base && "Set ZAYLIST_LOCAL_PREVIEW to a disposable local build",
      timeout: 240000,
    },
    async (t) => {
      assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):[0-9]+$/);
      const browser = await chromium.launch({
        executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
        args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1", "--disable-background-networking",
          "--disable-dev-shm-usage",
          "--disable-gpu",
          "--disable-webgl",
        ],
      });
      t.after(() => browser.close());
      const c = await browser.newContext({
        timezoneId: "America/Los_Angeles",
        viewport: { width, height: 874 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: "reduce",
        serviceWorkers: "block",
        baseURL: base,
      });
      const errors = [];
      await c.route("**/*", (r) =>
        r
          .request()
          .url()
          .startsWith(base + "/") || r.request().url().startsWith("data:")
          ? r.continue()
          : r.abort(),
      );
      const p = await c.newPage();
      p.setDefaultTimeout(55000);
      p.on("pageerror", (e) => errors.push(e.message));
      const username = "v9hub" + Date.now().toString().slice(-8);
      const data = {
        username,
        email: username + "@sample.invalid",
        displayName: username,
        password: randomUUID(),
        agreedToCommunityStandards: true,
      };
      assert.ok((await c.request.post("/api/auth/register", { headers: { Origin: base }, data })).ok());
      // Clock-independent positive and negative choices. Other APIs use the actual local server.
      await p.route("**/api/directory", (r) =>
        r.fulfill({
          json: ["Willow Cafe", "Harbor Cafe", "Closed Cafe", "Unknown hours"].map((name, i) => ({
            id: 96000 + i,
            name,
            type: "cafe",
            description: "Sample place",
            hours: i === 3 ? null : "24 hours daily",
            status: i === 2 ? "CLOSED" : "OPEN",
            active: true,
          })),
        }),
      );
      const go = (path) => p.goto(path, { waitUntil: "domcontentloaded" });
      const fit = async (selector) => {
        assert.ok(
          await p
            .locator(selector)
            .first()
            .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          selector + " fits",
        );
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      };
      const shot = async (label) => {
        if (process.env.V9_SCREENSHOTS && width === 402) {
          await p.waitForTimeout(280);
          await p.screenshot({ path: join(process.env.V9_SCREENSHOTS, label + ".png") });
        }
      };
      // Follow the real first-run welcome. Keep later action checks clear of optional tips.
      const welcome = p.getByRole("button", { name: "Close welcome" });
      await p.addLocatorHandler(welcome, async () => {
        await p.locator("#wnWelcome .wn-pref input").uncheck();
        await welcome.click();
      });
      await go("/b?drawer=hub");
      const tabs = p.getByRole("navigation", { name: "Your Hub" });
      await tabs.waitFor();
      assert.equal(await p.getByRole("slider", { name: "Choose a world" }).getAttribute("aria-valuemax"), "12");
      await fit(".hb-tabs");
      await p.getByRole("button", { name: /^pick for me$/i }).click();
      const pick = p.locator(".hb-pick strong");
      const first = await pick.innerText();
      assert.match(first, /^(willow|harbor) cafe$/i);
      await p.getByRole("button", { name: /^pick again$/i }).click();
      assert.notEqual(await pick.innerText(), first);
      await pick.scrollIntoViewIfNeeded();
      await shot("pick-for-me");
      const sheet=p.locator(".mobile-home__sheet");
      const beforeStop=await sheet.getAttribute("data-stop");
      assert.equal(beforeStop,"half");
      await tabs.getByRole("button", { name: /^mizzed$/i }).tap();
      const post = p.getByRole("link", { name: /post a mizzed/i }).first();
      await post.waitFor();
      await fit(".hb-tabs");
      assert.equal(await sheet.getAttribute("data-stop"),beforeStop);
      await shot("mizzed");
      await go("/b?drawer=mizzed");
      await post.waitFor();
      assert.equal(await tabs.getByRole("button", { name: /^mizzed$/i }).getAttribute("aria-pressed"), "true");
      assert.equal(await p.locator(".mobile-home").getAttribute("data-room"), "hub");
      assert.equal(await sheet.getAttribute("data-stop"),"full");
      await go("/b?drawer=placez");
      const cards = p.locator("#pzrList .pzr-card");
      await cards.first().waitFor();
      const before = await cards.evaluateAll((els) => els.map((e) => e.dataset.pzrId));
      assert.equal(before.length, 3);
      await p.getByRole("button", { name: /^small cards$/i }).click();
      assert.equal(await p.locator("#pzrList").getAttribute("data-size"), "small");
      await fit("#pzrList");
      await shot("placez-small");
      assert.deepEqual(await cards.evaluateAll((els) => els.map((e) => e.dataset.pzrId)), before);
      await p.getByRole("button", { name: /^wide cards$/i }).click();
      await fit("#pzrList");
      await shot("placez-wide");
      await go("/settings/notifications");
      const prefs = p.locator(".v9-delivery");
      await prefs.waitFor();
      await prefs.getByRole("combobox").first().waitFor();
      assert.equal(await prefs.getByRole("combobox").count(), 2);
      await prefs.getByLabel("Business").selectOption("daily");
      await prefs.getByText("Preference saved.").waitFor();
      await p.reload({ waitUntil: "domcontentloaded" });
      assert.equal(await prefs.getByLabel("Business").inputValue(), "daily");
      assert.equal(await prefs.getByLabel("Personal").inputValue(), "regular");
      await prefs.scrollIntoViewIfNeeded();
      await shot("delivery-preferences");
      assert.deepEqual(errors, []);
    },
  );
