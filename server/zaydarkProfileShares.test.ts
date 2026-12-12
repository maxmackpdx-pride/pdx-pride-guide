import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import session from "express-session";
import Database from "better-sqlite3";
import { registerMapSocialRoutes } from "./mapSocialRoutes";

const card = {
  action: "share", recipientId: 2, username: "two", confirmed: true,
  alias: "Quiet river", interests: "Kayaking", bio: "On the water",
};

async function setup(t: TestContext) {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, display_name TEXT,
      status TEXT DEFAULT 'active', shadow_banned INTEGER DEFAULT 0);
    INSERT INTO users(id, username, display_name) VALUES
      (1,'one','One'),(2,'two','Two'),(3,'three','Three'),(4,'four',NULL);
    CREATE TABLE member_blocks(blocker_user_id INTEGER, blocked_user_id INTEGER);`);
  const app = express();
  app.use(express.json());
  app.use(session({ secret: "test-only-session", resave: false, saveUninitialized: false }));
  app.post("/login", (req, res) => { req.session.userId = req.body.id; res.sendStatus(204); });
  registerMapSocialRoutes(app, {
    db,
    getUserById: id => db.prepare("SELECT id,status,display_name AS displayName FROM users WHERE id=?")
      .get(id) as { id: number; status: string; displayName: string | null },
  });
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.close(); db.close(); });
  const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  async function member(id: number, optIn = true) {
    let cookie = "";
    const request = (path: string, body?: object, origin = base) => fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { Cookie: cookie, "Content-Type": "application/json", Origin: origin },
      body: body ? JSON.stringify({ viewerId: id, ...body }) : undefined,
    });
    const login = await request("/login", { id });
    cookie = login.headers.get("set-cookie")!.split(";")[0];
    if (optIn) assert.equal((await request("/api/maps/v1/zaydark/consent", { confirmed18: true })).status, 200);
    const call = (body?: object, origin?: string) => request("/api/maps/v1/zaydark/profile-shares", body, origin);
    const list = async () => {
      const response = await call();
      assert.equal(response.status, 200);
      assert.match(response.headers.get("cache-control")!, /no-store/);
      return (await response.json()).shares;
    };
    return { call, list };
  }
  return { member, db };
}

test("private invitations require adult consent, a complete profile and a confirmed recipient", async t => {
  const { member, db } = await setup(t);
  const owner = await member(1);
  assert.equal((await (await member(2, false)).call()).status, 403);
  assert.equal((await (await member(4)).call()).status, 403);
  assert.equal((await owner.call(card, "https://elsewhere.invalid")).status, 403);
  assert.equal((await owner.call({ ...card, viewerId: 2 })).status, 403);
  assert.equal((await owner.call({ ...card, confirmed: false })).status, 400);
  assert.equal((await owner.call({ ...card, recipientId: 1, username: "one" })).status, 400);
  assert.equal((await owner.call({ ...card, username: "wrong" })).status, 404);
  assert.equal((await owner.call({ ...card, recipientId: 4, username: "four" })).status, 404);
  db.exec("UPDATE users SET shadow_banned=1 WHERE id=2");
  assert.equal((await owner.call(card)).status, 404);
  assert.deepEqual(await owner.list(), []);
});

test("only one named recipient can accept, and revocation ends access to that snapshot", async t => {
  const { member } = await setup(t);
  const [owner, recipient, other] = await Promise.all([member(1), member(2), member(3)]);
  assert.equal((await owner.call(card)).status, 201);
  const [pending] = await recipient.list();
  assert.equal(pending.username, "one");
  assert.equal(pending.alias, null);
  assert.equal(pending.bio, null);
  assert.equal(pending.interests, null);
  assert.deepEqual(await other.list(), []);
  const accept = { action: "accept", id: pending.id };
  assert.equal((await other.call(accept)).status, 404);
  assert.equal((await owner.call(accept)).status, 404);
  assert.equal((await recipient.call(accept)).status, 204);
  assert.equal((await recipient.list())[0].bio, card.bio);
  assert.equal((await owner.call({ ...card, bio: "Changed" })).status, 404);
  assert.equal((await owner.call({ ...card, recipientId: 3, username: "three", bio: "Changed" })).status, 201);
  assert.equal((await recipient.list())[0].bio, card.bio);
  const revoke = { action: "revoke", id: pending.id };
  assert.equal((await other.call(revoke)).status, 404);
  assert.equal((await owner.call(revoke)).status, 204);
  assert.deepEqual(await recipient.list(), []);
  assert.equal((await owner.call(card)).status, 201);
  assert.equal((await recipient.call(accept)).status, 404);
  assert.equal((await recipient.call({ action: "decline", id: (await recipient.list())[0].id })).status, 204);
  assert.deepEqual(await recipient.list(), []);
});

test("blocking ends both directions and unblocking cannot restore access", async t => {
  const { member, db } = await setup(t);
  const [owner, recipient] = await Promise.all([member(1), member(2)]);
  const reverse = { ...card, recipientId: 1, username: "one" };
  assert.equal((await owner.call(card)).status, 201);
  assert.equal((await recipient.call({ action: "accept", id: (await recipient.list())[0].id })).status, 204);
  assert.equal((await recipient.call(reverse)).status, 201);
  db.exec("INSERT INTO member_blocks VALUES(2,1)");
  assert.equal((await owner.call(card)).status, 404);
  assert.equal((await recipient.call(reverse)).status, 404);
  db.exec("DELETE FROM member_blocks");
  assert.deepEqual(await owner.list(), []);
  assert.deepEqual(await recipient.list(), []);
});
