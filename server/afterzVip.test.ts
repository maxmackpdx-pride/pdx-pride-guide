import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import Database from "better-sqlite3";
import express from "express";
import { registerAfterzInvites } from "./afterzInvites";

test("Afterz VIP is private, idempotent and independent of invites", async t => {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,status TEXT,username TEXT,display_name TEXT,
      shadow_banned INTEGER NOT NULL DEFAULT 0,shadow_ban_until TEXT);
    CREATE TABLE member_blocks(blocker_user_id INTEGER,blocked_user_id INTEGER);
    INSERT INTO users(id,status,username,display_name) VALUES
      (1,'active','one','Host'),(2,'active','two',''),(3,'active','three','Third'),
      (4,'suspended','four','Suspended'),(5,'active','five','Hidden');
    UPDATE users SET shadow_banned=1 WHERE id=5;
  `);
  const app = express();
  app.use(express.json(), (req, _res, next) => {
    req.session = { userId: Number(req.get("account")) || undefined } as typeof req.session;
    next();
  });
  const service = registerAfterzInvites(app, db, (req, res, next) =>
    req.session.userId ? next() : void res.sendStatus(401),
    Date.now, { events: () => [], event: () => undefined, notify: () => assert.fail("Unexpected notification") }
  );
  const srv = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => srv.once("listening", resolve));
  t.after(async () => {
    service.dispose();
    await new Promise<void>(resolve => srv.close(() => resolve()));
    db.close();
  });
  const url = "http://127.0.0.1:" + (srv.address() as AddressInfo).port + "/api/afterz/vip";
  const call = (account: number, suffix = "", method = "GET", site = "same-origin") =>
    fetch(url + suffix, {
      method,
      headers: { account: String(account), "content-type": "application/json", "sec-fetch-site": site },
      body: method === "GET" ? undefined : JSON.stringify({ owner: 3 }),
    });
  assert.equal((await call(0)).status, 401);
  assert.equal((await call(0, "/2", "PUT")).status, 401);
  assert.equal((await call(4)).status, 403);
  assert.equal((await call(1, "/2", "PUT", "cross-site")).status, 403);
  for (const id of ["1", "0", "2e0", "1.5", "abc"]) {
    assert.equal((await call(1, "/" + id, "PUT")).status, 400);
  }
  for (const id of [4, 5, 99]) {
    assert.equal((await call(1, "/" + id, "PUT")).status, 404);
  }
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await (await call(1, "/2", "PUT")).json(), { vip: true });
  }
  assert.deepEqual(await (await call(2)).json(), { members: [] });
  assert.deepEqual(await (await call(3, "?owner=1")).json(), { members: [] });
  await call(3, "/2", "DELETE");
  const list = await call(1);
  assert.equal(list.headers.get("cache-control"), "private, no-store");
  assert.match(list.headers.get("vary") || "", /Cookie/);
  assert.deepEqual(await list.json(), { members: [{ id: 2, username: "two", displayName: "two" }] });
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await (await call(1, "/2", "DELETE")).json(), { vip: false });
  }
  assert.deepEqual(await (await call(1)).json(), { members: [] });
  await call(1, "/2", "PUT");
  await call(2, "/1", "PUT");
  await call(3, "/2", "PUT");
  db.exec("INSERT INTO member_blocks VALUES(2,1)");
  for (const [actor, target] of [[1, 2], [2, 1]]) {
    assert.deepEqual(await (await call(actor)).json(), { members: [] });
    assert.equal((await call(actor, "/" + target, "PUT")).status, 404);
  }
  db.exec("DELETE FROM member_blocks");
  assert.deepEqual(await (await call(1)).json(), { members: [] });
  assert.equal((await (await call(3)).json()).members.length, 1);
  db.exec("UPDATE users SET status='suspended' WHERE id=2");
  assert.deepEqual(await (await call(3)).json(), { members: [] });
  assert.equal(db.prepare("SELECT 1 FROM afterz_guests").get(), undefined);
  assert.equal(db.prepare("SELECT 1 FROM afterz_adult_members").get(), undefined);
});
