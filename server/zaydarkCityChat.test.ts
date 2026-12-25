import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import Database from "better-sqlite3";
import express from "express";
import { registerCityChat } from "./zaydarkCityChat";

const start = Date.parse("2026-12-24T16:00:00Z");
const birthDate = "2008-12-24";
const post = { body: "Portland weekend plans?", requestId: randomUUID() };
const board = "/city-chat";
const mod = board + "/moderation";

async function forum(t: TestContext) {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, display_name TEXT, status TEXT, shadow_banned INTEGER DEFAULT 0);
    CREATE TABLE member_blocks(blocker_user_id INTEGER, blocked_user_id INTEGER);
    INSERT INTO users VALUES(1,'public1','Jordan','active',0),(2,'public2','Lee','active',0),(3,'public3','Andy','active',0);
  `);
  let now = start;
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.session = { userId: Number(req.get("member")) } as typeof req.session;
    next();
  });
  registerCityChat(
    app,
    db,
    async (req) => !!req.session.userId && req.get("consent") === "yes",
    (req) => req.get("origin") === "http://local.test",
    () => now,
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/maps/v1/zaydark";
  t.after(() => {
    server.close();
    db.close();
  });
  const call = async (
    path: string,
    user: number,
    data?: object,
    method = data ? "POST" : "GET",
    consent = "yes",
    origin = "http://local.test",
  ) => {
    const response = await fetch(base + path, {
      method,
      headers: { member: String(user), consent, origin, "Content-Type": "application/json" },
      body: data ? JSON.stringify(data) : undefined,
    });
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const body = response.headers.get("content-type")?.includes("json") ? await response.json() : null;
    return { body, status: response.status };
  };
  const users = () => db.exec("INSERT INTO zaydark_aliases(user_id,alias) SELECT id,'@Fox'||id FROM users");
  return {
    db,
    call,
    users,
    time: (t: number) => {
      now = t;
    },
  };
}

test("A private alias requires adult consent, a real calendar birthday and an unused handle", async (t) => {
  const { call, db } = await forum(t);
  const card = { alias: "@Fox", birthDate, bio: "Late sets" };
  assert.equal((await call(board, 1)).status, 403);
  assert.equal((await call(board, 1, post)).status, 403);
  assert.equal((await call("/alias", 1, card, "POST", "no")).status, 403);
  assert.equal((await call("/alias", 1, card, "POST", "yes", "https://other.invalid")).status, 403);
  for (const input of [
    { alias: " " },
    { alias: "@" },
    { birthDate: "2008-12-25" },
    { birthDate: "2002-02-29" },
    { birthDate: "" },
  ])
    assert.equal((await call("/alias", 1, { ...card, ...input })).status, 400);
  assert.equal((await call("/alias", 1, card)).status, 201);
  assert.deepEqual((await call("/alias", 1)).body, { alias: "@Fox", bio: "Late sets" });
  assert.equal((await call("/alias", 2, { ...card, alias: "fox" })).status, 409);
  assert.equal((await call("/alias", 1, { ...card, alias: "new" })).status, 409);
  assert.equal((await call(board, 1, { ...post, displayName: "Jordan", alias: "@fake" })).status, 201);
  const feed = (await call(board, 1)).body;
  assert.equal(feed[0].name, "@Fox");
  assert.doesNotMatch(JSON.stringify(feed), /public1|Jordan|fake|Late sets|2008/);
  assert.deepEqual(db.prepare("SELECT * FROM zaydark_aliases").all(), [
    { user_id: 1, alias: "@Fox", bio: "Late sets" },
  ]);
});

test("Schedules stay private until publication, preserve expiry on edit and cannot be managed by other members", async (t) => {
  const { call, users, time } = await forum(t);
  users();
  const go = start + 60_000;
  const expires = go + 180_000;
  await call(mod, 2, { action: "claim" });
  assert.equal((await call(board, 1, { ...post, publishAt: start + 86_400_001 })).status, 400);
  assert.equal((await call(board, 1, { ...post, publishAt: go, expiresAt: go })).status, 400);
  const scheduled = await call(board, 1, { ...post, publishAt: go, expiresAt: expires });
  const id = scheduled.body.id;
  const path = board + "/" + id;
  const thread = board + "?thread=" + id;
  assert.equal(scheduled.status, 201);
  assert.deepEqual((await call(board + "?scheduledTimes=1", 1)).body, [{publishAt:go}]);
  assert.deepEqual((await call(board + "?scheduledTimes=1", 2)).body, []);
  assert.equal((await call(board, 1, post)).body.id, id);
  assert.equal((await call(board, 1)).body[0].state, "scheduled");
  assert.deepEqual((await call(board, 2)).body, []);
  assert.deepEqual((await call(thread, 2)).body, []);
  assert.equal((await call(mod, 2, { action: "pin", message: id })).status, 404);
  assert.equal((await call(board, 2, { ...post, parentId: id })).status, 404);
  assert.equal((await call(path, 2, { action: "cancel" }, "PATCH")).status, 404);
  assert.equal((await call(path, 1, { action: "cancel" }, "PATCH")).status, 204);
  assert.equal((await call(board, 1)).body[0].state, "cancelled");
  assert.equal((await call(path, 1, { action: "restore" }, "PATCH")).status, 204);
  assert.equal((await call(path, 1, { action: "edit", publishAt: expires }, "PATCH")).status, 400);
  assert.equal(
    (await call(path, 1, { action: "edit", body: "Late set?", publishAt: go + 1 }, "PATCH")).status,
    204,
  );
  time(go);
  assert.deepEqual((await call(board, 2)).body, []);
  time(go + 1);
  const row = (await call(board, 2)).body[0];
  assert.equal(row.body, "Late set?");
  assert.equal(row.expiresAt, expires);
  assert.equal(row.state, "live");
  assert.equal((await call(path, 1, { action: "cancel" }, "PATCH")).status, 404);
  const reply = (await call(board, 2, { ...post, parentId: id })).body.id;
  assert.equal((await call(board, 1)).body[0].replies, 1);
  assert.equal((await call(thread, 1)).body[1].name, "@Fox2");
  assert.equal((await call(mod, 2, { action: "pin", message: reply })).status, 200);
  time(expires);
  assert.deepEqual((await call(thread, 1)).body, []);
  assert.deepEqual((await call(board, 1)).body, []);
  assert.equal((await call(mod, 2)).body.pinned, null);
  assert.equal((await call(board, 3, { ...post, parentId: id })).status, 404);
});

test("Blocking, hiding or cancelling a parent also removes access to the thread and its pins", async (t) => {
  const { call, users, db, time } = await forum(t);
  users();
  const cancelled = (await call(board, 1, { ...post, publishAt: start + 100 })).body.id;
  await call(board + "/" + cancelled, 1, { action: "cancel" }, "PATCH");
  time(start + 100);
  assert.deepEqual((await call(board, 2)).body, []);
  assert.equal((await call(board + "/" + cancelled, 1, { action: "restore" }, "PATCH")).status, 404);
  await call(mod, 3, { action: "claim" });
  const id = (await call(board, 1, { ...post, requestId: randomUUID() })).body.id;
  const thread = board + "?thread=" + id;
  const reply = (await call(board, 2, { ...post, parentId: id })).body.id;
  await call(mod, 3, { action: "pin", message: reply });
  db.exec("INSERT INTO member_blocks VALUES(3,1)");
  assert.deepEqual((await call(thread, 3)).body, []);
  assert.equal((await call(mod, 3)).body.pinned, null);
  db.exec("DELETE FROM member_blocks");
  assert.equal((await call(mod, 3)).body.pinned.id, reply);
  await call(mod, 3, { action: "delete", message: id });
  assert.equal((await call(mod, 3)).body.pinned, null);
  assert.deepEqual((await call(thread, 2)).body, []);
});

test("Mute cancels queued posts and lifting the mute does not publish them", async (t) => {
  const { call, users, time } = await forum(t);
  users();
  const message = (await call(board, 1, post)).body.id;
  const queued = (
    await call(board, 1, { ...post, body: "Scheduled post", requestId: randomUUID(), publishAt: start + 100 })
  ).body.id;
  await call(mod, 2, { action: "claim" });
  const muted = await call(mod, 2, { action: "mute", message });
  assert.equal((await call(board, 1)).body[0].state, "cancelled");
  assert.equal((await call(board + "/" + queued, 1, { action: "restore" }, "PATCH")).status, 403);
  await call(mod, 2, { action: "restore", restriction: muted.body.restrictions[0].id });
  time(start + 100);
  assert.equal((await call(board, 2)).body.length, 1);
});
