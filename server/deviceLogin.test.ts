import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import express from "express";
import session from "express-session";
import Database from "better-sqlite3";
import { registerDeviceLogin } from "./deviceLogin";
import { BetterSqliteSessionStore } from "./sessionStore";

async function fixture(t: TestContext) {
  const db = new Database(":memory:");
  const store = new BetterSqliteSessionStore(db);
  const app = express();
  let now = Date.now();
  let active = true;
  app.use(express.json());
  app.use(
    session({
      store,
      secret: randomBytes(32).toString("hex"),
      saveUninitialized: false,
      resave: false,
    }),
  );
  app.post("/member", (req, res) => {
    req.session.userId = 37;
    req.session.isAdmin = true;
    res.json({});
  });
  app.post("/logout", (req, res) => req.session.destroy(() => res.json({})));
  app.post("/session", (req, res) =>
    res.json({ user: req.session.userId, admin: req.session.isAdmin }),
  );
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
    store.close();
    db.close();
  });
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("No test port");
  const origin = "http://127.0.0.1:" + addr.port;
  registerDeviceLogin(app, {
    sameOrigin: (req) => req.get("origin") === origin,
    eligibleUsername: (id) => (active && id === 37 ? "sample" : null),
    now: () => now,
  });
  function device() {
    let cookie = "";
    const send = async (
      action: string,
      data: Record<string, unknown> = {},
      status = 200,
      from = origin,
    ) => {
      const path = action.startsWith("/")
        ? action
        : "/api/auth/device/" + action;
      const response = await fetch(origin + path, {
        method: "POST",
        body: JSON.stringify(data),
        headers: { Origin: from, "content-type": "application/json", cookie },
      });
      assert.equal(response.status, status, action);
      if (!action.startsWith("/"))
        assert.equal(response.headers.get("cache-control"), "no-store");
      cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
      return (await response.json()) as Record<string, string>;
    };
    return { send, current: () => cookie };
  }
  const desktop = device(),
    phone = device(),
    other = device();
  await phone.send("/member");
  return {
    desktop,
    phone,
    other,
    expire: () => {
      now += 120_000;
    },
    disable: () => {
      active = false;
    },
  };
}

test("desktop login requires both signed-in phone approval and an explicit finish, then rotates session", async (t) => {
  const { desktop, phone, other } = await fixture(t);
  const { id, code } = await desktop.send("start");
  const before = desktop.current();
  assert.match(id, /^[0-9a-f]{64}$/);
  assert.match(code, /^\d{6}$/);
  await other.send("approve", { id, code }, 403);
  await other.send("status", { id }, 403);
  assert.deepEqual(await desktop.send("status", { id }), { state: "pending" });
  await desktop.send("finish", { id }, 409);
  await phone.send("approve", { id, code });
  assert.deepEqual(await desktop.send("status", { id }), {
    state: "approved",
    username: "sample",
  });
  assert.deepEqual(await desktop.send("/session"), {});
  await desktop.send("finish", { id });
  assert.notEqual(before, desktop.current());
  assert.deepEqual(await desktop.send("/session"), { user: 37 });
  await desktop.send("finish", { id }, 410);
  await desktop.send("start", {}, 409);
});

test("declining, cancelling, replacing, expiry and incorrect digits close the pairing", async (t) => {
  const { desktop, phone, expire } = await fixture(t);
  await desktop.send("start", {}, 403, "https://elsewhere.invalid");
  const first = await desktop.send("start");
  const second = await desktop.send("start");
  await phone.send("approve", first, 410);
  await phone.send("decline", second);
  await desktop.send("status", second, 410);
  const third = await desktop.send("start");
  await desktop.send("cancel", third);
  await phone.send("approve", third, 410);
  const fourth = await desktop.send("start");
  for (const status of [400, 400, 410])
    await phone.send("approve", { id: fourth.id, code: "000000" }, status);
  await phone.send("approve", fourth, 410);
  const last = await desktop.send("start");
  await phone.send("approve", last);
  expire();
  await desktop.send("finish", last, 410);
  assert.deepEqual(await desktop.send("/session"), {});
});

test("a signed-out phone or an inactive member cannot complete the login", async (t) => {
  const { desktop, phone, disable } = await fixture(t);
  const first = await desktop.send("start");
  await phone.send("approve", first);
  await phone.send("/logout");
  await desktop.send("finish", first, 410);
  await phone.send("/member");
  const next = await desktop.send("start");
  await phone.send("approve", next);
  disable();
  await desktop.send("finish", next, 410);
  assert.deepEqual(await desktop.send("/session"), {});
});
