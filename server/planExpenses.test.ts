import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import Database from "better-sqlite3";
import express from "express";
import { friendPlansPath } from "@shared/friendPlans";
import { expenseCents, expenseDollars, recordedShareCents } from "@shared/planExpenses";
import { registerFriendPlans } from "./friendPlans";

async function fixture(t: TestContext, legacy = false) {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, display_name TEXT, status TEXT, shadow_banned INTEGER);
    CREATE TABLE member_blocks(blocker_user_id INTEGER,blocked_user_id INTEGER);
    CREATE TABLE follow_blocks(blocker_user_id INTEGER,blocked_user_id INTEGER);
    CREATE TABLE follows(follower_user_id INTEGER,following_user_id INTEGER);
    INSERT INTO users VALUES(1,'jordan','Jordan','active',0),(2,'lee','Lee','active',0),
      (3,'sam','Sam','active',0),(4,'pat','Pat','active',0),(5,'ed','Ed','active',0);
  `);
  if (legacy) db.exec(`
    CREATE TABLE friend_plan_expenses (
      plan TEXT NOT NULL, author INTEGER NOT NULL, request_id TEXT NOT NULL,
      label TEXT NOT NULL, cents INTEGER NOT NULL, members TEXT NOT NULL,
      PRIMARY KEY(plan,author,request_id)
    );
    INSERT INTO friend_plan_expenses VALUES('sat',1,'old','Dinner',9000,'[1,2,3]');
  `);
  const app = express();
  app.use(express.json());
  registerFriendPlans(
    app,
    db,
    (req, res, next) => {
      const userId = Number(req.get("test-user"));
      if (!userId) return res.sendStatus(401);
      Object.assign(req, { session: { userId } });
      next();
    },
    {
      now: () => 100,
      inbox: () => assert.fail("HP1 sends no notifications"),
      catalogue: () => [],
      show: () => null,
      stopTime: () => null,
      sameOrigin: (req) => req.get("origin") === "https://zaylist.test",
      moderate: (res, _board, fields) => {
        if (fields.expense !== "blocked") return false;
        res.status(422).json({ error: "Check your text." });
        return true;
      },
    },
  );
  db.exec(`
    INSERT INTO friend_plans(id,owner,city,name,starts_at,request_id) VALUES('sat',1,'Portland','Saturday',200,'test');
    INSERT INTO friend_plan_members(plan,member,status) VALUES
      ('sat',1,'joined'),('sat',2,'joined'),('sat',3,'joined'),('sat',4,'invited');
  `);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("Missing local test server");
  const url = "http://127.0.0.1:" + addr.port + friendPlansPath + "/sat/expenses";
  async function request(user: number, body?: unknown, status = 200, origin = "https://zaylist.test", include = false) {
    const response = await fetch(url + (include ? "?include=participants" : ""), {
      method: body ? "POST" : "GET",
      headers: { "test-user": String(user), origin, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const content = await response.text();
    assert.equal(response.status, status, content);
    if (status === 401) return;
    assert.match(response.headers.get("cache-control") || "", /no-store/);
    return JSON.parse(content);
  }
  const dinner = { requestId: randomUUID(), label: "Dinner", cents: 9000, members: [1, 2, 3] };
  const details = (user: number, status = 200) => request(user, undefined, status, undefined, true);
  return { db, request, dinner, details };
}

test("HP1 records only, split in cents, retried writes do not duplicate", async (t) => {
  const { request, dinner } = await fixture(t);
  assert.deepEqual(await request(1), []);
  await request(1, dinner, 201);
  await request(1, dinner);
  await request(1, { ...dinner, cents: 123 }, 409);
  await request(2, { ...dinner, requestId: randomUUID(), label: "Parking", cents: 1800 }, 201);
  assert.deepEqual(await request(3), [
    { label: "Dinner", cents: 9000, people: 3, shareCents: 3000 },
    { label: "Parking", cents: 1800, people: 3, shareCents: 600 },
  ]);
  await request(2, { ...dinner, requestId: randomUUID(), cents: 1001 }, 201);
  const shares = await Promise.all([1, 2, 3].map(async (id) => (await request(id))[2].shareCents));
  assert.deepEqual(shares, [334, 334, 333]);
});

test("HP1 W049–050 only selected participants see parking or count it in their share", async (t) => {
  const { request, dinner } = await fixture(t);
  await request(1, dinner, 201); // An older client splits dinner with all three.
  const parking = { ...dinner, requestId: randomUUID(), label: "Parking", cents: 1200, participants: [3, 1] };
  const leeBefore = await request(2);
  await request(3, parking, 201);
  await request(3, { ...parking, participants: [1, 3] });
  await request(3, { ...parking, participants: [2, 3] }, 409);
  const jordan = await request(1);
  const lee = await request(2);
  assert.deepEqual(jordan, [
    { label: "Dinner", cents: 9000, people: 3, shareCents: 3000 },
    { label: "Parking", cents: 1200, people: 2, shareCents: 600 },
  ]);
  assert.deepEqual(await request(3), jordan);
  assert.deepEqual(lee, leeBefore);
  assert.deepEqual(lee, [jordan[0]]);
  assert.equal(expenseDollars(recordedShareCents(jordan)), "$36.00");
  assert.equal(expenseDollars(recordedShareCents(lee)), "$30.00");
});

test("HP1 W050 names only selected joined participants and never guesses who paid an old record", async t => {
  const { db, request, dinner, details } = await fixture(t, true);
  const sharedDinner = { label: "Dinner", cents: 9000, people: 3, shareCents: 3000, sharedWith: ["Lee", "Sam"] };
  assert.deepEqual(await details(1), [sharedDinner]);
  const leeBefore = await details(2);
  const parking = { ...dinner, label: "Parking", cents: 1200, participants: [1, 3], payer: 3 };
  for (const payer of [2, 4, 5]) await request(1, { ...parking, payer }, 422);
  for (const payer of [0, "3", -3]) await request(1, { ...parking, payer }, 400);
  await request(1, parking, 201);
  await request(1, parking);
  await request(1, { ...parking, payer: 1 }, 409);
  const row = { label: "Parking", cents: 1200, people: 2, shareCents: 600 };
  assert.deepEqual(await details(1), [sharedDinner, { ...row, sharedWith: ["Sam"], paidBy: "Sam" }]);
  assert.deepEqual((await details(3))[1], { ...row, sharedWith: ["Jordan"], paidBy: "you" });
  assert.deepEqual(await details(2), leeBefore);
  assert.deepEqual((await request(1))[1], row);
  await details(4, 404);
  await details(5, 404);
  db.exec("UPDATE users SET display_name='Samuel' WHERE id=3");
  assert.deepEqual((await details(1))[1], { ...row, sharedWith: ["Samuel"], paidBy: "Samuel" });
  db.exec("UPDATE friend_plan_members SET status='declined' WHERE member=3");
  assert.deepEqual(await details(1), []);
  await details(3, 404);
});

test("HP1 requires the author, another joined member and an independent current roster", async (t) => {
  const { db, request, dinner } = await fixture(t);
  for (const participants of [[], [1], [2, 3], [1, 1], [1, 3, 3], [1, 4], [1, 5], [1, "3"]]) {
    await request(1, { ...dinner, participants }, 400);
  }
  const selected = { ...dinner, participants: [1, 3] };
  await request(1, { ...selected, members: [1, 3] }, 409);
  await request(1, { ...selected, members: [1, 2, 3, 4], participants: [1, 4] }, 409);
  assert.deepEqual(await request(1), []);
  db.exec("UPDATE friend_plan_members SET status='joined' WHERE member=4");
  await request(1, selected, 409);
  await request(1, { ...selected, members: [1, 2, 3, 4] }, 201);
  assert.deepEqual(await request(4), []);
  assert.deepEqual(await request(2), []);
  db.exec("INSERT INTO member_blocks VALUES(1,3)");
  assert.deepEqual(await request(1), []);
  assert.deepEqual(await request(3, undefined, 404), { error: "This plan is unavailable." });
  await request(1, { ...selected, members: [1, 2, 3, 4] }, 409);
});

test("HP1 cent remainders have a stable order and a plan owner cannot inspect an excluded split", async t => {
  const { db, request, dinner, details } = await fixture(t);
  const split = { ...dinner, label: "Parking", cents: 1201, participants: [3, 2], payer: 2 };
  await request(3, split, 201);
  db.exec("UPDATE friend_plan_members SET status='joined' WHERE member=4");
  await request(3, split); // A lost receipt does not re-split the cost with a new member.
  assert.deepEqual(await request(4), []);
  assert.deepEqual(await request(1), []);
  assert.deepEqual(await details(1), []);
  assert.deepEqual(await details(4), []);
  assert.equal(recordedShareCents(await request(2)), 601n);
  assert.equal(recordedShareCents(await request(3)), 600n);
  assert.equal(expenseDollars(recordedShareCents([])), "$0.00");
  db.exec("INSERT INTO member_blocks VALUES(2,3)");
  assert.deepEqual(await details(2), []);
  assert.deepEqual(await details(3), []);
});

test("HP1 denies outsiders, invites, stale rosters, hidden participants and cross-origin writes", async (t) => {
  const { db, request, dinner } = await fixture(t);
  await request(0, undefined, 401);
  for (const id of [4, 5]) {
    await request(id, undefined, 404);
    await request(id, dinner, 404);
  }
  await request(1, dinner, 403, "https://elsewhere.test");
  for (const cents of [0, -500, 100.1, "100"]) await request(1, { ...dinner, cents }, 400);
  await request(1, { ...dinner, label: "blocked" }, 422);
  await request(1, { ...dinner, paid: true }, 400);
  await request(1, { ...dinner, members: [1, 2] }, 409);
  assert.deepEqual(await request(1), []);
  await request(1, dinner, 201);
  db.exec("UPDATE friend_plan_members SET status='joined' WHERE member=4");
  assert.deepEqual(await request(4), []);
  assert.equal((await request(1))[0].shareCents, 3000);
  db.exec("INSERT INTO member_blocks VALUES(2,3)");
  assert.deepEqual(await request(2), []);
  assert.deepEqual(await request(3), []);
  db.exec("DELETE FROM friend_plans");
  assert.equal(db.prepare("SELECT 1 FROM friend_plan_expenses").all().length, 0);
});

test("HP1 decimal money input is exact and rejects invalid values", () => {
  assert.equal(expenseCents("1.15"), 115);
  assert.equal(expenseCents("12.2"), 1220);
  assert.equal(expenseCents("90"), 9000);
  assert.equal(expenseDollars(100001), "$1,000.01");
  for (const value of ["", "1.001", "0", "-2", "3e4", "x", "9123456789123456789"]) {
    assert.equal(expenseCents(value), null);
  }
});
