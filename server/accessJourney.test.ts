import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import express from "express";
import { publicItemPath, rememberItem, safeMapReturnTo, takeItem } from "@shared/authReturn";
import { MIN_NEW_PASSWORD_LENGTH } from "@shared/passwordPolicy";

function tabStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } as Storage;
}

test("Access A02 restores public item and root drawer destinations only in the initiating tab", () => {
  for (const path of ["/?drawer=placez&type=cafe", "/?drawer=glitz&board=giftz", "/b?drawer=eventz&view=schedule",
    "/events/7/open-mic?date=2026-12-27", "/directory/13/gallery", "/?drawer=hub&builder=profile"]) {
    const storage = tabStorage();
    const callback = rememberItem(path + (path.includes("?") ? "&" : "?") + "invite=private&next=/admin#hidden", storage)!;
    assert.match(callback, /^\/\?authResume=[a-f0-9]{32}$/);
    assert.equal(safeMapReturnTo(callback), callback);
    assert.equal(takeItem(callback, tabStorage()), undefined);
    assert.equal(takeItem(callback, storage), path);
    assert.equal(takeItem(callback, storage), undefined);
  }
  for (const shell of ["/", "/b"]) {
    for (const tab of ["manage", "work", "admin"]) {
      assert.equal(publicItemPath(shell + "?drawer=hub&tab=" + tab + "&section=admin"), shell + "?drawer=hub");
    }
  }
  assert.equal(publicItemPath("/?drawer=afterz&invite=private&gathering=7"), "/?drawer=afterz");
  assert.equal(publicItemPath("/?drawer=not-a-world"), undefined);
  assert.equal(publicItemPath("/?authResume=private"), undefined);
});

test("Access A02–A06 uses real local sessions and an in-memory account store", async t => {
  process.env.DATABASE_PATH = ":memory:";
  process.env.NODE_ENV = "test";
  process.env.LOCAL_PREVIEW = "1";
  process.env.DISABLE_MAP_BACKFILL = "1";
  process.env.GOOGLE_CLIENT_ID = "local-fixture";
  process.env.GOOGLE_CLIENT_SECRET = "fixture-only";
  process.env.SESSION_SECRET = randomBytes(32).toString("hex");
  const { storage, sqlite } = await import("./storage");
  const { registerRoutes } = await import("./routes");
  const app = express();
  app.use(express.json());
  const server = createServer(app);
  t.after(async () => {
    if (server.listening) await new Promise<void>(resolve => server.close(() => resolve()));
    sqlite.close();
  });
  registerRoutes(server, app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const localFetch = globalThis.fetch;
  const send = (path: string, body?: object, cookie = "", method = body ? "POST" : "GET") =>
    localFetch(origin + path, {
      method, redirect: "manual", headers: { "Content-Type": "application/json", Cookie: cookie, Origin: origin },
      body: body && JSON.stringify(body),
    });
  const sid = (response: Response) => {
    const cookie = response.headers.getSetCookie().find(c => c.startsWith("connect.sid="));
    assert.ok(cookie);
    return cookie.split(";")[0];
  };

  await t.test("Registration and reset require eight characters, but existing six-character passwords still work", async () => {
    assert.equal(MIN_NEW_PASSWORD_LENGTH, 8);
    const account = { username: "accessguest", email: "new@fixture.invalid", agreedToCommunityStandards: true };
    for (const password of ["abcdefg", 12345678]) {
      const short = await send("/api/auth/register", { ...account, password });
      assert.equal(short.status, 400);
      assert.match((await short.json()).error, /at least 8/);
    }
    const joined = await send("/api/auth/register", { ...account, password: "12345678" });
    assert.equal(joined.status, 200);
    const member = await joined.json();
    assert.equal(member.profileSetupPending, undefined);
    assert.equal(member.displayName, null);
    const token = randomBytes(32).toString("hex");
    storage.createPasswordResetToken(member.id, createHash("sha256").update(token).digest("hex"),
      new Date(Date.now() + 60_000).toISOString());
    const reset = (password: string) => send("/api/auth/password/reset", { token, password });
    assert.equal((await reset("abcdefg")).status, 400);
    assert.equal((await reset("abcdefgh")).status, 200);
    assert.equal((await reset("abcdefgh")).status, 400);
    assert.equal((await send("/api/auth/login", { email: account.username, password: "abcdefgh" })).status, 200);
    const legacy = { username: "existing", email: "existing@fixture.invalid", passwordHash: "six123" };
    storage.createUser(legacy);
    const loggedIn = await send("/api/auth/login", { email: legacy.email, password: legacy.passwordHash });
    assert.equal(loggedIn.status, 200);
    assert.equal((await loggedIn.json()).profileSetupPending, undefined);
  });

  await t.test("Google first visit is limited to the new account session and ends after a successful profile save", async () => {
    // Exercise the application's complete redirect path without contacting Google.
    const profile = { sub: "first-visit", email: "google@fixture.invalid", email_verified: true, name: "Guest" };
    t.mock.method(globalThis, "fetch", async (url: string) => {
      if (url === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "local-fixture" });
      if (url === "https://www.googleapis.com/oauth2/v3/userinfo") return Response.json(profile);
      throw new Error("Unexpected external request");
    });
    const signIn = async (returnTo: string) => {
      const auth = await send("/api/auth/google?" + new URLSearchParams({ returnTo }));
      assert.equal(auth.status, 302);
      const state = new URL(auth.headers.get("location")!).searchParams.get("state");
      assert.ok(state);
      const callback = await send("/api/auth/google/callback?" + new URLSearchParams({ state, code: "fixture" }),
        undefined, sid(auth));
      assert.equal(callback.status, 302);
      return { cookie: sid(callback), redirect: callback.headers.get("location") };
    };
    const read = async (cookie: string) => (await send("/api/auth/session", undefined, cookie)).json();
    const tab = tabStorage();
    const item = "/?drawer=glitz&board=sellz";
    const marker = rememberItem(item, tab)!;
    const first = await signIn(marker);
    assert.equal(first.redirect, marker);
    assert.equal(takeItem(first.redirect!, tab), item);
    assert.equal((await read(first.cookie)).profileSetupPending, true);
    const returning = await signIn("/dashboard?section=settings");
    assert.equal(returning.redirect, "/dashboard");
    assert.equal((await read(returning.cookie)).profileSetupPending, undefined);
    assert.equal((await read(first.cookie)).profileSetupPending, true);
    const invalid = await send("/api/users/me", { displayName: "Jordan", accentColor: "invalid" }, first.cookie, "PUT");
    assert.equal(invalid.status, 400);
    assert.equal((await read(first.cookie)).profileSetupPending, true);
    const changes = { displayName: "Jordan", bio: "Live shows", pronouns: "they/them" };
    const saved = await send("/api/users/me", changes, first.cookie, "PUT");
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).profileSetupPending, undefined);
    const refreshed = await read(first.cookie);
    assert.equal(refreshed.profileSetupPending, undefined);
    for (const [key, value] of Object.entries(changes)) assert.equal(refreshed[key], value);
    profile.email = "existing@fixture.invalid";
    profile.sub = "existing-password-account";
    const linked = await signIn("/map?type=event");
    assert.equal(linked.redirect, "/map?type=event");
    assert.equal((await read(linked.cookie)).profileSetupPending, undefined);
  });
});
