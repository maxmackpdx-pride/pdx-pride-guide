import assert from "node:assert/strict";
import { test } from "node:test";
import Database from "better-sqlite3";
import express from "express";
import type { AddressInfo } from "node:net";
import { registerHostWorkspace } from "./hostWorkspace";
import type { IStorage } from "./storage";
import { registerZaylist } from "./zaylist";
import { cohostInviteThreadId, parseCohostInviteThread } from "@shared/cohostInvite";

// Users: 1 primary host · 2 cohost · 3 invitee · 4 second invitee · 5 blocked member · 6 outsider
async function setup(t: { after: (fn: () => unknown) => void }) {
  const db = new Database(":memory:");
  t.after(() => db.close());
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT,email TEXT,display_name TEXT,photo_url TEXT,status TEXT);
    CREATE TABLE events(id INTEGER PRIMARY KEY,title TEXT,venue_name TEXT,address TEXT,lat REAL,lng REAL,date_start TEXT,date_end TEXT,status TEXT,claimed_by TEXT,submitted_by TEXT,source TEXT,is_claimable INTEGER DEFAULT 0,admission TEXT,ticket_url TEXT);
    CREATE TABLE event_hosts(id INTEGER PRIMARY KEY,event_id INTEGER,user_id INTEGER,role TEXT,added_by_user_id INTEGER,created_at TEXT,UNIQUE(event_id,user_id));
    CREATE TABLE event_talent(id INTEGER PRIMARY KEY,event_id INTEGER,user_id INTEGER,role TEXT,status TEXT);
    CREATE TABLE attendances(id INTEGER PRIMARY KEY,event_id INTEGER,user_id INTEGER,is_active INTEGER DEFAULT 1,expires_at TEXT,created_at TEXT);
    CREATE TABLE card_hearts(user_id INTEGER,kind TEXT,ref TEXT);
    CREATE TABLE missed_connections(id INTEGER PRIMARY KEY,user_id INTEGER,event_id INTEGER,place_id INTEGER,title TEXT,body TEXT,status TEXT,created_at TEXT);
    CREATE TABLE member_blocks(blocker_user_id INTEGER,blocked_user_id INTEGER);
    INSERT INTO users(id,username,display_name,status) VALUES
      (1,'primary','Primary','active'),(2,'cohost','Cohost','active'),(3,'invitee','Invitee','active'),
      (4,'second','Second','active'),(5,'blocked','Blocked','active'),(6,'outsider','Outsider','active');
    INSERT INTO events(id,title,venue_name,date_start,date_end,status) VALUES(10,'Paid Night','Eastbank Hall','2099-07-01T16:00:00','2099-07-02T02:00:00','LIVE');
    INSERT INTO event_hosts(event_id,user_id,role) VALUES(10,1,'PRIMARY');
    INSERT INTO member_blocks VALUES(5,1);`);
  const event = { id: 10, status: "LIVE", isPublic: true, isPrivate: false, title: "Paid Night", venueName: "Eastbank Hall",
    dateStart: "2099-07-01T16:00:00", dateEnd: "2099-07-02T02:00:00" };
  const sent: Array<{ to: number; subject: string; threadId?: string }> = [];
  const storage = {
    getUserOwnedBusinesses: () => [],
    getEvent: (id: number) => (id === 10 ? event : null),
    getUserById: (id: number) => db.prepare("SELECT * FROM users WHERE id=?").get(id),
    getUserByUsername: (name: string) => db.prepare("SELECT * FROM users WHERE lower(username)=lower(?)").get(name),
    isMemberInteractionBlocked: (a: number, b: number) => !!db.prepare("SELECT 1 FROM member_blocks WHERE (blocker_user_id=? AND blocked_user_id=?) OR (blocker_user_id=? AND blocked_user_id=?)").get(a, b, b, a),
    isUserEventHost: (eventId: number, userId: number) => !!db.prepare("SELECT 1 FROM event_hosts WHERE event_id=? AND user_id=?").get(eventId, userId),
    sendAsGuideAdmin: (to: number, subject: string, _body: string, opts?: { threadId?: string }) => { sent.push({ to, subject, threadId: opts?.threadId }); },
  } as unknown as IStorage;
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.session = { userId: Number(req.headers["fixture-viewer"]) || undefined } as typeof req.session; next(); });
  const auth = (req: express.Request, res: express.Response, next: express.NextFunction) => req.session.userId ? next() : res.sendStatus(401);
  const { store, accessFor } = registerZaylist(app, db, storage, auth, () => true, () => false);
  registerHostWorkspace(app, db, storage, auth, store, accessFor, () => true);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(done => server.once("listening", done));
  t.after(() => new Promise<void>(done => server.close(() => done())));
  const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const request = async (path: string, user: number, method = "GET", body?: unknown) => {
    const res = await fetch(base + path, { method, headers: { "fixture-viewer": String(user), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    return { status: res.status, body: text && res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : {} };
  };
  return { db, sent, request };
}

const invites = "/api/hub/workspace/events/10/cohost-invites";
const mine = "/api/hub/workspace/cohost-invites/10";

test("a host invites a cohost by @username; nothing is granted until they accept in the Inbox", async t => {
  const { db, sent, request } = await setup(t);
  assert.equal((await request(invites, 6, "POST", { username: "invitee" })).status, 403, "only hosts invite");
  assert.equal((await request(invites, 1, "POST", { username: "@invitee" })).status, 201);
  assert.equal(sent.at(-1)?.to, 3);
  assert.equal(sent.at(-1)?.threadId, cohostInviteThreadId(10, 3));
  assert.deepEqual(parseCohostInviteThread(sent.at(-1)?.threadId), { eventId: 10, userId: 3 });
  assert.equal(db.prepare("SELECT 1 FROM event_hosts WHERE event_id=10 AND user_id=3").get(), undefined, "nothing granted on send");
  // Sending again while pending doesn't spam the invitee.
  assert.equal((await request(invites, 1, "POST", { username: "invitee" })).status, 200);
  assert.equal(sent.filter(m => m.to === 3).length, 1);
  assert.deepEqual((await request(invites, 1)).body.map((row: { username: string }) => row.username), ["invitee"]);
  // Only the invitee can read or answer the invite.
  assert.equal((await request(mine, 6)).status, 404);
  assert.equal((await request(mine + "/accept", 6, "POST")).status, 404);
  assert.equal((await request(mine, 3)).body.status, "pending");
  assert.equal((await request(mine + "/accept", 3, "POST")).body.status, "accepted");
  assert.ok(db.prepare("SELECT 1 FROM event_hosts WHERE event_id=10 AND user_id=3 AND role='COHOST'").get());
  assert.equal(sent.at(-1)?.to, 1, "the inviting host hears the answer");
  // A second tap or an old notification never repeats the decision.
  const before = sent.length;
  assert.equal((await request(mine + "/accept", 3, "POST")).body.status, "accepted");
  assert.equal((await request(mine + "/decline", 3, "POST")).body.status, "accepted");
  assert.equal(sent.length, before);
});

test("cohost invites respect blocks, the three-host cap, cancel and decline", async t => {
  const { sent, request } = await setup(t);
  assert.equal((await request(invites, 1, "POST", { username: "blocked" })).status, 404, "blocked members can't be invited");
  assert.equal((await request(invites, 1, "POST", { username: "primary" })).status, 409);
  assert.equal((await request(invites, 1, "POST", { username: "cohost" })).status, 201);
  assert.equal((await request(invites, 1, "POST", { username: "invitee" })).status, 201);
  // Two pending invites plus the primary host fill all three seats.
  assert.equal((await request(invites, 1, "POST", { username: "second" })).status, 409);
  assert.equal((await request(invites + "/3", 1, "DELETE")).status, 200);
  assert.equal(sent.at(-1)?.to, 3, "the invitee is told it was withdrawn");
  assert.equal((await request(mine + "/accept", 3, "POST")).status, 409, "a withdrawn invite can't be accepted");
  assert.equal((await request(invites, 1, "POST", { username: "second" })).status, 201);
  assert.equal((await request(mine + "/decline", 4, "POST")).body.status, "declined");
  // After a decline the host can ask again.
  assert.equal((await request(invites, 1, "POST", { username: "second" })).status, 201);
});
