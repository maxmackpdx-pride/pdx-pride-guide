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
    CREATE TABLE events(id INTEGER PRIMARY KEY,title TEXT,venue_name TEXT,address TEXT,lat REAL,lng REAL,date_start TEXT,date_end TEXT,status TEXT,is_public INTEGER DEFAULT 1,is_private INTEGER DEFAULT 0,claimed_by TEXT,submitted_by TEXT,source TEXT,is_claimable INTEGER DEFAULT 0,admission TEXT,ticket_url TEXT);
    CREATE TABLE event_hosts(id INTEGER PRIMARY KEY,event_id INTEGER,user_id INTEGER,role TEXT,added_by_user_id INTEGER,created_at TEXT,UNIQUE(event_id,user_id));
    CREATE TABLE event_talent(id INTEGER PRIMARY KEY,event_id INTEGER,user_id INTEGER,role TEXT,status TEXT);
    CREATE TABLE attendances(id INTEGER PRIMARY KEY,event_id INTEGER,user_id INTEGER,is_active INTEGER DEFAULT 1,expires_at TEXT,created_at TEXT);
    CREATE TABLE card_hearts(user_id INTEGER,kind TEXT,ref TEXT);
    CREATE TABLE missed_connections(id INTEGER PRIMARY KEY,user_id INTEGER,event_id INTEGER,place_id INTEGER,title TEXT,body TEXT,status TEXT,created_at TEXT);
    CREATE TABLE member_blocks(blocker_user_id INTEGER,blocked_user_id INTEGER);
    CREATE TABLE messages(id INTEGER PRIMARY KEY, to_user_id INTEGER, subject TEXT, thread_id TEXT);
    INSERT INTO users(id,username,display_name,status) VALUES
      (1,'primary','Primary','active'),(2,'cohost','Cohost','active'),(3,'invitee','Invitee','active'),
      (4,'second','Second','active'),(5,'blocked','Blocked','active'),(6,'outsider','Outsider','active');
    INSERT INTO events(id,title,venue_name,date_start,date_end,status) VALUES(10,'Paid Night','Eastbank Hall','2099-07-01T16:00:00','2099-07-02T02:00:00','LIVE');
    INSERT INTO event_hosts(event_id,user_id,role) VALUES(10,1,'PRIMARY');
    INSERT INTO member_blocks VALUES(5,1);`);
  const event = { id: 10, status: "LIVE", isPublic: true, isPrivate: false, title: "Paid Night", venueName: "Eastbank Hall",
    dateStart: "2099-07-01T16:00:00", dateEnd: "2099-07-02T02:00:00" };
  let deliveryAvailable = true;
  const sent = () => db.prepare("SELECT to_user_id AS 'to', subject, thread_id AS threadId FROM messages ORDER BY id")
    .all() as { to: number; subject: string; threadId: string }[];
  const storage = {
    getUserOwnedBusinesses: () => [],
    getEvent: (id: number) => id === 10 ? {
      ...event, claimedBy: db.prepare("SELECT claimed_by FROM events WHERE id=?").pluck().get(id),
    } : null,
    getUserById: (id: number) => db.prepare("SELECT * FROM users WHERE id=?").get(id),
    resolveUserByIdentifier: (name: string) => db.prepare("SELECT * FROM users WHERE lower(username)=lower(?)").get(name),
    isMemberInteractionBlocked: (a: number, b: number) => !!db.prepare("SELECT 1 FROM member_blocks WHERE (blocker_user_id=? AND blocked_user_id=?) OR (blocker_user_id=? AND blocked_user_id=?)").get(a, b, b, a),
    isUserEventHost: (eventId: number, userId: number) => !!db.prepare(`
      SELECT 1 FROM event_hosts WHERE event_id=? AND user_id=?
      UNION ALL SELECT 1 FROM events e JOIN users u ON lower(e.claimed_by)=lower(u.username) WHERE e.id=? AND u.id=?
    `).get(eventId, userId, eventId, userId),
    setPrimaryEventHost: (eventId: number, userId: number) => db.prepare(`
      INSERT INTO event_hosts(event_id,user_id,role) VALUES(?,?,'PRIMARY')
      ON CONFLICT(event_id,user_id) DO UPDATE SET role='PRIMARY'
    `).run(eventId, userId),
    sendAsGuideAdmin: (to: number, subject: string, _body: string, opts?: { threadId?: string }) => {
      const result = db.prepare("INSERT INTO messages(to_user_id, subject, thread_id) VALUES(?,?,?)")
        .run(to, subject, opts?.threadId ?? null);
      return deliveryAvailable ? { id: Number(result.lastInsertRowid) } : undefined;
    },
    scheduleMessagePush: () => assert.equal(db.inTransaction, false),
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
  return {
    db, sent, request,
    setDeliveryAvailable: (available: boolean) => { deliveryAvailable = available; },
  };
}

const invites = "/api/hub/workspace/events/10/cohost-invites";
const mine = "/api/hub/workspace/cohost-invites/10";

test("a host invites a cohost by @username; nothing is granted until they accept in the Inbox", async t => {
  const { db, sent, request } = await setup(t);
  assert.equal((await request("/api/events/10/organizer-plan", 1)).status, 200);
  assert.equal((await request("/api/hub/roster-chats/events/10", 1)).body.role, "owner");
  assert.equal((await request(invites, 6, "POST", { username: "invitee" })).status, 403, "only hosts invite");
  assert.equal((await request(invites, 1, "POST", { username: "@INVITEE" })).status, 201);
  assert.equal(sent().at(-1)?.to, 3);
  assert.equal(sent().at(-1)?.threadId, cohostInviteThreadId(10, 3));
  assert.deepEqual(parseCohostInviteThread(sent().at(-1)?.threadId), { eventId: 10, userId: 3 });
  assert.equal(db.prepare("SELECT 1 FROM event_hosts WHERE event_id=10 AND user_id=3").get(), undefined, "nothing granted on send");
  // Sending again while pending doesn't spam the invitee.
  assert.equal((await request(invites, 1, "POST", { username: "invitee" })).status, 200);
  assert.equal(sent().filter(m => m.to === 3).length, 1);
  assert.deepEqual((await request(invites, 1)).body.map((row: { username: string }) => row.username), ["invitee"]);
  // Only the invitee can read or answer the invite.
  assert.equal((await request(mine, 6)).status, 404);
  assert.equal((await request(mine + "/accept", 6, "POST")).status, 404);
  assert.equal((await request(mine, 3)).body.status, "pending");
  assert.equal((await request(mine + "/accept", 3, "POST")).body.status, "accepted");
  assert.ok(db.prepare("SELECT 1 FROM event_hosts WHERE event_id=10 AND user_id=3 AND role='COHOST'").get());
  assert.equal(sent().at(-1)?.to, 1, "the inviting host hears the answer");
  // A second tap or an old notification never repeats the decision.
  const before = sent().length;
  assert.equal((await request(mine + "/accept", 3, "POST")).body.status, "accepted");
  assert.equal((await request(mine + "/decline", 3, "POST")).body.status, "accepted");
  assert.equal(sent().length, before);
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
  assert.equal(sent().at(-1)?.to, 3, "the invitee is told it was withdrawn");
  assert.equal((await request(mine + "/accept", 3, "POST")).status, 409, "a withdrawn invite can't be accepted");
  assert.equal((await request(invites, 1, "POST", { username: "second" })).status, 201);
  assert.equal((await request(mine + "/decline", 4, "POST")).body.status, "declined");
  // After a decline the host can ask again.
  assert.equal((await request(invites, 1, "POST", { username: "second" })).status, 201);
});

for (const [host, revoke] of [
  ["a removed host", "DELETE FROM event_hosts WHERE event_id=10 AND user_id=2"],
  ["an inactive host", "UPDATE users SET status='suspended' WHERE id=2"],
]) {
  test(`an invite from ${host} cannot grant cohost access`, async t => {
    const { db, request } = await setup(t);
    db.prepare("INSERT INTO event_hosts(event_id,user_id,role) VALUES(10,2,'COHOST')").run();
    assert.equal((await request(invites, 2, "POST", { username: "invitee" })).status, 201);
    db.prepare(revoke).run();
    assert.ok((await request(mine + "/accept", 3, "POST")).status >= 400);
    assert.equal(db.prepare("SELECT 1 FROM event_hosts WHERE event_id=10 AND user_id=3").get(), undefined);
  });
}

test("failed Inbox delivery rolls back invitation and answer, and retries deliver once", async t => {
  const { db, request, sent, setDeliveryAvailable } = await setup(t);
  setDeliveryAvailable(false);
  assert.ok((await request(invites, 1, "POST", { username: "invitee" })).status >= 500);
  assert.deepEqual((await request(invites, 1)).body, []);
  assert.equal(sent().length, 0);
  setDeliveryAvailable(true);
  assert.equal((await request(invites, 1, "POST", { username: "invitee" })).status, 201);
  assert.equal(sent().length, 1);

  setDeliveryAvailable(false);
  assert.ok((await request(mine + "/accept", 3, "POST")).status >= 500);
  assert.equal(db.prepare("SELECT 1 FROM event_hosts WHERE event_id=10 AND user_id=3").get(), undefined);
  assert.equal((await request(mine, 3)).body.status, "pending");
  assert.equal(sent().length, 1);
  setDeliveryAvailable(true);
  assert.equal((await request(mine + "/accept", 3, "POST")).body.status, "accepted");
  assert.equal(sent().length, 2);
});

test("a newly delivered invite restores its archived thread without changing other archives", async t => {
  const { db, request, setDeliveryAvailable } = await setup(t);
  const thread = cohostInviteThreadId(10, 3);
  assert.equal((await request(invites, 1, "POST", { username: "invitee" })).status, 201);
  db.prepare("INSERT INTO member_thread_archives(user_id,mailbox,thread_id) VALUES(3,'personal',?),(3,'personal','other')").run(thread);
  const archived = () => db.prepare("SELECT thread_id FROM member_thread_archives WHERE user_id=3 ORDER BY thread_id").pluck().all();
  assert.equal((await request(invites, 1, "POST", { username: "invitee" })).status, 200);
  assert.deepEqual(archived(), [thread, "other"]);
  assert.equal((await request(mine + "/decline", 3, "POST")).body.status, "declined");
  setDeliveryAvailable(false);
  assert.equal((await request(invites, 1, "POST", { username: "invitee" })).status, 503);
  assert.deepEqual(archived(), [thread, "other"]);
  setDeliveryAvailable(true);
  assert.equal((await request(invites, 1, "POST", { username: "invitee" })).status, 201);
  assert.deepEqual(archived(), ["other"]);
});

test("DB assignment guards keep pending invitations reserved across host writes", async t => {
  const { db, request } = await setup(t);
  assert.equal((await request(invites, 1, "POST", { username: "cohost" })).status, 201);
  assert.equal((await request(invites, 1, "POST", { username: "invitee" })).status, 201);
  const addHost = db.prepare("INSERT INTO event_hosts(event_id,user_id,role) VALUES(10,?,'COHOST')");
  assert.throws(() => addHost.run(4), /SQLITE|host|capacity/i);
  assert.throws(() => addHost.run(2), /SQLITE|host|capacity|invite/i);
  assert.equal((await request(mine + "/accept", 2, "POST")).body.status, "accepted");
  assert.throws(() => addHost.run(4), /SQLITE|host|capacity/i);
  assert.equal((await request(mine + "/decline", 3, "POST")).body.status, "declined");
  assert.equal(addHost.run(4).changes, 1);
  assert.throws(() => addHost.run(5), /SQLITE|host|capacity/i);
});

test("a legacy claimant keeps a seat when an explicit cohost invites another member", async t => {
  const { db, request } = await setup(t);
  db.exec(`DELETE FROM event_hosts WHERE event_id=10;
    UPDATE events SET claimed_by='primary' WHERE id=10;
    INSERT INTO event_hosts(event_id,user_id,role) VALUES(10,2,'COHOST');`);
  assert.equal((await request(invites, 2, "POST", { username: "invitee" })).status, 201);
  assert.equal(db.prepare("SELECT role FROM event_hosts WHERE event_id=10 AND user_id=1").pluck().get(), "PRIMARY");
  assert.equal((await request(invites, 2, "POST", { username: "second" })).status, 409);
  assert.equal((await request(mine + "/accept", 3, "POST")).body.status, "accepted");
  assert.equal(db.prepare("SELECT COUNT(*) FROM event_hosts WHERE event_id=10").pluck().get(), 3);
});
