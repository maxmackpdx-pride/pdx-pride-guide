import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import { pacificTodayDate, parsePacificDateTime } from "@shared/missedConnections";
import { friendPlansPath as plans } from "@shared/friendPlans";
import { pickupsPath as pickups } from "@shared/ridePickups";
import { getTuckerHostedArchiveRows, tuckerHostedArchiveAsEvent } from "@shared/tuckerHostedArchive";

test("Inbox confirmations and pending deliveries with actual authenticated sessions", async (t) => {
  const folder = mkdtempSync(path.join(tmpdir(), "inbox-delivery-"));
  process.env.DATABASE_PATH = path.join(folder, "data.db");
  process.env.LOCAL_PREVIEW = "1";
  process.env.DISABLE_MAP_BACKFILL = "1";
  process.env.NODE_ENV = "test";
  copyFileSync("data.db", process.env.DATABASE_PATH);
  const { storage, sqlite: db } = await import("./storage");
  const { registerRoutes } = await import("./routes");
  const app = express();
  app.use(express.json());
  const server = createServer(app);
  t.after(async () => {
    if (server.listening) await new Promise<void>((done) => server.close(() => done()));
    db.close();
    rmSync(folder, { recursive: true, force: true });
  });
  registerRoutes(server, app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing server address");
  const origin = "http://127.0.0.1:" + address.port;
  const delivery = "/api/inbox/delivery";
  const cookies = new Map<number, string>();
  const pushes: number[] = [];
  storage.scheduleMessagePush = (message) => {
    assert.equal(db.inTransaction, false);
    pushes.push(message.id);
  };
  async function request(user: number, url: string, data?: object, expected = 200, site = origin) {
    const r = await fetch(origin + url, {
      method: data ? "POST" : "GET",
      headers: { Origin: site, Cookie: cookies.get(user) ?? "", "Content-Type": "application/json" },
      body: data ? JSON.stringify(data) : undefined,
    });
    const cookie = r.headers.getSetCookie().find((c) => c.startsWith("connect.sid="));
    if (cookie) cookies.set(user, cookie.split(";")[0]);
    const body = await r.text();
    assert.equal(r.status, expected, url + " " + body.slice(0, 180));
    if (url.startsWith(delivery) && r.ok) assert.match(r.headers.get("cache-control") || "", /no-store/);
    return JSON.parse(body);
  }
  async function account() {
    const username = "msg" + randomUUID().slice(0, 8),
      password = randomUUID();
    const member = storage.createUser({
      username,
      email: username + "@example.invalid",
      passwordHash: password,
    });
    await request(member.id, "/api/auth/login", { email: username, password });
    return member;
  }
  const owner = await account(),
    guest = await account(),
    other = await account();
  const a = owner.id,
    b = guest.id,
    c = other.id;
  for (const friend of [b, c])
    db.prepare(
      `INSERT OR IGNORE INTO follows(follower_user_id,following_user_id,created_at)
    VALUES(?,?,CURRENT_TIMESTAMP),(?,?,CURRENT_TIMESTAMP)`,
    ).run(a, friend, friend, a);

  // Fail after the Inbox INSERT. Neither the row nor its device alert may survive a rollback.
  const fail = (to: number) =>
    db.exec(`CREATE TRIGGER fail_notice AFTER INSERT ON messages
    WHEN new.to_user_id=${to} BEGIN SELECT RAISE(ABORT,'fixture delivery unavailable'); END;`);
  const recover = () => db.exec("DROP TRIGGER fail_notice");
  const pending = async (user: number) => (await request(user, delivery)).items;
  const retry = (id: string) => delivery + "/" + id + "/retry";
  const count = (to: number, context: string) =>
    db
      .prepare("SELECT COUNT(*) FROM messages WHERE to_user_id=? AND context_type=?")
      .pluck()
      .get(to, context);
  const day = pacificTodayDate(Date.now() + 172_800_000);
  const at = (time: string) => parsePacificDateTime(day + "T" + time)!;
  const { id, createdAt, updatedAt, ...fixture } = tuckerHostedArchiveAsEvent(
    getTuckerHostedArchiveRows()[0],
  );
  const show = storage.createEvent({
    ...fixture,
    title: "Evening",
    venueName: "Alder Hall",
    address: "100 Test Street",
    status: "LIVE",
    isHouseParty: false,
    isPublic: true,
    isPrivate: false,
    dateStart: day + "T21:00",
    dateEnd: day + "T23:00",
  });

  await t.test(
    "U81 direct and thread retries preserve the committed message, target, and private context",
    async () => {
      const direct = "/api/users/" + guest.username + "/message";
      const post = { body: "See you there", requestId: randomUUID() };
      const before = pushes.length;
      await request(a, direct, post);
      await request(a, direct, post);
      assert.equal(pushes.length, before + 1);
      await request(a, direct, { ...post, body: "Different" }, 409);
      await request(a, "/api/users/" + other.username + "/message", post, 409);
      await request(a, direct, { ...post, requestId: "bad" }, 400);
      const first = storage.getInbox(b).filter((m) => m.body === post.body);
      assert.equal(first.length, 1);
      const reply = "/api/messages/thread/" + first[0].threadId + "/reply";
      const answer = { body: "On my way", requestId: randomUUID() };
      const sent = await request(b, reply, answer);
      const replay = await request(b, reply, answer);
      assert.equal(sent.id, replay.id);
      assert.equal(sent.threadId, first[0].threadId);
      assert.equal(pushes.length, before + 2);
      assert.equal(storage.getThread(sent.threadId).length, 2);
      await request(c, reply, answer, 404);
      await request(b, reply, { ...answer, body: "Changed" }, 409);
    },
  );

  await t.test(
    "IN1 one failed plan recipient can be retried without changing the saved decision",
    async () => {
      const invite = {
        name: "Saturday night",
        startsAt: day + "T18:30",
        city: "Portland",
        invitees: [b, c],
        requestId: randomUUID(),
      };
      const before = pushes.length;
      fail(b);
      const saved = await request(a, plans, invite);
      assert.equal(saved.deliveryPending, true);
      assert.equal((await request(a, plans, invite)).id, saved.id);
      assert.equal(count(b, "GROUP_PLAN"), 0);
      assert.equal(count(c, "GROUP_PLAN"), 1);
      assert.equal(pushes.length, before + 1);
      const [waiting] = await pending(a);
      assert.deepEqual(Object.keys(waiting).sort(), ["id", "title"]);
      assert.equal(waiting.title, invite.name);
      await request(0, delivery, undefined, 401);
      assert.deepEqual(await pending(b), []);
      await request(b, retry(waiting.id), {}, 404);
      await request(a, retry(waiting.id), { to: c }, 400);
      await request(a, retry(waiting.id), {}, 403, "https://elsewhere.test");
      await request(a, retry(waiting.id), {}, 503);
      assert.equal(count(b, "GROUP_PLAN"), 0);
      recover();
      await request(a, retry(waiting.id), {});
      await request(a, retry(waiting.id), {}, 404);
      assert.deepEqual(await pending(a), []);
      assert.equal(count(b, "GROUP_PLAN"), 1);
      assert.equal(count(c, "GROUP_PLAN"), 1);
      assert.equal(pushes.length, before + 2);

      // A real confirmation, with a ballot whose deadline already passed.
      await request(b, plans + "/" + saved.id, { action: "join" });
      db.prepare("UPDATE friend_plans SET closes_at=? WHERE id=?").run(Date.now() - 500, saved.id);
      db.prepare("INSERT INTO friend_plan_options(plan,event_id) VALUES(?,?)").run(saved.id, show.id);
      fail(a);
      const confirm = { action: "confirm", eventId: show.id, revision: 0 };
      const result = await request(b, plans + "/" + saved.id, confirm);
      assert.equal(result.deliveryPending, true);
      const [item] = await pending(b);
      const state = () =>
        db.prepare("SELECT choice,revision,confirmed_by FROM friend_plans WHERE id=?").get(saved.id);
      assert.deepEqual(state(), { choice: show.id, revision: 1, confirmed_by: b });
      await request(b, plans + "/" + saved.id, confirm, 409);
      recover();
      await request(b, retry(item.id), {});
      assert.deepEqual(state(), { choice: show.id, revision: 1, confirmed_by: b });
      assert.equal(count(a, "GROUP_PLAN"), 1);
      assert.equal((await request(a, plans))[0].poll.needsAnswer, true);
    },
  );

  await t.test("IN1 stale or blocked plan invitations disappear from delivery", async () => {
    fail(c);
    const saved = await request(a, plans, {
      name: "Walk",
      city: "Portland",
      startsAt: day + "T10:00",
      invitees: [c],
      requestId: randomUUID(),
    });
    recover();
    const [waiting] = await pending(a);
    storage.blockMember(c, a);
    assert.deepEqual(await pending(a), []);
    await request(a, retry(waiting.id), {}, 404);
    storage.unblockMember(c, a);
    assert.deepEqual(await pending(a), []);
    assert.equal(count(c, "GROUP_PLAN"), 1);
    assert.ok(saved.id);
  });

  await t.test("U19 pickup and reminder remain committed, obsolete notices cannot be delivered", async () => {
    const offer = db
      .prepare("INSERT INTO event_ride_offers(event_id,occurrence,driver_id,area,seats) VALUES(?,?,?,?,1)")
      .run(show.id, day, a, "Test area").lastInsertRowid;
    db.prepare(
      "INSERT INTO night_ride_plans(offer_id,kind,meeting,leave_by,one_way) VALUES(?,'carpool','Bay B',?,1)",
    ).run(offer, at("20:20"));
    db.prepare("INSERT INTO event_ride_requests(offer_id,rider_id,accepted) VALUES(?,?,1)").run(offer, b);
    const seat = async () => (await request(b, pickups))[0];
    const original = await seat();
    assert.equal(original.eventStartsAt, at("21:00"));
    const url = pickups + "/" + original.id;
    fail(b);
    const proposed = await request(a, url, { action: "propose", proposedAt: at("20:25"), version: 0 });
    assert.equal(proposed.deliveryPending, true);
    const [notice] = await pending(a);
    recover();
    assert.equal((await seat()).pickupAt, at("20:20"));
    assert.equal((await seat()).reminderAt, at("20:10"));
    fail(a);
    const saved = await request(b, url, { action: "accept", version: 1 });
    assert.equal(saved.deliveryPending, true);
    recover();
    assert.equal((await seat()).pickupAt, at("20:25"));
    assert.equal((await seat()).reminderAt, at("20:15"));
    assert.deepEqual(await pending(a), []);
    await request(a, retry(notice.id), {}, 404);
    const [answer] = await pending(b);
    await request(b, retry(answer.id), {});
    assert.equal((await seat()).version, 2);
    assert.equal(count(a, "RIDE_SEAT_STATUS"), 1);
    assert.equal(count(b, "RIDE_SEAT_STATUS"), 0);
  });
});
