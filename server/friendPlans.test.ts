import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import Database from "better-sqlite3";
import { decisionHref, isDecisionContext } from "@shared/decisionInbox";
import { pushCategoryForContext } from "@shared/pushCategories";
import { parsePacificDateTime } from "@shared/missedConnections";
import { friendPlansPath, type FriendPlan } from "@shared/friendPlans";
import { registerFriendPlans } from "./friendPlans";
import type { DecisionNotice } from "./decisionInbox";

const at = (time: string) => parsePacificDateTime("2027-02-13T" + time)!;
async function fixture(t: TestContext) {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT,display_name TEXT,status TEXT,shadow_banned INTEGER);
    CREATE TABLE member_blocks(blocker_user_id INTEGER,blocked_user_id INTEGER);
    CREATE TABLE follow_blocks(blocker_user_id INTEGER,blocked_user_id INTEGER);
    CREATE TABLE follows(follower_user_id INTEGER,following_user_id INTEGER);
    INSERT INTO follows VALUES(1,2),(2,1),(1,3),(3,1),(1,4);
    INSERT INTO users VALUES(1,'jordan','Jordan','active',0),(2,'lee','Lee','active',0),
      (3,'sam','Sam','active',0),(4,'pat','Pat','active',0),(5,'suspended','Sam 2','suspended',0);
    CREATE TABLE attendances(user_id INTEGER,event_id INTEGER);
    INSERT INTO attendances VALUES(1,22);
  `);
  let clock = at("15:00");
  let roomAccess = true;
  const app = express();
  app.use(express.json());
  const notices: Parameters<DecisionNotice>[0][] = [];
  const shows = [
    { id: 21, title: "Phase", startsAt: at("21:00"), venue: "Alder Hall", day: "SAT", poster: null },
    { id: 22, title: "Echo", startsAt: at("22:00"), venue: "Alder Hall", day: "SAT", poster: null },
  ];
  registerFriendPlans(
    app,
    db,
    (req, res, next) => {
      const userId = Number(req.get("test-user"));
      if (!userId) return res.sendStatus(401);
      Object.assign(req, { session: { userId } });
      next();
    },
    {
      now: () => clock,
      inbox: (n) => {
        notices.push(n);
      },
      catalogue: () => shows,
      show: (id, day) => (day === "2027-02-13" ? (shows.find((e) => e.id === id) ?? null) : null),
      stopTime: (_db, user, room) => (roomAccess && user === 2 && room === "secret" ? at("23:45") : null),
      sameOrigin: (req) => req.get("origin") === "https://zaylist.test",
      moderate: () => false,
    },
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("Missing test server");
  const url = "http://127.0.0.1:" + addr.port + friendPlansPath;
  async function request(
    user: number,
    path = "",
    body?: unknown,
    expected = 200,
    origin = "https://zaylist.test",
  ) {
    const response = await fetch(url + path, {
      method: body ? "POST" : "GET",
      headers: { "test-user": String(user), origin, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const content = await response.text();
    assert.equal(response.status, expected, path + " " + response.status + " " + content);
    if (expected !== 200) return;
    assert.match(response.headers.get("cache-control") || "", /no-store/);
    return JSON.parse(content);
  }
  const invite = {
    requestId: randomUUID(),
    startsAt: "2027-02-13T18:30",
    city: "Portland",
    name: "Saturday night",
    invitees: [2, 3],
  };
  const create = async () => "/" + (await request(1, "", invite)).id;
  const get = async (u: number): Promise<FriendPlan> => (await request(u))[0];
  const send = { action: "send", events: [21, 22], closesAt: "2027-02-13T17:00" };
  return {
    db,
    request,
    get,
    create,
    invite,
    send,
    notices,
    shows,
    advance: (s: string) => {
      clock = at(s);
    },
    revoke: () => {
      roomAccess = false;
    },
  };
}

test("invites are private, restricted to eligible friends, and retry-safe", async (t) => {
  const { db, request, create, invite, notices, get } = await fixture(t);
  await request(0, "", undefined, 401);
  await request(5, "", undefined, 403);
  await request(1, "", invite, 403, "https://elsewhere.test");
  await request(1, "", { ...invite, invitees: [2, 4] }, 400);
  assert.equal(notices.length, 0);
  assert.deepEqual(await request(1), []);
  assert.deepEqual(await request(1, "/friends?q=ee"), [{ id: 2, name: "Lee" }]);
  const path = await create();
  assert.equal(await create(), path);
  assert.equal(notices.length, 2);
  assert.equal(decisionHref(notices[0].thread), "/b?drawer=hub&plan=" + path.slice(1));
  assert.ok(isDecisionContext(notices[0].context));
  assert.equal(pushCategoryForContext(notices[0].context), "my_events");
  assert.equal(JSON.stringify(notices).includes("Saturday"), false);
  assert.deepEqual(await request(4), []);
  await request(4, path, { action: "join" }, 404);
  await request(2, path, { action: "vote", eventId: 21 }, 404);
  await request(2, path + "/shows", undefined, 404);
  assert.deepEqual((await get(2)).members, []);
  await request(3, path, { action: "decline" });
  assert.deepEqual(await request(3), []);
  await request(3, path, { action: "join" }, 404);
  db.exec("INSERT INTO member_blocks VALUES(2,1)");
  assert.deepEqual(await request(2), []);
  await request(2, path, { action: "join" }, 404);
});

test("one ballot per member, server deadline, one group pick, personal answers, creator undo and re-confirm", async (t) => {
  const { db, request, get, create, send, advance, notices } = await fixture(t);
  const path = await create();
  for (const u of [2, 3]) await request(u, path, { action: "join" });
  await request(2, path, send, 404);
  await request(1, path, { ...send, events: [21, 21] }, 400);
  await request(1, path, { ...send, events: [21, 999] }, 400);
  await request(1, path, send);
  await request(1, path, send, 409);
  for (const u of [1, 2, 3]) await request(u, path, { action: "vote", eventId: u === 3 ? 22 : 21 });
  const before = (await get(1)).poll!;
  assert.equal(before.myVote, 21);
  assert.deepEqual(
    before.choices.map((c) => c.votes),
    [null, null],
  );
  await request(1, path, { action: "vote", eventId: 22 }, 409);
  const confirm = { action: "confirm", eventId: 21, revision: 0 };
  await request(2, path, confirm, 409);
  advance("17:00");
  assert.deepEqual(
    (await get(1)).poll!.choices.map((c) => c.votes),
    [2, 1],
  );
  await request(2, path, confirm);
  await request(3, path, { ...confirm, eventId: 22 }, 409);
  assert.deepEqual(
    notices.filter((n) => n.subject === "Confirm your attendance").map((n) => n.to),
    [1, 3],
  );
  assert.deepEqual(
    (await get(1)).members.map((p) => p.attendance),
    ["maybe", "confirmed", "maybe"],
  );
  assert.equal((await get(2)).poll!.needsAnswer, false);
  assert.deepEqual(await request(2, "/prompts"), []);
  assert.deepEqual(await request(1, "/prompts"), [{ id: path.slice(1), revision: 1 }]);
  const answer = { action: "answer", going: true, revision: 1 };
  await request(1, path, { ...answer, member: 3 }, 400);
  await request(1, path, answer);
  assert.equal((await get(3)).poll!.needsAnswer, true);
  assert.deepEqual(await request(1, "/prompts"), []);
  await request(3, path, { ...answer, going: false });
  assert.equal((await get(3)).poll!.needsAnswer, false);
  assert.deepEqual(
    (await get(3)).members.map((p) => p.attendance),
    ["confirmed", "confirmed", "maybe"],
  );
  const undo = { action: "undo", revision: 1 };
  await request(2, path, undo, 403);
  await request(1, path, undo);
  const reset = await get(3);
  assert.equal(reset.poll!.pick, null);
  assert.deepEqual(
    reset.poll!.choices.map((c) => c.votes),
    [2, 1],
  );
  assert.deepEqual(
    reset.members.map((p) => p.attendance),
    ["confirmed", "confirmed", "maybe"],
  );
  assert.equal(reset.poll!.previousPick,21);
  for (const user of [1,2,3]) assert.deepEqual(await request(user,"/prompts"), [{ id:path.slice(1), revision:2 }]);
  await request(1,path,answer,409);
  await request(2,path,{...answer,going:false,revision:2});
  assert.deepEqual(await request(2,"/prompts"),[]);
  assert.deepEqual((await get(1)).members.map(m=>m.attendance),["confirmed","maybe","maybe"]);
  await request(3, path, { ...confirm, revision: 2 });
  assert.equal((await get(3)).poll!.previousPick,null);
  await request(3,path,{...answer,revision:2},409);
  await request(1, path, answer, 409);
  await request(1, path, undo, 409);
  assert.equal((await get(1)).poll!.needsAnswer, true);
  assert.deepEqual(db.prepare("SELECT * FROM attendances").all(), [{ user_id: 1, event_id: 22 }]);
});

test("a shared private stop contains only its time and label and is checked on every read", async (t) => {
  const { request, create, revoke, get } = await fixture(t);
  const path = await create();
  await request(2, path, { action: "join" });
  const stop = { action: "share", gatheringId: "secret" };
  await request(1, path, stop, 403);
  await request(2, path, { ...stop, address: "somewhere" }, 400);
  await request(2, path, stop);
  await request(2, path, stop);
  const plan = await get(1);
  assert.deepEqual(plan.privateStops, [{ at: at("23:45"), label: "Private stop" }]);
  assert.equal(JSON.stringify(plan).includes("secret"), false);
  assert.deepEqual((await get(3)).privateStops, []);
  revoke();
  assert.deepEqual((await get(1)).privateStops, []);
});

test("removed shows cannot be disclosed or chosen and the deadline closes voting", async (t) => {
  const { request, get, create, send, advance, shows } = await fixture(t);
  const path = await create();
  await request(1, path, send);
  await request(2, path, { action: "join" });
  shows.shift();
  assert.equal((await get(2)).poll!.choices[0].show, null);
  await request(2, path, { action: "vote", eventId: 21 }, 409);
  advance("17:00");
  await request(2, path, { action: "vote", eventId: 22 }, 409);
  await request(2, path, { action: "confirm", eventId: 21, revision: 0 }, 409);
});

test("expired invitations and pick reminders stop without changing attendance", async (t) => {
  const { request, get, create, send, advance } = await fixture(t);
  const path = await create();
  await request(1, path, send);
  await request(2, path, { action: "join" });
  advance("17:00");
  await request(1, path, { action: "confirm", eventId: 21, revision: 0 });
  advance("21:00");
  assert.deepEqual(await request(3), []);
  assert.deepEqual(await request(2, "/prompts"), []);
  assert.equal((await get(2)).poll!.needsAnswer, false);
  await request(2, path, { action: "answer", going: true, revision: 1 }, 409);
  assert.equal((await get(2)).members[1].attendance, "maybe");
});
