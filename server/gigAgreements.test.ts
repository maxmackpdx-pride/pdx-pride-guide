import test from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express from "express";
import Database from "better-sqlite3";
import { gigWorkItems, registerGigAgreements } from "./gigAgreements";
import { gigDeskPath } from "../shared/gigAgreements";

test("Gigz keeps negotiations private and changes confirmed terms only after both sides agree", async (t) => {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT);
    CREATE TABLE gig_posts(id INTEGER PRIMARY KEY,user_id INTEGER,title TEXT,post_type TEXT,status TEXT,name TEXT);
    CREATE TABLE member_blocks(blocker_user_id INTEGER, blocked_user_id INTEGER);
    INSERT INTO users VALUES(1,'hiring'),(2,'talent'),(3,'crew'),(4,'venue'),(5,'other');
    INSERT INTO gig_posts VALUES(21,1,'Opening DJ','POSTING_GIG','LIVE','Venue'),
      (22,2,'Saturday nights','LOOKING_FOR_WORK','LIVE','Talent'),
      (23,1,'Other event','POSTING_GIG','CLOSED','Venue'),
      (24,1,'Bar back','POSTING_GIG','LIVE','Venue');
  `);
  let listed = true;
  const event = {id: 13, title: "PHASE", dayOfWeek: "SATURDAY", occurrenceDate: "2027-01-02"};
  const app = express();
  app.use(express.json());
  const messages: { threadId: string }[] = [];
  registerGigAgreements(
    app,
    db,
    (req, res, next) => {
      req.session = { userId: Number(req.get("viewer")) } as typeof req.session;
      if (!req.session.userId) return void res.sendStatus(401);
      next();
    },
    (from, to, _, body, opts) => {
      assert.equal(opts.deferPush, true);
      assert.ok(from !== to && body.length > 0);
      messages.push(opts);
    },
    (gigId, owner) => listed && gigId === 21 && owner === 1 ? event : undefined,
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  });
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  async function call(user: number, path: string, body?: object, expected = 200) {
    const res = await fetch(origin + path, {
      method: body ? "POST" : "GET",
      headers: { viewer: String(user), "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const raw = await res.text();
    assert.equal(res.status, expected, path + " " + raw);
    if (expected === 401) return;
    assert.match(res.headers.get("Cache-Control") ?? "", /private, no-store/);
    return JSON.parse(raw);
  }
  const apply = { action: "apply", message: "Available both evenings", availability: "Nights" };
  const quote = { action: "quote", message: "I can play", fee: "$350 flat" };
  const path = "/api/gigs/21/applications";
  await call(0, gigDeskPath, undefined, 401);
  await call(1, path, quote, 404);
  await call(2, "/api/gigs/23/applications", quote, 404);
  const first = await call(2, path, quote);
  const deal = gigDeskPath + "/" + first.id;
  assert.equal(first.status, "QUOTED");
  assert.equal(first.active, null);
  assert.equal(first.turn, "hiring");
  assert.equal((await call(2, path, quote)).id, first.id);
  await call(2, path, { ...quote, fee: "$425 flat" }, 409);
  assert.equal(messages.length, 1);
  assert.equal(gigWorkItems(db, 1)[0].lane, "answer");
  assert.equal(gigWorkItems(db, 2)[0].lane, "asked");
  for (const user of [3, 4, 5]) {
    assert.equal((await call(user, gigDeskPath)).items.length, 0);
    assert.deepEqual(gigWorkItems(db, user), []);
    await call(user, deal, { action: "accept", version: 1 }, 404);
  }
  assert.doesNotMatch(JSON.stringify(gigWorkItems(db, 1)), /350|I can play|talent/);
  const terms = { fee: "$350 flat", callTime: "17:30", details: "Saturday at the east entrance" };
  await call(1, deal, { action: "accept", version: 1 }, 409);
  await call(2, deal, { action: "offer", version: 1, ...terms }, 409);
  const offer = await call(1, deal, { action: "offer", version: 1, ...terms });
  assert.deepEqual(offer.pending, terms);
  await call(1, deal, { action: "accept", version: 2 }, 409);
  const original = await call(2, deal, { action: "accept", version: 2 });
  assert.equal(original.status, "BOOKED");
  for (const user of [1,2]) assert.deepEqual((await call(user,gigDeskPath)).items[0].event,event);
  assert.deepEqual((await call(4,gigDeskPath)).items,[]);
  listed = false;
  assert.equal((await call(2,gigDeskPath)).items[0].event,undefined);
  assert.deepEqual(original.active, terms);
  assert.equal(gigWorkItems(db, 1)[0].urgency, "approval");
  assert.equal(gigWorkItems(db, 2)[0].urgency, undefined);
  await call(2, deal, { action: "accept", version: 2 }, 409);
  const updated = { ...terms, callTime: "18:00" };
  const proposal = await call(1, deal, { action: "revise", version: 3, ...updated });
  assert.deepEqual(proposal.active, terms);
  assert.deepEqual(proposal.pending, updated);
  assert.equal(gigWorkItems(db, 2)[0].urgency, "urgent-change");
  assert.equal(gigWorkItems(db, 1)[0].urgency, undefined);
  const refused = await call(2, deal, { action: "decline", version: 4 });
  assert.deepEqual(refused.active, terms);
  assert.equal(refused.pending, null);
  await call(1, deal, { action: "revise", version: 5, ...updated });
  const counter = await call(2, deal, { action: "counter", version: 6, ...updated, fee: "$400 flat" });
  assert.deepEqual(counter.active, terms);
  await call(2, deal, { action: "accept", version: 7 }, 409);
  const revised = await call(1, deal, { action: "accept", version: 7 });
  assert.deepEqual(revised.active, { ...updated, fee: "$400 flat" });
  assert.equal(revised.pending, null);
  assert.equal(new Set(messages.map((m) => m.threadId)).size, 1);
  assert.equal(messages.length, 8);
  db.prepare("INSERT INTO member_blocks VALUES(1,2)").run();
  assert.deepEqual(gigWorkItems(db, 2), []);
  await call(2, deal, { action: "invoice", version: 8 }, 404);
  db.exec("DELETE FROM member_blocks; UPDATE gig_posts SET status='CLOSED' WHERE id=21");
  await call(2, deal, { action: "invoice", version: 8 });
  await call(2, deal, { action: "sent", version: 9 }, 409);
  await call(1, deal, { action: "sent", version: 9 });
  const close = await call(2, deal, { action: "received", version: 10 });
  assert.equal(close.status, "COMPLETED");
  assert.equal(close.billing, "RECEIVED");
  db.exec("UPDATE gig_posts SET user_id=3 WHERE id=21");
  assert.deepEqual((await call(3, gigDeskPath)).items, []);
  await call(2, deal, { action: "revise", version: 11, ...updated }, 404);
  const applied = await call(2, "/api/gigs/24/applications", apply);
  assert.equal(applied.status, "APPLIED");
  assert.equal(applied.active, null);
  const direct = await call(1, "/api/gigs/22/applications", { action: "offer", ...terms });
  assert.equal(direct.role, "hiring");
  assert.equal(direct.turn, "talent");
  assert.equal(direct.status, "OFFERED");
});
