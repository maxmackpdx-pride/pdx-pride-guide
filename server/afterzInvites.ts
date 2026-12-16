import { projectLocation } from "./locationProjection";
import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { Express, RequestHandler } from "express";
import { moderateFields, moderationMessage } from "@shared/contentModeration";

import { defaultCapacity } from "@shared/afterzPlans";
import { placeMax } from "@shared/partyDoor";
import { agreed, doorFor, parseDoor, prepareDoors } from "./afterzDoors";
import { prepareAfterzPlans, readGuestCard, readPlan } from "./afterzPlans";
import { afterzNights, type NightCatalog } from "./afterzNights";
import { decisionThreadId } from "@shared/decisionInbox";

type State = "passed" | "waitlisted" | "pending" | "accepted" | "declined" | "revoked";
type Gathering = {
  id: string;
  hostId: number;
  hostName: string;
  title: string;
  closesAt: number;
};
const requestKey = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9-]{16,80}$/.test(value);

export { afterzClosesAt } from "@shared/afterzWindow";

export function registerAfterzInvites(
  app: Express,
  db: Database.Database,
  auth: RequestHandler,
  now = Date.now,
  catalog?: NightCatalog,
) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS afterz_vips (
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      member_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY(owner_id, member_id), CHECK(owner_id <> member_id)
    );
    CREATE TRIGGER IF NOT EXISTS afterz_vips_on_block AFTER INSERT ON member_blocks
    BEGIN
      DELETE FROM afterz_vips
        WHERE (owner_id=NEW.blocker_user_id AND member_id=NEW.blocked_user_id)
           OR (owner_id=NEW.blocked_user_id AND member_id=NEW.blocker_user_id);
    END;
    CREATE TABLE IF NOT EXISTS afterz_gatherings (
      id TEXT PRIMARY KEY, host_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL, closes_at INTEGER NOT NULL, request_key TEXT NOT NULL, UNIQUE(host_id, request_key)
    );
    CREATE INDEX IF NOT EXISTS idx_afterz_closes ON afterz_gatherings(closes_at);
    CREATE TABLE IF NOT EXISTS afterz_guests (
      gathering_id TEXT NOT NULL REFERENCES afterz_gatherings(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, status TEXT NOT NULL,
      PRIMARY KEY(gathering_id,user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_afterz_guest_user ON afterz_guests(user_id,gathering_id);
    CREATE TABLE IF NOT EXISTS afterz_chat (
      id INTEGER PRIMARY KEY, gathering_id TEXT NOT NULL REFERENCES afterz_gatherings(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL, created_at INTEGER NOT NULL,
      request_key TEXT NOT NULL, UNIQUE(gathering_id,sender_id,request_key)
    );
    CREATE TABLE IF NOT EXISTS afterz_private_locations (
      gathering_id TEXT PRIMARY KEY REFERENCES afterz_gatherings(id) ON DELETE CASCADE,
      address TEXT NOT NULL, lat REAL, lng REAL
    );
    CREATE INDEX IF NOT EXISTS idx_afterz_chat_history ON afterz_chat(gathering_id,id);
  `);
  const nights = afterzNights(app, db, auth, now, catalog);
  const preferences = prepareAfterzPlans(db);
  prepareDoors(db);
  // Opening a spot puts requests back in the host's queue. A renewed
  // request keeps its flag. Admission is always an explicit host action.
  function syncWaitlist(id: string) {
    const full = nights.full(id);
    db.prepare("UPDATE afterz_guests SET status=? WHERE gathering_id=? AND status=?")
      .run(full ? "waitlisted" : "pending", id, full ? "pending" : "waitlisted");
  }
  // No dependency on the connection's foreign_keys setting for room erasure.
  const erase = db.transaction((id: string) => {
    nights.erase(id);
    db.prepare("DELETE FROM afterz_private_locations WHERE gathering_id=?").run(
      id,
    );
    db.prepare("DELETE FROM afterz_chat WHERE gathering_id=?").run(id);
    db.prepare("DELETE FROM afterz_guests WHERE gathering_id=?").run(id);
    db.prepare("DELETE FROM afterz_gatherings WHERE id=?").run(id);
  });
  const expire = () => {
    for (const { id } of db
      .prepare("SELECT id FROM afterz_gatherings WHERE closes_at<=?")
      .all(now()) as { id: string }[])
      erase(id);
  };
  expire();
  const expiry = setInterval(() => {
    expire();
    nights.remind();
  }, 60_000);
  expiry.unref();
  const route = "/api/afterz/gatherings";
  const projection = `SELECT g.id,g.host_id AS hostId,g.title,g.closes_at AS closesAt,
    COALESCE(NULLIF(u.display_name,''),u.username) AS hostName FROM afterz_gatherings g JOIN users u ON u.id=g.host_id`;
  const room = (id: string) =>
    db
      .prepare(
        projection + " WHERE g.id=? AND g.closes_at>? AND u.status='active'",
      )
      .get(id, now()) as Gathering | undefined;
  const blocked = (first: number, second: number) =>
    Boolean(
      db
        .prepare(
          "SELECT 1 FROM member_blocks WHERE (blocker_user_id=? AND blocked_user_id=?) OR (blocker_user_id=? AND blocked_user_id=?) LIMIT 1",
        )
        .get(first, second, second, first),
    );
  const status = (id: string, userId: number) =>
    (
      db
        .prepare(
          "SELECT status FROM afterz_guests WHERE gathering_id=? AND user_id=?",
        )
        .get(id, userId) as { status: State } | undefined
    )?.status;
  const liveUser = (id?: number) =>
    id &&
    db.prepare("SELECT 1 FROM users WHERE id=? AND status='active'").get(id)
      ? id
      : 0;
  const vip = "/api/afterz/vip";
  app.use([route, vip], (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    res.vary("Cookie");
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      (!req.is("application/json") ||
        req.get("Sec-Fetch-Site") === "cross-site")
    )
      return res.status(403).json({ error: "Open this gathering in Zaylist." });
    next();
  });
  // A private shortlist only. Saving someone never creates a guest entry,
  // grants gathering access, or sends a message.
  app.use(vip, auth, (req, res, next) => {
    const owner = liveUser(req.session.userId);
    if (!owner)
      return res.status(403).json({ error: "An active account is required." });
    res.locals.vipOwner = owner;
    next();
  });
  const availableMember = `u.status='active'
    AND (u.shadow_banned=0 OR julianday(u.shadow_ban_until)<=julianday('now'))
    AND NOT EXISTS (SELECT 1 FROM member_blocks b
      WHERE (b.blocker_user_id=@owner AND b.blocked_user_id=u.id)
         OR (b.blocked_user_id=@owner AND b.blocker_user_id=u.id))`;
  app.get(vip, (_req, res) => {
    const members = db.prepare(`SELECT u.id,u.username,
      COALESCE(NULLIF(u.display_name,''),u.username) AS displayName
      FROM afterz_vips v JOIN users u ON u.id=v.member_id
      WHERE v.owner_id=@owner AND ${availableMember}
      ORDER BY displayName COLLATE NOCASE,u.id`).all({ owner: res.locals.vipOwner });
    res.json({ members });
  });
  const changeVip: RequestHandler = (req, res) => {
    const owner = res.locals.vipOwner;
    const member = Number(req.params.userId);
    if (!/^[1-9]\d*$/.test(String(req.params.userId)) ||
        !Number.isSafeInteger(member) || member === owner)
      return res.status(400).json({ error: "Choose another member." });
    if (req.method === "DELETE") {
      db.prepare("DELETE FROM afterz_vips WHERE owner_id=? AND member_id=?").run(owner, member);
      return res.json({ vip: false });
    }
    const added = db.transaction(() => {
      if (!db.prepare(`SELECT 1 FROM users u WHERE u.id=@member AND ${availableMember}`)
          .get({ owner, member })) return false;
      db.prepare("INSERT OR IGNORE INTO afterz_vips(owner_id,member_id) VALUES(?,?)").run(owner, member);
      return true;
    }).immediate();
    if (!added) return res.status(404).json({ error: "Member unavailable." });
    res.json({ vip: true });
  };
  app.put(vip + "/:userId", changeVip);
  app.delete(vip + "/:userId", changeVip);

  app.get(route, auth, (req, res) => {
    const userId = liveUser(req.session.userId);
    if (!userId)
      return res.status(403).json({ error: "An active account is required." });
    const rows = db
      .prepare(
        projection +
          ` LEFT JOIN afterz_guests a ON a.gathering_id=g.id AND a.user_id=?
      WHERE (g.host_id=? OR a.user_id IS NOT NULL OR EXISTS(SELECT 1 FROM afterz_reminder_choices c WHERE c.gathering_id=g.id AND c.user_id=?)) AND g.closes_at>? AND u.status='active' ORDER BY g.closes_at,g.title`,
      )
      .all(userId, userId, userId, now()) as Gathering[];
    res.json(
      rows
        .filter((g) => {
          const night = nights.get(g.id);
          return !blocked(g.hostId, userId) && (!night || nights.live(night));
        })
        .map((g) => ({
          id: g.id,
          title: g.title,
          hostName: g.hostName,
          closesAt: g.closesAt,
          role: g.hostId === userId ? "host" : status(g.id, userId) ?? "guest",
          reminded: nights.reminded(g.id,userId),
          plan: nights.adult(userId) ? preferences(g.id).plan : undefined,
        })),
    );
  });
  app.post(route, auth, (req, res) => {
    const userId = req.session.userId!,
      title = String(req.body?.title ?? "").trim(),
      key = req.body?.requestId;
    if (
      req.body?.confirmed18 !== true ||
      !title ||
      title.length > 80 ||
      !requestKey(key)
    )
      return res.status(400).json({
        error:
          "Confirm you are 18 or older and enter a gathering title of up to 80 characters.",
      });
    const decision = moderateFields({ title });
    if (decision.verdict === "BLOCK")
      return res.status(400).json({
        error: moderationMessage(decision.reasons[0]?.category || "ABUSE"),
      });
    const existing = db
      .prepare(
        "SELECT id FROM afterz_gatherings WHERE host_id=? AND request_key=?",
      )
      .get(userId, key) as { id: string } | undefined;
    if (existing) return res.json(existing);
    const eventId = req.body?.eventId;
    const date = req.body?.occurrence;
    const plan = readPlan(req.body);
    const capacity = eventId == null && req.body.capacity === undefined ? defaultCapacity : req.body.capacity;
    if (!plan) return res.status(400).json({ error: "Check your theme, Please Bring items and guest profiles." });
    let linked: { start: number; end: number } | undefined;
    if (eventId != null) {
      const event = Number.isSafeInteger(eventId) && catalog?.event(eventId);
      const times = event && nights.timing(event, date);
      const { poster, vibe } = req.body;
      if (
        !times ||
        !["chill", "party", "social"].includes(vibe) ||
        (poster != null &&
          !/^\/uploads\/[\w.-]+\.(png|jpe?g|gif|webp)$/i.test(poster))
      ) {
        return res.status(400).json({
          error:
            "Choose an event within three days and a vibe.",
        });
      }
      linked = times;
    }
    const result = parseDoor(req.body, now(), linked);
    if (!result.door) return res.status(400).json({ error: result.error });
    const {door, rules, instructions} = result;
    const closesAt = door.endsAt;
    const max = placeMax(door.placeType);
    if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > max)
      return res.status(400).json({ error: `Choose 1 to ${max} guest spots.` });
    plan.door = door;
    const id = randomUUID();
    db.transaction(() => {
      db.prepare(
        "INSERT INTO afterz_gatherings(id,host_id,title,closes_at,request_key) VALUES(?,?,?,?,?)",
      ).run(id, userId, title, closesAt, key);
      db.prepare("INSERT INTO afterz_plans(gathering_id,private_capacity,plan) VALUES(?,?,?)")
        .run(id, eventId == null ? capacity : null, JSON.stringify(plan));
      db.prepare(`INSERT INTO afterz_doors(gathering_id, starts_at, event_starts_at, cutoff_at, rules, instructions)
        VALUES(?,?,?,?,?,?)`).run(id, door.startsAt, linked?.start ?? null, door.entryCutoff, rules, instructions);
      if (eventId != null) nights.save(id, eventId, date, { ...req.body, sexPositive: plan.sexPositive });
      nights.confirm(userId);
    })();
    res.status(201).json({ id });
  });
  const find: RequestHandler = (req, res, next) => {
    const g = room(String(req.params.id));
    const actor = liveUser(req.session?.userId);
    const night = g && nights.get(g.id);
    if (
      !g ||
      (night && !nights.live(night)) ||
      (actor && blocked(g.hostId, actor))
    )
      return res
        .status(404)
        .json({ error: "This gathering is closed or unavailable." });
    const { plan, privateCapacity } = preferences(g.id);
    res.locals.plan = plan;
    res.locals.privateCapacity = privateCapacity;
    res.locals.dark = plan?.guestProfile === "zaydark";
    const door = doorFor(db, g.id);
    res.locals.door = door;
    res.locals.entryClosed = door?.cutoff_at != null && now() >= door.cutoff_at;
    res.locals.greeter = !!actor && door?.cohost_id === actor && status(g.id,actor) === "accepted";
    res.locals.room = g;
    res.locals.actor = actor;
    next();
  };
  const host: RequestHandler = (_req, res, next) =>
    res.locals.actor === res.locals.room.hostId
      ? next()
      : void res
          .status(403)
          .json({ error: "Only the host can manage this gathering." });
  const participant: RequestHandler = (_req, res, next) => {
    const { actor, room: g } = res.locals;
    if (!actor || (g.hostId !== actor && (status(g.id, actor) !== "accepted"
      || (res.locals.door?.rules && !agreed(db,g.id,actor)))))
      return res.status(403).json({
        error: "Accepted guests and the host can enter this conversation.",
      });
    next();
  };
  app.get(route + "/:id", find, (_req, res) => {
    const g = res.locals.room as Gathering,
      who = Number(res.locals.actor);
    const role =
      who === g.hostId
        ? "host"
        : who
          ? (status(g.id, who) ?? "guest")
          : "guest";
    const { door, greeter, entryClosed } = res.locals;
    const inside = role === "host" || (role === "accepted" && (!door?.rules || agreed(db,g.id,who)));
    const roster = inside && (role === "host" || greeter) ? (db.prepare(`
      SELECT a.user_id AS userId,COALESCE(NULLIF(u.display_name,''),u.username) AS name,a.status,
        c.guest_key AS guestKey,c.alias,c.bio,c.interests,
        f.confirmed_at AS confirmedAt, i.admitted_at AS admittedAt,
        EXISTS(SELECT 1 FROM afterz_seconds s WHERE s.gathering_id=a.gathering_id AND s.user_id=a.user_id) AS renewed
      FROM afterz_guests a JOIN users u ON u.id=a.user_id
      LEFT JOIN afterz_guest_cards c ON c.user_id=a.user_id AND c.gathering_id=a.gathering_id
      LEFT JOIN afterz_confirmations f ON f.user_id=a.user_id AND f.gathering_id=a.gathering_id
      LEFT JOIN afterz_admitted i ON i.user_id=a.user_id AND i.gathering_id=a.gathering_id
      WHERE a.gathering_id=? AND a.status IN ('waitlisted','pending','accepted') AND u.status='active'
      ORDER BY a.rowid`).all(g.id) as {
        userId: number; name: string; status: State; guestKey: string | null;
        alias: string | null; bio: string | null; interests: string | null; renewed: number;
        confirmedAt: number|null; admittedAt: number|null;
      }[]).filter(row => !blocked(g.hostId,row.userId) && (!res.locals.dark || row.guestKey)
        && (!greeter || (row.status==="accepted" && !blocked(who,row.userId))))
        .map(({ userId,name,status,guestKey,alias,bio,interests,renewed,confirmedAt,admittedAt }) => ({
          userId: res.locals.dark ? guestKey : userId,
          name: res.locals.dark ? alias : name,
          ...(res.locals.dark && !greeter ? {bio,interests} : {}),
          status, renewed, confirmedAt, admittedAt,
          cohost: door?.cohost_id===userId, nominated: door?.invited_id===userId,
        })) : undefined;
    const admitted = role === "accepted" && !!db.prepare(
      "SELECT 1 FROM afterz_admitted WHERE gathering_id=? AND user_id=?").get(g.id,who);
    const canConfirm = role === "accepted" && door && !entryClosed && !admitted && now()>=door.starts_at-1_800_000;
    // The second prompt asks for a fresh response after the party has begun.
    const confirmationSince = door && now()>=door.starts_at+1_800_000 ? door.starts_at+1_800_000 : 0;
    const isAdult = who && nights.adult(who);
    const identity = res.locals.plan?.guestProfile;
    const night = isAdult ? nights.get(g.id) : undefined;
    // Do not put consented private card fields into the development JSON logger.
    res.type("json").send(JSON.stringify({
      id: g.id,
      title: g.title,
      hostName: g.hostName,
      closesAt: g.closesAt,
      role,
      requests: role === "host" ? roster : undefined,
      doorList: greeter ? roster : undefined,
      greeter, nominated: role==="accepted" && door?.invited_id===who,
      neighborhood: res.locals.plan?.door?.neighborhood,
      houseRules: who && !["declined","revoked"].includes(role) ? door?.rules : undefined,
      instructions: inside && (!entryClosed || role==="host" || greeter) ? door?.instructions : undefined,
      entryClosed, admitted, canConfirm: !!canConfirm,
      stillComing: role==="accepted" && !!db.prepare(
        "SELECT 1 FROM afterz_confirmations WHERE gathering_id=? AND user_id=? AND confirmed_at>=?"
      ).get(g.id,who,confirmationSince),
      capacity: role === "host" ? night?.capacity ?? res.locals.privateCapacity : undefined,
      // The guest must know the identity requested before consenting.
      // Do not show adult content or private fields in an unsigned preview.
      plan: isAdult ? res.locals.plan : undefined,
      guestProfile: who ? identity : undefined,
      reminded: who ? nights.reminded(g.id, who) : undefined,
      night,
      renewed: role === "waitlisted" ? !!db.prepare(
        "SELECT 1 FROM afterz_seconds WHERE gathering_id=? AND user_id=?",
      ).get(g.id, who) : undefined,
    }));
  });
  app.put(route + "/:id/reminder", auth, find, (req,res) => {
    const {actor, room:g} = res.locals;
    if (!actor || actor===g.hostId || ["declined","revoked"].includes(status(g.id,actor) ?? ""))
      return res.status(403).json({error:"This invitation is unavailable."});
    if (typeof req.body.enabled !== "boolean") return res.status(400).json({error:"Choose a reminder setting."});
    if (req.body.enabled) db.prepare("INSERT OR IGNORE INTO afterz_reminder_choices VALUES(?,?)").run(g.id,actor);
    else db.prepare("DELETE FROM afterz_reminder_choices WHERE gathering_id=? AND user_id=?").run(g.id,actor);
    res.json({reminded:nights.reminded(g.id,actor)});
  });
  app.post(route + "/:id/request", auth, find, (req, res) => {
    const g = res.locals.room as Gathering,
      who = Number(res.locals.actor);
    if (req.body?.confirmed18 !== true)
      return res
        .status(400)
        .json({ error: "Confirm you are 18 or older to request an invite." });
    if (!who) return res.status(403).json({ error: "An active account is required." });
    if (g.hostId === who)
      return res.status(409).json({ error: "You host this gathering." });
    if (res.locals.entryClosed) return res.status(409).json({error:"Entry is closed for this gathering."});
    const previous = status(g.id, who);
    if (previous === "declined" || previous === "revoked")
      return res
        .status(403)
        .json({ error: "The host has closed this request." });
    if (previous && previous !== "passed") return res.json({ status: previous });
    if (res.locals.door?.rules && req.body.agreeRules !== true)
      return res.status(400).json({error:"Agree to the house rules before requesting a spot."});
    const identity = res.locals.plan?.guestProfile;
    if (identity && req.body.profileConsent !== identity)
      return res.status(400).json({ error: "Check the guest profile for this gathering and confirm sharing." });
    const card = res.locals.dark ? readGuestCard(req.body.privateCard) : null;
    if (res.locals.dark && !card)
      return res.status(400).json({ error: "Check your ZayDark name and private card." });
    let requestStored = false;
    const state = db.transaction(() => {
      nights.confirm(who);
      const next = nights.full(g.id) ? "waitlisted" : "pending";
      requestStored = db.prepare(
        `INSERT INTO afterz_guests(gathering_id,user_id,status) VALUES(?,?,?)
         ON CONFLICT(gathering_id,user_id) DO UPDATE SET status=excluded.status WHERE afterz_guests.status='passed'`,
      ).run(g.id, who, next).changes > 0;
      if (res.locals.door?.rules) db.prepare("INSERT OR REPLACE INTO afterz_rules_agreed VALUES(?,?,?)").run(g.id,who,now());
      // Never copy a private invitation issued to a different recipient.
      // Rejoining with another alias must not relabel earlier messages.
      if (card) db.prepare(`INSERT INTO afterz_guest_cards
        (gathering_id,user_id,guest_key,alias,interests,bio,after_message)
        VALUES(?,?,?,?,?,?,(SELECT COALESCE(MAX(id),0) FROM afterz_chat WHERE gathering_id=?))`)
        .run(g.id, who, randomUUID(), card.alias, card.interests, card.bio, g.id);
      return next;
    }).immediate();
    // Every decision reaches the Inbox (Dec 14): the host hears about the request,
    // the guest gets a receipt. Name-free, so no profile leaks through the Inbox.
    if (requestStored) {
      const dark = !!res.locals.dark, kind = dark ? "afterzdark" : "afterz";
      const room = dark ? "your private night" : g.title;
      catalog?.inbox?.({
        to: g.hostId, context: "AFTERZ_REQUEST", thread: decisionThreadId(kind, g.id, g.hostId), label: dark ? null : g.title,
        subject: state === "waitlisted" ? "New Afterz waitlist request" : "New Afterz request",
        body: state === "waitlisted"
          ? `Someone joined the waitlist for ${room}. Open Requests to review.`
          : `Someone asked for a spot at ${room}. Open Requests to accept or decline.`,
      });
      catalog?.inbox?.({
        to: who, context: "AFTERZ_STATUS", thread: decisionThreadId(kind, g.id, who), label: dark ? null : g.title,
        subject: state === "waitlisted" ? "Afterz: waitlisted" : "Afterz: requested",
        body: state === "waitlisted"
          ? `The room is full, so you're on the waitlist for ${room}. You'll hear here if a spot opens.`
          : `Your request for ${room} is in. You'll hear here when the host decides.`,
      });
    }
    res.json({ status: state });
  });
  app.post(route + "/:id/second", auth, find, (_req, res) => {
    const { room: g, actor } = res.locals;
    if (res.locals.entryClosed) return res.status(409).json({error:"Entry is closed for this gathering."});
    if (status(g.id, actor) !== "waitlisted")
      return res
        .status(409)
        .json({ error: "Only waitlisted guests can renew a request." });
    db.prepare("INSERT OR IGNORE INTO afterz_seconds VALUES(?,?)").run(
      g.id,
      actor,
    );
    res.json({ renewed: true });
  });
  app.post(route + "/:id/capacity", auth, find, host, (req, res) => {
    const capacity = req.body.capacity,
      id = res.locals.room.id;
    const max = placeMax(res.locals.plan?.door?.placeType ?? "house");
    if (
      (!nights.get(id) && !res.locals.privateCapacity) ||
      !Number.isInteger(capacity) ||
      capacity < 1 ||
      capacity > max
    )
      return res.status(400).json({ error: `Choose 1 to ${max} guest spots.` });
    const changed = db.transaction(() => {
      const update = res.locals.privateCapacity
        ? "UPDATE afterz_plans SET private_capacity=?"
        : "UPDATE afterz_nights SET capacity=?";
      const result = db.prepare(update +
        " WHERE gathering_id=? AND ? >= (SELECT COUNT(*) FROM afterz_guests WHERE gathering_id=? AND status='accepted')",
      ).run(capacity, id, capacity, id);
      if (result.changes) syncWaitlist(id);
      return result;
    }).immediate();
    if (!changed.changes)
      return res
        .status(409)
        .json({ error: "Capacity must include confirmed guests." });
    res.json({ capacity });
  });
  const guestId = (id: string, value: unknown, dark: boolean) => {
    if (dark && typeof value === "string") return (db.prepare(
      "SELECT user_id FROM afterz_guest_cards WHERE gathering_id=? AND guest_key=?")
      .get(id,value) as {user_id:number} | undefined)?.user_id;
    if (!dark && /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value))) return Number(value);
  };
  app.post(route + "/:id/confirm", auth, find, participant, (_req,res) => {
    const {actor,door,room:g,entryClosed} = res.locals;
    if (!door || g.hostId===actor || entryClosed || now()<door.starts_at-1_800_000
        || db.prepare("SELECT 1 FROM afterz_admitted WHERE gathering_id=? AND user_id=?").get(g.id,actor))
      return res.status(409).json({error:"Confirmation is not available right now."});
    db.prepare("INSERT OR REPLACE INTO afterz_confirmations VALUES(?,?,?)").run(g.id,actor,now());
    res.json({confirmed:true});
  });
  // A host may invite a single approved guest to help at the door. Membership
  // and the guest's explicit acceptance are both required, even on a deep link.
  app.post(route + "/:id/cohost", auth, find, participant, (req,res) => {
    const {actor,door,room:g,entryClosed,dark} = res.locals;
    if (!door) return res.status(409).json({error:"Room unavailable."});
    const {action} = req.body;
    if (action==="invite" && actor===g.hostId && !entryClosed) {
      const who = guestId(g.id,req.body.guest,dark);
      if (!who || !liveUser(who) || blocked(g.hostId,who) || status(g.id,who)!=="accepted")
        return res.status(409).json({error:"Choose an approved guest."});
      if (!db.prepare(`UPDATE afterz_doors SET invited_id=?
        WHERE gathering_id=? AND cohost_id IS NULL AND invited_id IS NULL`).run(who,g.id).changes)
        return res.status(409).json({error:"Remove the current greeter first."});
    } else if (action==="accept" && actor===door.invited_id && !entryClosed) {
      db.prepare("UPDATE afterz_doors SET cohost_id=?, invited_id=NULL WHERE gathering_id=?").run(actor,g.id);
    } else if (action==="remove" && [g.hostId,door.invited_id,door.cohost_id].includes(actor)) {
      db.prepare("UPDATE afterz_doors SET cohost_id=NULL, invited_id=NULL WHERE gathering_id=?").run(g.id);
    } else return res.status(403).json({error:"This greeter action is unavailable."});
    res.json({saved:true});
  });
  app.post(route + "/:id/admit", auth, find, participant, (req,res) => {
    const {actor,door,room:g,greeter,entryClosed,dark} = res.locals;
    if (actor!==g.hostId && !greeter) return res.status(403).json({error:"Only the host or greeter can check guests in."});
    if (!door || entryClosed || now()<door.starts_at)
      return res.status(409).json({error:"Entry is closed."});
    const who = guestId(g.id,req.body.guest,dark);
    if (!who || who===actor || !liveUser(who) || blocked(actor,who) || blocked(g.hostId,who)
        || status(g.id,who)!=="accepted" || (door.rules && !agreed(db,g.id,who)))
      return res.status(409).json({error:"Choose an approved guest."});
    db.prepare("INSERT OR IGNORE INTO afterz_admitted VALUES(?,?,?)").run(g.id,who,now());
    res.json({admitted:true});
  });
  app.post(route + "/:id/guests/:userId", auth, find, host, (req, res) => {
    const id = String(req.params.id),
      who = guestId(id,req.params.userId,res.locals.dark),
      next = req.body?.status;
    if (
      !["accepted", "declined", "revoked"].includes(next) ||
      !who || !liveUser(who) ||
      blocked(who, res.locals.actor)
    )
      return res.status(400).json({ error: "Guest unavailable." });
    if (next==="accepted" && (res.locals.entryClosed || (res.locals.door?.rules && !agreed(db,id,who))))
      return res.status(409).json({error:"Entry closed or house rules not accepted."});
    const prev = status(id, who);
    if (prev === next) return res.json({ status: next });
    if (
      next === "revoked"
        ? prev !== "accepted"
        : prev !== "pending" && prev !== "waitlisted"
    )
      return res
        .status(409)
        .json({ error: "Guest status changed. Refresh the gathering." });
    const result = db.transaction(() => {
      if (next === "accepted" && nights.full(id)) {
        syncWaitlist(id);
        return "full";
      }
      const changed = db.prepare(
        "UPDATE afterz_guests SET status=? WHERE gathering_id=? AND user_id=? AND status=?",
      ).run(next, id, who, prev);
      if (!changed.changes) return "changed";
      syncWaitlist(id);
      return "saved";
    }).immediate();
    if (result === "full")
      return res.status(409).json({ error: "Room full. This guest is on the waitlist." });
    if (result === "changed")
      return res.status(409).json({ error: "Guest status changed. Refresh the gathering." });
    {
      const g = res.locals.room as Gathering, dark = !!res.locals.dark;
      const room = dark ? "the private night" : g.title;
      catalog?.inbox?.({
        to: who, context: "AFTERZ_STATUS", thread: decisionThreadId(dark ? "afterzdark" : "afterz", id, who), label: dark ? null : g.title,
        subject: next === "accepted" ? "Afterz: you're in" : next === "declined" ? "Afterz: request declined" : "Afterz: spot removed",
        body: next === "accepted" ? `The host accepted your request for ${room}. Open the room for the address and chat.`
          : next === "declined" ? `The host passed on your request for ${room}.`
          : `The host removed your spot for ${room}.`,
      });
    }
    res.json({ status: next });
  });
  app.post(route + "/:id/leave", auth, find, (req, res) => {
    const { room: g, actor } = res.locals;
    if (req.body?.pass === true) {
      if (!actor || g.hostId === actor || !nights.adult(actor))
        return res.status(403).json({ error: "This invitation is unavailable." });
      db.transaction(() => {
        db.prepare(`INSERT INTO afterz_guests(gathering_id,user_id,status) VALUES(?,?,'passed')
          ON CONFLICT(gathering_id,user_id) DO UPDATE SET status='passed'
          WHERE afterz_guests.status NOT IN ('declined','revoked')`).run(g.id, actor);
        syncWaitlist(g.id);
      })();
      return res.json({ status: status(g.id, actor) });
    }
    db.prepare(
      "DELETE FROM afterz_guests WHERE gathering_id=? AND user_id=? AND status IN ('waitlisted','pending','accepted')",
    ).run(res.locals.room.id, res.locals.actor);
    syncWaitlist(g.id);
    res.json({ left: true });
  });
  app.post(route + "/:id/close", auth, find, host, (_req, res) => {
    erase(res.locals.room.id);
    res.json({ closed: true });
  });
  const privatePin = route + "/:id/chat/location";
  const readLocation = (id: string) => {
    const row = db.prepare("SELECT address, lat, lng FROM afterz_private_locations WHERE gathering_id=?")
      .get(id) as { address: string; lat: number | null; lng: number | null } | undefined;
    if (!row) return null;
    // The invitation and entry middleware has already checked the current session.
    const pin = projectLocation({
      kind: "authorized-exact",
      allowed: true,
      point: row.lat != null && row.lng != null ? { latitude: row.lat, longitude: row.lng } : null,
    });
    return { address: row.address, lat: pin.latitude, lng: pin.longitude };
  };
  const directions: RequestHandler = (_req,res,next) => {
    if (res.locals.entryClosed && !res.locals.greeter && res.locals.actor!==res.locals.room.hostId)
      return res.status(403).json({error:"Entry is closed."});
    next();
  };
  app.get(privatePin, auth, find, participant, directions, (_req, res) => {
    res.type("json").send(JSON.stringify({
      location: readLocation(res.locals.room.id) ?? null,
      expiresAt: res.locals.room.closesAt,
    }));
  });
  app.get(privatePin + "/directions", auth, find, participant, directions, (_req, res) => {
    const location = readLocation(res.locals.room.id);
    if (!location) return res.sendStatus(404);
    const url = new URL("https://maps.apple.com/");
    url.searchParams.set(
      "daddr",
      location.lat !== null && location.lng !== null
        ? [location.lat, location.lng].join(",")
        : location.address,
    );
    res.set("Referrer-Policy", "no-referrer").redirect(302, url.href);
  });
  app.put(privatePin, auth, find, host, (req, res) => {
    const address =
      typeof req.body.address === "string" ? req.body.address.trim() : "";
    const { lat = null, lng = null } = req.body;
    const coordinates = lat !== null || lng !== null;
    if (
      req.body.confirm !== true ||
      address.length > 240 ||
      (!address && !coordinates) ||
      (coordinates &&
        (!Number.isFinite(lat) ||
          !Number.isFinite(lng) ||
          Math.abs(lat) > 90 ||
          Math.abs(lng) > 180))
    ) {
      return res
        .status(400)
        .json({ error: "Confirm a private address or a complete map pin." });
    }
    db.prepare(
      `INSERT INTO afterz_private_locations VALUES(?,?,?,?) ON CONFLICT(gathering_id)
      DO UPDATE SET address=excluded.address,lat=excluded.lat,lng=excluded.lng`,
    ).run(res.locals.room.id, address, lat, lng);
    res.json({ saved: true });
  });
  app.delete(privatePin, auth, find, host, (_req, res) => {
    db.prepare("DELETE FROM afterz_private_locations WHERE gathering_id=?").run(
      res.locals.room.id,
    );
    res.json({ removed: true });
  });
  app.get(route + "/:id/chat", auth, find, participant, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT m.id,m.body,m.created_at AS createdAt,
        CASE WHEN ? AND m.sender_id<>? THEN COALESCE(c.alias,'Former guest')
        ELSE COALESCE(NULLIF(u.display_name,''),u.username) END AS name
      FROM afterz_chat m JOIN users u ON u.id=m.sender_id
      LEFT JOIN afterz_guest_cards c ON c.user_id=m.sender_id AND c.gathering_id=m.gathering_id AND m.id>c.after_message
      WHERE m.gathering_id=? AND NOT EXISTS
      (SELECT 1 FROM member_blocks b WHERE (b.blocker_user_id=? AND b.blocked_user_id=m.sender_id)
      OR (b.blocked_user_id=? AND b.blocker_user_id=m.sender_id)) ORDER BY m.id DESC LIMIT 100`,
      )
      .all(Number(res.locals.dark),res.locals.room.hostId,res.locals.room.id, res.locals.actor, res.locals.actor);
    res.type("json").send(JSON.stringify(rows.reverse()));
  });
  app.post(route + "/:id/chat", auth, find, participant, (req, res) => {
    const text = typeof req.body?.body === "string" ? req.body.body.trim() : "",
      key = req.body?.requestId;
    if (!text || text.length > 1000 || !requestKey(key))
      return res
        .status(400)
        .json({ error: "Enter a message of up to 1,000 characters." });
    const decision = moderateFields({ body: text });
    if (decision.verdict === "BLOCK")
      return res.status(400).json({
        error: moderationMessage(decision.reasons[0]?.category || "ABUSE"),
      });
    db.prepare(
      "INSERT INTO afterz_chat(gathering_id,sender_id,body,created_at,request_key) VALUES(?,?,?,?,?) ON CONFLICT(gathering_id,sender_id,request_key) DO NOTHING",
    ).run(res.locals.room.id, res.locals.actor, text, now(), key);
    res.json({ saved: true });
  });
  return { listVisibleNights: nights.listVisibleNights, remind: nights.remind, dispose: () => clearInterval(expiry) };
}
