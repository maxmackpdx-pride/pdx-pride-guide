import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import Database from "better-sqlite3";
import { parsePacificDateTime } from "@shared/missedConnections";
import { pickupsPath, type RidePickup } from "@shared/ridePickups";
import type { DecisionNotice } from "./decisionInbox";
import { createPlanningStore } from "./eventPlanning";
import { registerRidePickups } from "./ridePickups";

const at = (t: string) => parsePacificDateTime("2027-02-13T" + t)!;
async function fixture(t: TestContext) {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT,status TEXT);
    CREATE TABLE events(id INTEGER PRIMARY KEY);
    CREATE TABLE gig_posts(id INTEGER PRIMARY KEY);
    CREATE TABLE member_blocks(blocker_user_id INTEGER,blocked_user_id INTEGER);
    CREATE TABLE night_ride_plans(offer_id INTEGER PRIMARY KEY,kind TEXT,leave_by INTEGER,departed INTEGER);
    INSERT INTO users VALUES(1,'driver','active'),(2,'rider','active'),(3,'another','active'),(4,'other','active');
    INSERT INTO events VALUES(10);
  `);
  createPlanningStore(db);
  const app = express();
  app.use(express.json());
  let time = at("17:00");
  const sent: Parameters<DecisionNotice>[0][] = [];
  const picks = registerRidePickups(
    app,
    db,
    (req, res, next) => {
      const userId = Number(req.get("test-user"));
      if (!userId) return res.sendStatus(401);
      Object.assign(req, { session: { userId } });
      next();
    },
    (id, day) =>
      id === 10 && day === "2027-02-13"
        ? { title: "Show", dateStart: "2027-02-13T21:00", dateEnd: "2027-02-13T23:00" }
        : undefined,
    (n) => {
      sent.push(n);
    },
    () => time,
  );
  db.exec(`
    INSERT INTO event_ride_offers VALUES(7,10,'2027-02-13',1,'Kerns',3);
    INSERT INTO night_ride_plans VALUES(7,'carpool',${at("20:20")},NULL);
    INSERT INTO event_ride_requests VALUES(7,2,0),(7,3,0);
    UPDATE event_ride_requests SET accepted=1 WHERE rider_id=2;
  `);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((ok) => server.once("listening", ok));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("Missing test server");
  t.after(() => {
    server.close();
    db.close();
  });
  const origin = "http://127.0.0.1:" + addr.port;
  async function api(user: number, id = "", body?: object, expected = 200): Promise<RidePickup[]> {
    const res = await fetch(origin + pickupsPath + (id ? "/" + id : ""), {
      method: body ? "POST" : "GET",
      headers: { "test-user": String(user), origin, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const raw = await res.text();
    assert.equal(res.status, expected, raw);
    if (expected !== 200) return [];
    assert.match(res.headers.get("cache-control") || "", /no-store/);
    return JSON.parse(raw);
  }
  return {
    db,
    api,
    sent,
    tick: (now: string) => {
      time = at(now);
      picks.remind();
    },
  };
}

test("only the accepted rider can answer and the original reminder survives a refusal", async (t) => {
  const { api, db, tick, sent } = await fixture(t);
  const [seat] = await api(2);
  assert.equal(seat.pickupAt, at("20:20"));
  assert.equal(seat.reminderAt, at("20:10"));
  assert.equal((await api(1))[0].id, seat.id);
  assert.deepEqual(await api(3), []);
  const propose = { action: "propose", version: 0, proposedAt: at("20:25") };
  await api(2, seat.id, propose, 403);
  await api(1, seat.id, propose);
  await api(1, seat.id, propose, 409);
  const keep = { action: "keep", version: 1 };
  await api(1, seat.id, keep, 403);
  await api(3, seat.id, keep, 404);
  await api(2, seat.id, keep);
  await api(2, seat.id, keep, 409);
  const [original] = await api(2);
  assert.equal(original.decision, "kept");
  assert.equal(original.pickupAt, seat.pickupAt);
  assert.equal(original.reminderAt, seat.reminderAt);
  tick("20:09");
  assert.deepEqual(
    sent.map((n) => n.to),
    [2, 1],
  );
  tick("20:10");
  tick("20:11");
  assert.deepEqual(
    sent.map((n) => n.to),
    [2, 1, 2],
  );
  db.exec("DELETE FROM event_ride_requests WHERE rider_id=2; INSERT INTO event_ride_requests VALUES(7,2,1);");
  assert.notEqual((await api(2))[0].id, seat.id);
  await api(2, seat.id, keep, 404);
});

test("accept replaces a single seat’s reminder, without leaking pickups or changing anyone else", async (t) => {
  const { api, db, tick, sent } = await fixture(t);
  const [seat] = await api(2);
  db.exec("UPDATE event_ride_requests SET accepted=1 WHERE rider_id=3");
  await api(1, seat.id, { action: "propose", version: 0, proposedAt: at("20:25") });
  const [pending] = await api(2);
  assert.equal(pending.pickupAt, at("20:20"));
  assert.equal(pending.proposedAt, at("20:25"));
  await api(2, seat.id, { action: "accept", version: 1 });
  const [current] = await api(2);
  assert.equal(current.pickupAt, at("20:25"));
  assert.equal(current.reminderAt, at("20:15"));
  assert.equal(current.decision, "accepted");
  assert.equal((await api(3))[0].pickupAt, at("20:20"));
  db.exec("INSERT INTO member_blocks VALUES(3,1)");
  assert.deepEqual(await api(3), []);
  tick("20:10");
  assert.equal(sent.length, 2);
  tick("20:15");
  tick("20:16");
  assert.deepEqual(
    sent.map((n) => n.to),
    [2, 1, 2],
  );
  assert.doesNotMatch(JSON.stringify(sent), /20:25|20:15|Kerns|driver|rider/);
  db.exec("UPDATE night_ride_plans SET departed=1");
  assert.deepEqual(await api(2), []);
});
