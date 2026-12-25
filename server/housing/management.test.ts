import test from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express from "express";
import { createBoardSaves } from "../boardSaves";
import { createBoardArchive } from "../boardArchive";
import { registerHousingRoutes } from "./routes";
import { createHousingPost } from "./store";

test("Haüz separates account, building, inventory and source authority across signed-in sessions", async (t) => {
  process.env.DATABASE_PATH = ":memory:";
  process.env.NODE_ENV = "test";
  const { storage, sqlite: db } = await import("../storage");
  const [owner, a, b, other, guest] = ["owner", "manager", "staff", "other", "guest"].map(
    (name) =>
      storage.createUser({
        username: "pmscope" + name,
        email: name + "@pm.example.invalid",
        passwordHash: "fixture",
      }).id,
  );
  let currentOwner = owner;
  const suspended = new Set<number>();
  const quiet = new Set<number>();
  const app = express();
  app.use(express.json(), (req, _res, next) => {
    req.session = { userId: Number(req.get("viewer")) || undefined } as typeof req.session;
    next();
  });
  registerHousingRoutes(app, {
    db,
    boardPlacement: { validate: () => null, save: () => {} },
    requireAuth: (req, res, next) => (req.session.userId ? next() : void res.sendStatus(401)),
    requireAdmin: (req, res, next) =>
      [owner, guest].includes(req.session.userId!) ? next() : void res.sendStatus(403),
    isPrimaryOwner: (u) => u.id === currentOwner,
    getUserById: (id) => {
      const person = storage.getUserById(id);
      if (suspended.has(id)) return { ...person, status: "suspended" };
      if (quiet.has(id)) return { ...person, calmMode: true };
      return person;
    },
    uploadPhotos: (_req, _res, next) => next(),
    sendMessage: () => ({ threadId: "fixture" }),
    createOwnerDeskItem: (data) => storage.createOwnerDeskItem(data),
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  });
  const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  async function call(
    user: number,
    path: string,
    data?: unknown,
    expected = 200,
    method = data ? "POST" : "GET",
  ) {
    const res = await fetch(base + "/api/" + path, {
      method,
      headers: { viewer: String(user), "Content-Type": "application/json" },
      body: data == null ? undefined : JSON.stringify(data),
    });
    const raw = await res.text();
    assert.equal(res.status, expected, method + " " + path + " " + raw.slice(0, 240));
    assert.match(res.headers.get("cache-control") ?? "", /private, no-store/);
    return JSON.parse(raw);
  }
  const items = async (user: number) =>
    (await call(user, "hub/work-inbox")).items as import("../../shared/workInbox").WorkItem[];
  const openWork = (user: number, key: string, status = 200) =>
    call(user, "hub/work-inbox/open", { key }, status);
  const me = (user: number) => call(user, "housing/pm/me");
  const grants = () => call(owner, "admin/housing/grants").then((r) => r.grants);
  const access = (user: number, building = "Eastbank Lofts") =>
    call(user, "housing/pm/grants", { building, proof: "Private credentials" });
  const decide = (id: number, action: string, version: number, extra = {}, expected = 200) =>
    call(owner, "admin/housing/grants/" + id, { action, version, verified: true, ...extra }, expected);
  async function account(user: number, company: string) {
    const body = { company, siteUrl: "https://rental.example.invalid", domainProof: "Private credentials" };
    const { id } = await call(user, "housing/pm-application", body);
    assert.equal((await call(user, "housing/pm-application", body)).id, id);
    const key = "application-" + id;
    suspended.add(owner);
    suspended.add(user);
    for (const id of [owner, user]) {
      await call(id, "hub/work-inbox", undefined, 403);
      await call(id, "hub/work-inbox/delivery", undefined, 403);
      await call(id, "housing/pm/me", undefined, 403);
      await openWork(id, key, 403);
    }
    await call(owner, "admin/housing/pm-applications", undefined, 403);
    await call(owner, "admin/housing/grants", undefined, 403);
    suspended.clear();
    quiet.add(owner);
    const alerts = (await items(owner)).filter((task) => task.key === key);
    quiet.clear();
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].read, false);
    assert.doesNotMatch(JSON.stringify(alerts), /Private credentials|rental.example/);
    assert.ok((await items(user)).some((i) => i.lane === "asked" && i.focus === key));
    await openWork(guest, key, 404);
    await openWork(owner, key);
    assert.ok((await items(owner)).some((i) => i.key === key && i.read && i.lane === "answer"));
    await call(guest, "admin/housing/pm-applications", undefined, 403);
    await call(guest, "admin/housing/pm-applications/" + id + "/approve", {}, 403);
    // B16 / B18. Reading an alert does not reserve the action or preserve authority.
    // Only the newly authorized owner can complete this already-open request.
    currentOwner = guest;
    await openWork(owner, key, 404);
    await call(owner, "admin/housing/pm-applications/" + id + "/approve", {}, 403);
    assert.ok((await items(guest)).some((i) => i.key === key && !i.read));
    const result = await call(guest, "admin/housing/pm-applications/" + id + "/approve", {});
    assert.ok(!(await items(guest)).some((i) => i.key === key));
    currentOwner = owner;
    assert.ok(!(await items(owner)).some((i) => i.key === key));
    await call(owner, "admin/housing/pm-applications/" + id + "/reject", {}, 409);
    assert.equal((await me(user)).receipts[0].status, "APPROVED");
    await openWork(owner, key, 404);
    const receipt = (await items(user)).find((item) => item.lane === "receipt" && item.focus === key)!;
    assert.ok(receipt && !receipt.read);
    await openWork(guest, receipt.key, 404);
    await openWork(user, receipt.key);
    assert.ok((await items(user)).find((item) => item.key === receipt.key)?.read);
    return result.propertyManagerId;
  }
  const prefPath = "hub/work-inbox/delivery";
  await call(a, prefPath, { scope: "administration", mode: "immediate" }, 403, "PATCH");
  await call(owner, prefPath, { scope: "administration", mode: "daily" }, 200, "PATCH");
  await call(owner, prefPath, { scope: "personal", mode: "immediate" }, 200, "PATCH");
  await call(owner, prefPath, { scope: "personal", mode: "never" }, 400, "PATCH");
  assert.deepEqual(await call(owner, prefPath), {
    personal: "immediate",
    business: "regular",
    administration: "daily",
  });
  assert.equal((await call(a, prefPath)).personal, "regular");
  const managerId = await account(a, "Rental Co");
  await account(b, "Rental Co");
  const otherId = await account(other, "Other Co");
  const room = createHousingPost(db, { type: "OFFERING", userId: a, headline: "My own room" });
  const forming = createHousingPost(db, { type: "FORMING", userId: b, headline: "My group" });
  const legacy = createHousingPost(db, {
    type: "MANAGED",
    userId: a,
    propertyManagerId: managerId,
    headline: "Already live",
    name: "Legacy",
  });
  await call(a, "housing/" + legacy, { rent: "1100" }, 200, "PATCH");
  assert.equal((await call(guest, "housing/" + legacy)).rent, "1100");

  const { id } = await access(a);
  assert.equal((await access(a)).id, id);
  await call(guest, "admin/housing/grants", undefined, 403);
  await call(guest, "admin/housing/grants/" + id, { action: "approve", version: 1, verified: true }, 403);
  await decide(id, "approve", 1, { verified: false }, 400);
  await decide(id, "request-proof", 1, { feedback: "Send a work reference" });
  await call(b, "housing/pm/grants/" + id + "/proof", { proof: "Private credentials", version: 2 }, 403);
  await call(a, "housing/pm/grants/" + id + "/proof", { proof: "Private credentials", version: 2 });
  const receipt = (await me(a)).receipts[0];
  assert.equal(receipt.status, "PROOF");
  await call(b, "housing/pm/receipts/" + receipt.id + "/read", {}, 403);
  await call(a, "housing/pm/receipts/" + receipt.id + "/read", {});
  assert.equal((await me(a)).receipts[0].read, true);
  const draft = { type: "MANAGED", grantId: id, headline: "Studio B", rent: "1500", fees: "Unknown" };
  await call(a, "housing", draft, 403);
  await decide(id, "approve", 3, { sourceUrl: "https://approved.example.invalid/unit" });
  await decide(id, "approve", 3, {}, 409);
  const approved = (await grants()).find((g: any) => g.id === id);
  assert.deepEqual(
    approved.history.map((h: any) => h.action),
    ["approve", "proof", "request-proof", "request"],
  );
  assert.doesNotMatch(JSON.stringify((await me(a)).grants), /Private credentials/);
  const desk = db.prepare("SELECT * FROM owner_desk_items WHERE kind LIKE 'property_manager_%'").all() as any[];
  assert.ok(desk.every((d) => d.status === "RESOLVED"));
  assert.doesNotMatch(JSON.stringify(desk), /Private credentials/);
  const rival = await access(other, " Eastbank  LOFTS ");
  await decide(rival.id, "approve", 1, {}, 409);
  const second = await access(b);
  await decide(second.id, "approve", 1);
  await call(a, "housing", { ...draft, name: "Unapproved building" }, 403);
  await call(a, "housing", { ...draft, sourceUrl: "https://rental.example.invalid.other.invalid" }, 400);
  await call(b, "housing", draft, 403);
  const post = await call(a, "housing", draft);
  assert.equal(post.status, "DRAFT");
  await call(guest, "housing/" + post.id, undefined, 404);
  await call(guest, "housing/" + post.id + "/build-haus", {}, 404);
  const control = (actor: number, action: string, version: number, fields = {}, expected = 200) =>
    call(actor, "housing/pm/units/" + post.id, { action, version, ...fields }, expected);
  await control(other, "publish", 1, {}, 403);
  await control(a, "publish", 1);
  await control(a, "publish", 1, {}, 409);
  await call(a, "housing/" + post.id, { status: "ACTIVE", version: 2 }, 400, "PATCH");
  const live = () => call(guest, "housing/" + post.id);
  assert.equal((await live()).fees, "Unknown");
  assert.equal((await live()).vacancyConfirmedUntil, null);
  assert.equal((await me(b)).units[0].id, post.id);
  assert.deepEqual((await me(other)).units, []);
  const source = "admin/housing/sources/" + approved.sourceId + "/observations";
  const change = {
    unitId: post.id,
    field: "rent",
    value: "1550",
    version: 2,
    observedAt: new Date().toISOString(),
  };
  const proposal = await call(owner, source, change);
  assert.equal((await call(owner, source, change)).id, proposal.id);
  assert.equal((await live()).rent, "1500");
  assert.equal((await me(a)).observations.length, 1);
  const review = "housing/pm/observations/" + proposal.id;
  await call(other, review, { version: 2, action: "publish" }, 403);
  const changeKey = "change-" + proposal.id;
  assert.equal((await items(a)).filter((i) => i.key === changeKey).length, 1);
  await openWork(a, changeKey);
  assert.ok((await items(b)).some((i) => i.key === changeKey && !i.read));
  await openWork(other, changeKey, 404);
  await call(b, review, { version: 2, action: "publish" });
  await openWork(a, changeKey, 404);
  assert.ok(!(await items(b)).some((i) => i.key === changeKey));
  assert.equal((await live()).rent, "1550");
  assert.equal((await live()).vacancyConfirmedUntil, null);
  await call(b, review, { version: 2, action: "publish" }, 403);
  await call(owner, source, { ...change, version: 3, observedAt: "2000-01-01T00:00:00Z" }, 409);
  await call(owner, source, { ...change, version: 3, observedAt: new Date().toISOString(), value: "" }, 400);
  const pending = await call(owner, source, {
    ...change,
    version: 3,
    observedAt: new Date().toISOString(),
    value: "1600",
  });
  const conflict = await call(owner, source, {
    ...change,
    version: 3,
    observedAt: new Date().toISOString(),
    value: "1700",
  });
  assert.equal(conflict.conflict, true);
  await call(a, "housing/pm/observations/" + pending.id, { action: "publish", version: 3 }, 403);
  await control(a, "confirm", 3, { until: new Date(Date.now() + 60000).toISOString() });
  assert.ok((await live()).vacancyConfirmedUntil);
  await control(a, "fill", 4);
  await call(guest, "housing/" + post.id, undefined, 404);
  await control(b, "relist", 5);
  const prior = await call(owner, source, {
    ...change,
    version: 6,
    observedAt: new Date().toISOString(),
    value: "1800",
  });
  assert.equal((await grants()).find((g: any) => g.id === id).pausedCount, 0);
  await decide(id, "revoke", 4);
  assert.ok((await items(a)).some(item => item.focus === "grant-" + id && item.urgency === "urgent-change"));
  assert.equal((await grants()).find((g: any) => g.id === second.id).pausedCount, 1);
  assert.equal((await live()).rent, "1550");
  await openWork(a, "change-" + prior.id, 404);
  await call(a, "housing/pm/observations/" + prior.id, { action: "publish", version: 6 }, 403);
  await call(a, "housing/" + post.id, { rent: "5", version: 6 }, 403, "PATCH");
  assert.deepEqual((await me(a)).observations, []);
  assert.throws(() => createBoardArchive(db).archive("housing", post.id, a), /Use Manage/);
  await decide(second.id, "suspend", 2);
  await call(guest, "housing/" + post.id, undefined, 404);
  await decide(second.id, "restore", 3);
  assert.equal((await me(b)).units[0].status, "PAUSED");
  await call(guest, "housing/" + post.id, undefined, 404);
  await call(b, "housing/pm/observations/" + prior.id, { action: "publish", version: 6 }, 403);
  await control(b, "relist", 6, {}, 409);
  await control(b, "relist", 7);
  assert.equal((await live()).rent, "1550");
  await call(owner, source, { ...change, version: 8, observedAt: new Date().toISOString() }, 403);
  for (const id of [room, forming, legacy]) assert.equal((await call(guest, "housing/" + id)).status, "ACTIVE");
  const waiting = await access(other, "River house");
  await call(owner, "admin/housing/property-managers/" + otherId, undefined, 200, "DELETE");
  assert.equal(
    db
      .prepare(
        "SELECT status FROM owner_desk_items WHERE kind='property_manager_grant' AND json_extract(meta_json,'$.grantId')=?",
      )
      .pluck()
      .get(waiting.id),
    "RESOLVED",
  );
  assert.equal(
    (await items(owner)).some((i) => i.focus === "grant-" + waiting.id),
    false,
  );

  await t.test(
    "vacancies remind once per stage, expire after grace and require an explicit relist",
    async (t) => {
      const day = 86_400_000;
      const start = Date.now();
      let clock = start;
      t.mock.method(Date, "now", () => clock);
      const reminders = async (actor: number) =>
        (await items(actor)).filter((i) => i.focus === "unit-" + post.id);
      const saves = createBoardSaves(db);
      await control(b, "confirm", 8, { until: new Date(start + 9 * day).toISOString() }, 400);
      await control(b, "confirm", 8);
      const due = new Date(start + 7 * day).toISOString();
      const schedule = (await me(b)).units[0].vacancy;
      assert.equal(schedule.due, due);
      assert.equal(schedule.hide, new Date(start + 8 * day).toISOString());
      assert.equal((await live()).vacancyConfirmedUntil, due);
      assert.equal((await live()).vacancy, undefined);
      assert.equal((await live()).vacancyExpired, undefined);
      clock = start + 3 * day - 1;
      assert.deepEqual(await reminders(b), []);
      clock++;
      const first = await reminders(b);
      assert.equal(first.length, 1);
      assert.equal(first[0].read, false);
      assert.equal(first[0].urgency, undefined);
      assert.equal(first[0].at, schedule.reminder);
      assert.deepEqual(await reminders(a), []);
      assert.deepEqual(await reminders(guest), []);
      await openWork(b, first[0].key);
      await call(b, "housing/" + post.id, { version: 9, rent: "1560" }, 200, "PATCH");
      assert.deepEqual(await reminders(b), [{ ...first[0], read: true }]);
      clock = start + 7 * day - 1;
      assert.equal((await live()).vacancyConfirmedUntil, due);
      clock++;
      assert.equal((await live()).vacancyConfirmedUntil, null);
      assert.equal((await me(b)).units[0].vacancy.stage, "grace");
      const last = await reminders(b);
      assert.equal(last.length, 1);
      assert.equal(last[0].at, due);
      assert.equal(last[0].read, false);
      assert.equal(last[0].urgency, "approval");
      await openWork(b, first[0].key, 404);
      await openWork(b, last[0].key);
      assert.deepEqual(await reminders(b), [{ ...last[0], read: true }]);
      // Confirm during grace, then miss the next deadline.
      await control(b, "confirm", 10);
      const next = clock;
      assert.deepEqual(await reminders(b), []);
      clock = next + 3 * day;
      assert.notEqual((await reminders(b))[0].key, first[0].key);
      clock = next + 8 * day - 1;
      assert.equal((await live()).status, "ACTIVE");
      assert.ok(saves.isPublic("housing", post.id));
    const bookmark = () => call(guest, "housing/" + post.id + "/save", {});
    assert.equal((await bookmark()).saved, true);
      const before = await call(guest, "housing/stats");
      clock++;
      assert.equal(saves.isPublic("housing", post.id), false);
    assert.equal((await bookmark()).saved, false);
    assert.equal((await bookmark()).saved, false);
      const board = await call(guest, "housing");
      assert.equal(
        board.posts.some((p: { id: number }) => p.id === post.id),
        false,
      );
      assert.equal(board.stats.roomsOpen, before.roomsOpen - 1);
      await call(guest, "housing/" + post.id, undefined, 404);
      const expired = (await me(b)).units[0];
      assert.equal(expired.status, "PAUSED");
      assert.equal(expired.vacancyExpired, true);
      assert.equal(expired.vacancy, null);
      assert.equal(expired.version, 12);
      assert.deepEqual(await reminders(b), []);
      await control(b, "confirm", 11, {}, 409);
      await control(b, "confirm", 12, {}, 400);
      await control(b, "relist", 12);
      assert.equal((await live()).status, "ACTIVE");
      assert.equal((await me(b)).units[0].vacancy.stage, "current");
      for (const id of [room, forming, legacy])
        assert.equal((await call(guest, "housing/" + id)).status, "ACTIVE");
    },
  );
});
