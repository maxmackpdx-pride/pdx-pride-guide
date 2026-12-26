import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import Database from "better-sqlite3";
import express from "express";
import { AFTERZ_THEMES } from "@shared/afterzPlans";
import type { Event } from "@shared/schema";
import type { IStorage } from "./storage";
import { registerNightRides } from "./nightRides";
import { createPlanningStore } from "./eventPlanning";
import { createRideNeeds } from "./rideNeeds";
import { registerAfterzInvites } from "./afterzInvites";

async function fixture(t: TestContext) {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,status TEXT,username TEXT,display_name TEXT);
    CREATE TABLE member_blocks(blocker_user_id INTEGER,blocked_user_id INTEGER);
    CREATE TABLE attendances(event_id INTEGER,user_id INTEGER,is_active INTEGER,expires_at TEXT);
    INSERT INTO users VALUES
     (1,'active','host','The Host'),(2,'active','public_handle','Public Guest'),
     (3,'active','next_guest','Pat'),(4,'active','extra','Sam');`);
  const app = express();
  app.use(express.json(), (req, _res, next) => {
    req.session = { userId: Number(req.get("account")) || undefined } as typeof req.session;
    next();
  });
  const event = {
    id: 10, title: "Concert", status: "LIVE", isPublic: true, isPrivate: false,
    dateStart: "2026-11-20T20:00:00", dateEnd: "2026-11-20T23:00:00", venueName: "Theater",
  } as Event;
  const service = registerAfterzInvites(app, db,
    (req, res, next) => req.session.userId ? next() : void res.sendStatus(401),
    () => Date.parse("2026-11-19T21:00:00-08:00"),
    { events: () => [event], event: id => id === event.id ? event : undefined, notify() {} });
  const srv = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => srv.once("listening", resolve));
  t.after(async () => {
    service.dispose();
    await new Promise<void>(resolve => srv.close(() => resolve()));
    db.close();
  });
  const api = async (account: number, suffix: string, body?: object, expected = 200) => {
    const res = await fetch(`http://127.0.0.1:${(srv.address() as AddressInfo).port}/api/afterz/${suffix}`, {
      method: body ? "POST" : "GET",
      headers: { account: String(account), "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    const data = await res.json();
    assert.equal(res.status, expected, JSON.stringify({ account, suffix, data }));
    return data;
  };
  const make = (input: object = {}, expected = 201) => api(1, "gatherings", {
    title: "The night", requestId: randomUUID(), confirmed18: true, capacity: 1, ...input,
  }, expected);
  return { api, make, db };
}

test("Private Max Spots is a hard cap, including VIPs. Only the host sees the queue.", async t => {
  const { api, make, db } = await fixture(t);
  const plan = { theme: "cozy", bring: ["drinks", "mugs"] };
  const { id } = await make(plan);
  const room = "gatherings/" + id;
  assert.equal((await api(0, room)).plan, undefined);
  assert.equal((await api(1, room)).capacity, 1);
  assert.deepEqual((await api(1, "gatherings"))[0].plan.bring, plan.bring);
  assert.deepEqual(await api(1, "nights"), []);
  assert.deepEqual(await api(1, "board"), []);
  for (const member of [2, 3]) await api(member, room + "/request", { confirmed18: true, profileConsent: "zaylist" });
  await api(1, room + "/guests/2", { status: "accepted" });
  db.prepare("INSERT INTO afterz_vips VALUES(1,4)").run();
  assert.equal((await api(4, room + "/request", { confirmed18: true, profileConsent: "zaylist" })).status, "waitlisted");
  await api(1, room + "/guests/4", { status: "accepted" }, 409);
  assert.equal((await api(3, room)).role, "waitlisted");
  assert.equal((await api(3, room)).requests, undefined);
  assert.equal((await api(2, room)).requests, undefined);
  await api(3, room + "/chat", undefined, 403);
  await api(3, room + "/second", {});
  assert.equal((await api(3, room)).renewed, true);
  await api(3, room + "/capacity", { capacity: 2 }, 403);
  await api(1, room + "/capacity", { capacity: 2 });
  assert.equal((await api(3, room)).role, "pending");
  assert.equal((await api(1, room)).requests[1].renewed, 1);
  await api(1, room + "/guests/3", { status: "accepted" });
  await api(1, room + "/capacity", { capacity: 1 }, 409);
  assert.equal((await api(2, room)).role, "accepted");
  assert.equal((await api(3, room)).role, "accepted");
  await api(3, room + "/leave", {});
  assert.equal((await api(4, room)).role, "pending");
  await api(1, room + "/guests/4", { status: "accepted" });
  assert.equal((await api(4, room)).role, "accepted");
});

test("ZayDark mode requires consent and a room card. Host decisions and chat hide public IDs and names, even after leaving.", async t => {
  const { api, make, db } = await fixture(t);
  const room = "gatherings/" + (await make({ theme: "sex party", guestProfile: "zaydark" })).id;
  const card = { alias: "Midnight", interests: "Films", bio: "Saturday" };
  const confirm = { confirmed18: true, profileConsent: "zaydark", privateCard: card };
  const preview = await api(2, room);
  assert.equal(preview.guestProfile, "zaydark");
  assert.equal(preview.plan, undefined);
  await api(2, room + "/request", { confirmed18: true }, 400);
  await api(2, room + "/request", { ...confirm, profileConsent: "zaylist" }, 400);
  await api(2, room + "/request", { ...confirm, privateCard: {alias: ""} }, 400);
  await api(2, room + "/request", confirm);
  const host = await api(1, room);
  const entry = host.requests[0];
  assert.equal(entry.name, card.alias);
  assert.equal(entry.bio, card.bio);
  assert.match(entry.userId, /^[a-f0-9-]{36}$/);
  assert.doesNotMatch(JSON.stringify(host), /Public Guest|public_handle|"userId":2/);
  assert.doesNotMatch(JSON.stringify(await api(3, room)), /Midnight|Saturday/);
  await api(1, room + "/guests/2", { status: "accepted" }, 400);
  await api(1, room + "/guests/" + entry.userId, { status: "accepted" });
  await api(2, room + "/chat", { body: "Hi", requestId: randomUUID() });
  const messages = await api(1, room + "/chat");
  assert.equal(messages[0].name, card.alias);
  assert.doesNotMatch(JSON.stringify(messages), /Public Guest|public_handle|Saturday|Films/);
  await api(2, room + "/leave", {});
  assert.equal(db.prepare("SELECT * FROM afterz_guest_cards").get(), undefined);
  await api(2, room + "/request", { ...confirm, privateCard: { alias: "Moon" } });
  assert.equal((await api(1, room + "/chat"))[0].name, "Former guest");
  await api(1, room + "/guests/" + entry.userId, { status: "accepted" }, 400);
  await api(1, room + "/close", {});
  assert.equal(db.prepare("SELECT * FROM afterz_plans").get(), undefined);
  assert.equal(db.prepare("SELECT * FROM afterz_guest_cards").get(), undefined);
});

test("Event summaries carry the exact themes and chips. Malformed plans and mismatched profile consent fail.", async t => {
  const { api, make } = await fixture(t);
  for (const options of [
    { capacity: 0 }, { capacity: 501 }, { capacity: 1.5 }, { theme: "Made up" },
    { bring: ["ice", "Ice"] }, { bring: [""] }, { bring: ["t".repeat(41)] },
    { theme: "sex party" }, { guestProfile: "zaydark" }, { sexPositive: true, guestProfile: "other" },
  ]) await make(options, 400);
  const bring = ["ice", "snacks", "drinks", "towels", "Cards"];
  for (const theme of AFTERZ_THEMES) {
    const { id } = await make({
      eventId: 10, occurrence: "2026-11-20", vibe: "party", theme, bring,
      guestProfile: theme === "sex party" ? "zaylist" : undefined,
    });
    const summary = (await api(1, "nights")).find((row: { id: string }) => row.id === id);
    assert.equal(summary.plan.theme, theme);
    assert.deepEqual(summary.plan.bring, bring);
    if (theme === "sex party") {
      assert.equal(summary.glow, true);
      const room = "gatherings/" + id;
      await api(2, room + "/request", { confirmed18: true }, 400);
      await api(2, room + "/request", { confirmed18: true, profileConsent: "zaylist" });
      assert.equal((await api(1, room)).requests[0].name, "Public Guest");
    }
  }
});

test("Neither Afterz guest profile can be used in public Ridez matching", async t => {
  const { api, make, db } = await fixture(t);
  const storage = {
    getMemberBlockStatus: () => ({ interactionBlocked: false }),
    getUserById: () => ({ photoUrl: "photo.jpg" }),
    isFollowing: () => false, getFollowingList: () => [],
  } as unknown as IStorage;
  // Production initializes the planning tables before installing Night Ridez triggers.
  createPlanningStore(db);
  const needs = createRideNeeds(db, storage);
  const rides = registerNightRides(express(),db,storage,(_req,_res,next) => next(),(_req,_res,next) => next(),"/test");
  t.after(() => rides.dispose());
  const now = Date.now(), occurrence = "2026-11-20";
  const event = { id: 10, dateStart: new Date(now - 1800000).toISOString(), dateEnd: new Date(now + 3600000).toISOString() } as Event;
  db.prepare("INSERT INTO attendances VALUES(10,2,1,NULL)").run();
  db.prepare("INSERT INTO night_venue_presence VALUES(10,?,2,?,'Town')").run(occurrence,now);
  needs.post(2,{eventId:10,occurrence,area:"Town",direction:"departing",lat:null,lng:null,expiresAt:now+3600000});
  for (const guestProfile of ["zaydark","zaylist"]) {
    const { id } = await make({eventId:10,occurrence,vibe:"social",theme:"sex party",guestProfile});
    // The Afterz fixture uses a fixed November clock. Ridez uses system time.
    db.prepare("UPDATE afterz_gatherings SET closes_at=? WHERE id=?").run(Math.max(now+3600000, Date.parse("2026-11-22T00:00:00Z")),id);
    const room = "gatherings/" + id;
    await api(2,room + "/request",{confirmed18:true,profileConsent:guestProfile,privateCard:{alias:"Night"}});
    const guest = (await api(1,room)).requests[0];
    await api(1,room + "/guests/" + guest.userId,{status:"accepted"});
    const [card] = needs.list(1,{eventId:10,occurrence});
    assert.equal(card.sameEvent,true);
    assert.equal(card.sameAfterz,false);
    const base = {meeting:"Main door",seats:2,leaveBy:now+600000};
    const linked = rides.parse({...base,kind:"afterz",gathering:id},event,occurrence,2);
    assert.equal(linked,"Private gatherings are excluded from public ride matching.");
    assert.equal(typeof rides.parse({...base,kind:"home"},event,occurrence,2),"object");
  }
});
