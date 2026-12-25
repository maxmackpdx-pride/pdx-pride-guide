import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import express, { type RequestHandler } from "express";
import { friendPlansPath, type FriendPlan } from "@shared/friendPlans";
import { parsePacificDateTime } from "@shared/missedConnections";
import type { DecisionNotice } from "./decisionInbox";
import { registerFriendPlans } from "./friendPlans";
import { registerInboxDelivery } from "./inboxDelivery";

const at = (time: string) => parsePacificDateTime("2027-02-13T" + time)!;
const first = { action: "dinner", placeId: 9, startsAt: "2027-02-13T18:30", partySize: 3, expectedRevision: 0 };
const change = { ...first, placeId: 23, partySize: 5, expectedRevision: 1 };
const retry = { action: "retryDinner", expectedRevision: 1 };
const delivery = "/api/inbox/delivery";

async function fixture(t: TestContext) {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT,display_name TEXT,status TEXT,shadow_banned INTEGER);
    CREATE TABLE member_blocks(blocker_user_id INTEGER,blocked_user_id INTEGER);
    CREATE TABLE follow_blocks(blocker_user_id INTEGER,blocked_user_id INTEGER);
    CREATE TABLE follows(follower_user_id INTEGER,following_user_id INTEGER);
    CREATE TABLE messages(id INTEGER PRIMARY KEY);
    INSERT INTO users VALUES(1,'owner',NULL,'active',0),(2,'joined',NULL,'active',0),
      (3,'waiting',NULL,'active',0),(4,'declined',NULL,'active',0),(5,'outside',NULL,'active',0);
    CREATE TABLE businesses(id INTEGER PRIMARY KEY,name TEXT,type TEXT,active INTEGER,status TEXT,
      address TEXT,locations TEXT,hours TEXT,description TEXT);
    INSERT INTO businesses(id,name,type,active,status,address,locations) VALUES
      (9,'Sidecar','restaurant',1,'OPEN','100 Test Ave',NULL),
      (23,'Juniper','restaurant',1,'OPEN','200 Test Ave',NULL),
      (24,'Closed','restaurant',1,'CLOSED',NULL,NULL),
      (25,'Hidden','restaurant',0,'OPEN',NULL,NULL),
      (26,'Other','healthcare',1,'OPEN',NULL,NULL),
      (27,'Chain','restaurant',1,'OPEN',NULL,'[{"address":"A"},{"address":"B"}]');
  `);
  let clock = at("15:00");
  const app = express();
  app.use(express.json());
  const auth: RequestHandler = (req, _res, next) => {
    Object.assign(req, { session: { userId: Number(req.get("test-user")) } });
    next();
  };
  const inbox: DecisionNotice = () => assert.fail("Use the local outbox");
  const offline = new Set<number>();
  const notices: { to: number; subject: string; body: string; options: object }[] = [];
  const pushes: number[] = [];
  const transport = {
    resolveGuideAdminUser: () => ({ id: 100 }),
    sendMessage(_sender: number, to: number, subject: string, body: string, options: object) {
      if (offline.has(to)) throw Error("Local failure");
      notices.push({ to, subject, body, options });
      return { to };
    },
    scheduleMessagePush({ to }: { to: number }) { pushes.push(to); },
  } as unknown as Parameters<typeof registerInboxDelivery>[3];
  registerInboxDelivery(app, db, auth, transport, inbox);
  registerFriendPlans(app, db, auth, {
    now: () => clock, inbox, catalogue: () => [], show: () => null,
    stopTime: () => at("23:30"), sameOrigin: () => true, moderate: () => false,
  });
  db.prepare(`INSERT INTO friend_plans(id,owner,name,city,starts_at,request_id,closes_at,revision)
    VALUES('p',1,'Personal name','Portland',?,'request',?,7)`).run(at("17:00"), at("16:00"));
  db.exec(`
    INSERT INTO friend_plan_members VALUES ('p',1,'joined',21,'confirmed',0),('p',2,'joined',22,'maybe',1),
      ('p',3,'invited',NULL,NULL,0),('p',4,'declined',NULL,NULL,0);
    INSERT INTO friend_plan_times VALUES ('p',1,'secret-room');
    INSERT INTO friend_plan_arrivals VALUES ('p',2,7,22,777);
  `);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("Missing test server");
  const origin = "http://127.0.0.1:" + addr.port;
  async function request(user: number, path: string, data?: object, expected = 200) {
    const response = await fetch(origin + path, {
      method: data ? "POST" : "GET",
      headers: { origin, "test-user": String(user), "content-type": "application/json" },
      body: data && JSON.stringify(data),
    });
    const text = await response.text();
    assert.equal(response.status, expected, text);
    return JSON.parse(text);
  }
  const update = (user: number, data: object, expected = 200) => request(user, friendPlansPath + "/p", data, expected);
  const read = async (user: number) => (await request(user, friendPlansPath) as FriendPlan[])[0];
  return { db, update, read, request, offline, notices, pushes, setTime(time: string) { clock = at(time); } };
}

test("W044, W053, W074 to W076 and W516 share one public stop without changing other decisions", async t => {
  const { db, update, read, notices, pushes, setTime } = await fixture(t);
  const stable = () => ["friend_plans", "friend_plan_members", "friend_plan_arrivals", "friend_plan_times"]
    .map(table => db.prepare("SELECT * FROM " + table).all());
  const before = stable();
  assert.equal((await read(1)).dinnerRevision, 0);
  await update(2, first, 403);
  for (const user of [3, 4, 5]) await update(user, first, 404);
  for (const user of [4, 5]) assert.equal(await read(user), undefined);
  for (const placeId of [24, 25, 26, 27, 999]) await update(1, { ...first, placeId }, 409);
  for (const patch of [{ partySize: 0 }, { partySize: 6 }, { partySize: 1.5 }, { startsAt: "2027-02-14T18:30" },
    { startsAt: "2027-02-13T15:00" }, { name: "Fake" }, { saved: [9, 23] }, { gatheringId: "secret-room" }])
    await update(1, { ...first, ...patch }, 400);
  assert.deepEqual(await update(1, first), { id: "p" });
  const invited = await read(3);
  assert.deepEqual(invited.dinner, {
    name: "Sidecar", placeId: 9, startsAt: at("18:30"), partySize: 3, revision: 1, notifyFailed: false,
  });
  assert.deepEqual(invited.members, []);
  assert.equal(invited.poll, null);
  assert.deepEqual(invited.privateStops, []);
  assert.deepEqual((await read(2)).privateStops, [{ label: "Private stop", at: at("23:30") }]);
  assert.doesNotMatch(JSON.stringify(invited), /secret-room|Juniper|100 Test Ave/);
  assert.doesNotMatch(JSON.stringify(notices), /Sidecar|secret-room|Personal name|Test Ave|18:30/);
  await update(1, { ...first, expectedRevision: 1 });
  await update(1, { ...change, expectedRevision: 0 }, 409);
  assert.deepEqual(pushes, [2, 3]);
  await update(1, change);
  assert.deepEqual(pushes, [2, 3, 2, 3]);
  assert.equal((await read(2)).dinner?.partySize, 5);
  assert.equal((await read(3)).dinner?.name, "Juniper");
  assert.deepEqual(stable(), before);
  db.exec("UPDATE businesses SET active=0, name='Now private' WHERE id=23");
  const hidden = await read(1);
  assert.equal(hidden.dinner, null);
  assert.equal(hidden.dinnerRevision, 2);
  assert.doesNotMatch(JSON.stringify(await read(2)), /Now private|Juniper/);
  setTime("17:00");
  assert.equal(await read(3), undefined);
  await update(1, { ...first, expectedRevision: 2 });
  assert.deepEqual(pushes, [2, 3, 2, 3, 2]);
  assert.equal((await read(1)).dinnerRevision, 3);
});

test("W515 retries only missed recipients of the latest revision and preserves all plan data", async t => {
  const { db, update, read, request, offline, pushes } = await fixture(t);
  offline.add(2);
  assert.deepEqual(await update(1, first), { id: "p", deliveryPending: true });
  assert.deepEqual(pushes, [3]);
  assert.equal((await read(1)).dinner?.notifyFailed, true);
  assert.equal((await read(2)).dinner?.notifyFailed, false);
  const pending = (await request(1, delivery)).items;
  assert.deepEqual(pending.map((item: { title: string }) => item.title), ["Group plan update"]);
  assert.deepEqual((await request(2, delivery)).items, []);
  await update(2, retry, 403);
  await update(1, { ...retry, placeId: 9 }, 400);
  await update(1, { ...retry, expectedRevision: 0 }, 409);
  const before = db.prepare("SELECT * FROM friend_plan_dinner").get();
  assert.deepEqual(await update(1, retry), { id: "p", deliveryPending: true });
  offline.clear();
  assert.deepEqual(await update(1, retry), { id: "p" });
  await update(1, retry, 409);
  assert.equal((await read(1)).dinner?.notifyFailed, false);
  assert.deepEqual((await request(1, delivery)).items, []);
  assert.deepEqual(pushes, [3, 2]);
  assert.deepEqual(db.prepare("SELECT * FROM friend_plan_dinner").get(), before);
});

test("W515 never revives a superseded, expired, blocked or unavailable notice", async t => {
  const { db, update, request, read, offline, pushes, setTime } = await fixture(t);
  offline.add(2);
  offline.add(3);
  await update(1, first);
  const old = (await request(1, delivery)).items;
  await update(1, change);
  offline.clear();
  await update(1, retry, 409);
  for (const item of old) await request(1, delivery + "/" + item.id + "/retry", {}, 404);
  db.exec("INSERT INTO member_blocks VALUES (2,1)");
  assert.equal(await read(2), undefined);
  assert.equal((await request(1, delivery)).items.length, 1);
  setTime("17:00");
  assert.equal((await read(1)).dinner?.notifyFailed, false);
  await update(1, { ...retry, expectedRevision: 2 }, 409);
  db.exec("DELETE FROM member_blocks; UPDATE businesses SET status='CLOSED' WHERE id=23");
  await update(1, { ...retry, expectedRevision: 2 }, 409);
  assert.deepEqual(pushes, []);
});
