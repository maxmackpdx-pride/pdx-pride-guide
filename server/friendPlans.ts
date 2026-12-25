import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { Express, RequestHandler, Response } from "express";
import { z } from "zod";
import { resolveBusinessLocations, type BusinessLocationSource } from "@shared/businessLocations";
import { decisionThreadId } from "@shared/decisionInbox";
import { directorySubcategories } from "@shared/directorySubcategories";
import { isPlacezType } from "@shared/directoryTheme";
import { friendPlansPath, type FriendPlan, type PlanFriend, type PlanShow } from "@shared/friendPlans";
import { pacificTodayDate, parsePacificDateTime } from "@shared/missedConnections";
import { isGuideSystemUsername } from "@shared/peopleHub";
import { stageNotice, type DecisionNotice, type NoticeSource } from "./decisionInbox";
import { registerPlanExpenses } from "./planExpenses";

type DB = Database.Database;
type Source = {
  catalogue: (day: string) => PlanShow[];
  show: (eventId: number, day: string) => PlanShow | null;
  stopTime: (db: DB, viewer: number, gatheringId: string, now: number) => number | null;
  moderate: (res: Response, board: string, fields: Record<string, string>) => boolean;
  sameOrigin: (request: Parameters<RequestHandler>[0]) => boolean;
  inbox: DecisionNotice;
  now?: () => number;
};

const userId = z.number().int().positive().safe();
const localTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .transform(parsePacificDateTime);
const ballotFields = { closesAt: localTime, events: z.array(userId).min(2).max(10) };
const creation = z
  .object({
    requestId: z.string().uuid(),
    name: z.string().trim().min(1).max(64),
    city: z.string().trim().min(1).max(64),
    startsAt: localTime,
    invitees: z.array(userId).min(1).max(50),
    poll: z.object(ballotFields).strict().optional(),
  })
  .strict();

const revision = z.number().int().nonnegative();
const change = z.discriminatedUnion("action", [
  z.object({ action: z.literal("join") }).strict(),
  z.object({ action: z.literal("decline") }).strict(),
  z.object({ action: z.literal("send"), ...ballotFields }).strict(),
  z.object({ action: z.literal("vote"), eventId: userId }).strict(),
  z.object({ action: z.literal("confirm"), eventId: userId, revision }).strict(),
  z.object({ action: z.literal("undo"), revision }).strict(),
  z.object({ action: z.literal("meet-there"), eventId:userId, startsAt:z.number().int().safe(), revision }).strict(),
  z.object({ action: z.literal("answer"), going: z.boolean(), revision }).strict(),
  z.object({ action: z.literal("share"), gatheringId: z.string().trim().min(1).max(128) }).strict(),
  z.object({
    action: z.literal("dinner"), placeId: userId, startsAt: localTime,
    partySize: z.number().int().min(1).max(5), expectedRevision: revision,
  }).strict(),
  z.object({ action: z.literal("retryDinner"), expectedRevision: revision }).strict(),
]);

type Dinner = Omit<NonNullable<FriendPlan["dinner"]>, "name" | "notifyFailed">;
type Row = {
  id: string;
  owner: number;
  name: string;
  city: string;
  starts_at: number;
  closes_at: number | null;
  choice: number | null;
  confirmed_by: number | null;
  revision: number;
};
type Member = PlanFriend & {
  status: "invited" | "joined" | "declined";
  vote: number | null;
  attendance: "confirmed" | "maybe" | null;
  prompt: number;
};
class PlanError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
const unavailable = () => new PlanError("This plan is unavailable.", 404);
const changed = () => new PlanError("The plan changed. Check the latest details and try again.", 409);

export function registerFriendPlans(app: Express, db: DB, auth: RequestHandler, source: Source) {
  // Plan attendance is deliberately local to this table. It can never issue a
  // ticket, change an Eventz RSVP or entitle someone to a private location.
  db.exec(`
    CREATE TABLE IF NOT EXISTS friend_plans (
      id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, city TEXT NOT NULL, starts_at INTEGER NOT NULL, request_id TEXT NOT NULL,
      closes_at INTEGER, choice INTEGER, confirmed_by INTEGER, revision INTEGER NOT NULL DEFAULT 0,
      UNIQUE(owner, request_id)
    );
    CREATE TABLE IF NOT EXISTS friend_plan_members (
      plan TEXT NOT NULL REFERENCES friend_plans(id) ON DELETE CASCADE,
      member INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK(status IN ('invited','joined','declined')), vote INTEGER,
      attendance TEXT CHECK(attendance IN ('confirmed','maybe')), prompt INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(plan,member)
    );
    CREATE INDEX IF NOT EXISTS friend_plan_user ON friend_plan_members(member, status);
    CREATE TABLE IF NOT EXISTS friend_plan_options (
      plan TEXT NOT NULL REFERENCES friend_plans(id) ON DELETE CASCADE, event_id INTEGER NOT NULL,
      PRIMARY KEY(plan,event_id)
    );
    CREATE TABLE IF NOT EXISTS friend_plan_removed_pick (
      plan TEXT PRIMARY KEY REFERENCES friend_plans(id) ON DELETE CASCADE, event_id INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS friend_plan_arrivals (
      plan TEXT NOT NULL, member INTEGER NOT NULL, revision INTEGER NOT NULL,
      event_id INTEGER NOT NULL, starts_at INTEGER NOT NULL,
      PRIMARY KEY(plan,member),
      FOREIGN KEY(plan,member) REFERENCES friend_plan_members(plan,member) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS friend_plan_times (
      plan TEXT NOT NULL REFERENCES friend_plans(id) ON DELETE CASCADE,
      member INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      gathering TEXT NOT NULL, PRIMARY KEY(plan, member, gathering)
    );
    CREATE TABLE IF NOT EXISTS friend_plan_dinner (
      plan TEXT PRIMARY KEY REFERENCES friend_plans(id) ON DELETE CASCADE,
      place_id INTEGER NOT NULL, starts_at INTEGER NOT NULL,
      party_size INTEGER NOT NULL CHECK (party_size BETWEEN 1 AND 5), revision INTEGER NOT NULL
    );
  `);
  const now = source.now ?? Date.now;
  const active = db.prepare(
    "SELECT 1 FROM users WHERE id=? AND status='active' AND coalesce(shadow_banned,0)=0",
  );
  const blocked = db.prepare(`SELECT 1 FROM member_blocks WHERE
    (blocker_user_id=?1 AND blocked_user_id=?2) OR (blocker_user_id=?2 AND blocked_user_id=?1)`);
  function compatible(a: number, b: number) {
    return !blocked.get({ 1: a, 2: b });
  }
  // A soft-launch default follow is not evidence of a friendship. Both
  // explicit directions must still exist when sending the invitation.
  const friends = `SELECT u.id,u.username,coalesce(nullif(trim(u.display_name),''),u.username) AS name
    FROM follows a JOIN follows b ON b.follower_user_id=a.following_user_id
      AND b.following_user_id=a.follower_user_id JOIN users u ON u.id=a.following_user_id
    WHERE a.follower_user_id=@viewer AND u.id<>@viewer AND u.status='active' AND coalesce(u.shadow_banned,0)=0
    AND NOT EXISTS(SELECT 1 FROM follow_blocks fb WHERE
      (fb.blocker_user_id=@viewer AND fb.blocked_user_id=u.id) OR (fb.blocker_user_id=u.id AND fb.blocked_user_id=@viewer))
    AND NOT EXISTS(SELECT 1 FROM member_blocks mb WHERE
      (mb.blocker_user_id=@viewer AND mb.blocked_user_id=u.id) OR (mb.blocker_user_id=u.id AND mb.blocked_user_id=@viewer))`;
  const isFriend = db.prepare(friends + " AND u.id=@member");
  const membersQuery =
    db.prepare(`SELECT m.member AS id, coalesce(nullif(trim(u.display_name),''), u.username) AS name,
    m.status, m.vote, m.attendance, m.prompt FROM friend_plan_members m JOIN users u ON u.id=m.member
    WHERE m.plan=? AND u.status='active' AND coalesce(u.shadow_banned,0)=0 ORDER BY m.rowid`);
  const optionsQuery = db.prepare("SELECT event_id AS id FROM friend_plan_options WHERE plan=? ORDER BY rowid");
  function access(row: Row, viewer: number) {
    const people = membersQuery.all(row.id) as Member[];
    const me = people.find((p) => p.id === viewer);
    const creator = people.find((p) => p.id === row.owner);
    if (!me || !creator || me.status === "declined" || !compatible(viewer, row.owner)) return null;
    // Never expose blocked members or their votes, answers or stops to one another.
    const visible = people.filter((p) => compatible(viewer, p.id) && compatible(row.owner, p.id));
    return { people: visible, me, creator };
  }
  // An outbound choice cannot release a seat or erase a request. The separate
  // Ride Home leg and another occurrence of this show never block it.
  const ownArrival=db.prepare(`SELECT 1 FROM friend_plan_arrivals
    WHERE plan=? AND member=? AND revision=? AND event_id=? AND starts_at=?`);
  function arrival(row:Row,viewer:number,time:number):"open"|"own"|"ride"|null {
    if(!row.choice)return null;
    const date=pacificTodayDate(row.starts_at);
    const show=source.show(row.choice,date);
    if(!show || show.startsAt<=time || pacificTodayDate(show.startsAt)!==date)return null;
    const scope={viewer,date,event:show.id,time};
    const conflict=db.prepare(`SELECT 1 FROM event_ride_offers o
      LEFT JOIN night_ride_plans p ON p.offer_id=o.id
      LEFT JOIN event_ride_requests r ON r.offer_id=o.id AND r.rider_id=@viewer
      LEFT JOIN ride_pickups x ON x.offer=o.id AND x.rider=@viewer
      WHERE o.event_id=@event AND o.occurrence=@date AND COALESCE(p.kind,'carpool')='carpool'
        AND (o.driver_id=@viewer OR r.accepted IN (0,1))
        AND p.departed IS NULL AND (p.leave_by IS NULL OR COALESCE(x.pickup_at,p.leave_by)>@time)
      UNION ALL SELECT 1 FROM event_ride_needs
        WHERE rider_id=@viewer AND event_id=@event AND occurrence=@date AND direction='arriving'
      UNION ALL SELECT 1 FROM ride_needs n
        WHERE n.event_id=@event AND n.occurrence=@date AND n.direction='arriving' AND n.expires_at>@time
        AND (n.user_id=@viewer OR EXISTS(SELECT 1 FROM ride_need_responses c WHERE c.need_id=n.id
          AND c.driver_id=@viewer AND c.arrived_at IS NULL))
      LIMIT 1`).get(scope);
    if(conflict)return "ride";
    return ownArrival.get(row.id,viewer,row.revision,show.id,show.startsAt)?"own":"open";
  }
  const previousChoice = db.prepare("SELECT event_id FROM friend_plan_removed_pick WHERE plan=?");
  function previous(row: Row) {
    return row.choice ? null : (previousChoice.get(row.id) as { event_id: number } | undefined)?.event_id ?? null;
  }
  function activeQuestion(row: Row, time: number) {
    const id = row.choice ?? previous(row);
    return id && (source.show(id, pacificTodayDate(row.starts_at))?.startsAt ?? 0) > time ? id : null;
  }
  const dinnerQuery = db.prepare(`SELECT place_id AS placeId, starts_at AS startsAt, party_size AS partySize,
    revision FROM friend_plan_dinner WHERE plan=?`);
  const readDinner = (plan: string) => dinnerQuery.get(plan) as Dinner | undefined;
  // Keep only the public place reference. Re-resolve it on reads and retries,
  // so a closed, ambiguous or delisted place never comes from a stale snapshot.
  function dinnerName(placeId: number) {
    const place = db.prepare(`SELECT name,type,address,locations,hours,description FROM businesses
      WHERE id=? AND active=1 AND status='OPEN'`).get(placeId) as (BusinessLocationSource & { type: string }) | undefined;
    if (!place || !isPlacezType(place.type) || resolveBusinessLocations(place).length > 1) return;
    if (place.type === "restaurant" || directorySubcategories(place).some(tag => tag.id === "pub-food"))
      return place.name.trim();
  }
  function dinnerRecipient(row: Row, person: Member, time: number) {
    return person.id !== row.owner &&
      (person.status === "joined" || (person.status === "invited" && time < row.starts_at));
  }
  function pendingDinner(row: Row, dinner: Dinner) {
    return source.inbox.outbox?.pending?.({
      kind: "dinner", actor: row.owner, ref: row.id, revision: dinner.revision,
    }) ?? [];
  }
  function project(row: Row, viewer: number, time: number): FriendPlan | null {
    const scope = access(row, viewer);
    if (!scope) return null;
    const { people, me, creator } = scope;
    const invited = me.status === "invited";
    if (invited && time >= row.starts_at) return null;
    const joined = people.filter((p) => p.status === "joined");
    const privateStops = new Set<number>();
    if (!invited) {
      const refs = db.prepare("SELECT member,gathering FROM friend_plan_times WHERE plan=?").all(row.id) as {
        member: number;
        gathering: string;
      }[];
      for (const item of refs) {
        if (!joined.some((p) => p.id === item.member)) continue;
        const at = source.stopTime(db, item.member, item.gathering, time);
        if (at != null) privateStops.add(at);
      }
    }
    const day = pacificTodayDate(row.starts_at);
    const closed = row.closes_at !== null && row.closes_at <= time;
    const dinner = readDinner(row.id);
    const name = dinner && dinnerName(dinner.placeId);
    return {
      id: row.id,
      name: row.name,
      city: row.city,
      startsAt: row.starts_at,
      creator: { id: creator.id, name: creator.name },
      invited,
      dinnerRevision: dinner?.revision ?? 0,
      dinner: dinner && name ? {
        ...dinner, name, notifyFailed: viewer === row.owner && pendingDinner(row, dinner).length > 0,
      } : null,
      members: invited
        ? []
        : people
            .filter((p) => p.status === "joined" || row.owner === viewer)
            .map(({ id, name, status, attendance }) => ({ id, name, status, attendance })),
      // Never serialize an Afterz id, link, source, contributor or location.
      privateStops: Array.from(privateStops)
        .sort((a, b) => a - b)
        .map((at) => ({ at, label: "Private stop" })),
      poll:
        invited || row.closes_at === null
          ? null
          : {
              closesAt: row.closes_at,
              closed,
              revision: row.revision,
              myVote: me.vote,
              myArrival:arrival(row,viewer,time),
              pick: row.choice,
              previousPick: row.choice ? null : activeQuestion(row, time),
              confirmedBy: joined.find((p) => p.id === row.confirmed_by)?.id ?? null,
              needsAnswer: !!me.prompt && !!activeQuestion(row, time),
              choices: (optionsQuery.all(row.id) as { id: number }[]).map(({ id }) => ({
                eventId: id,
                show: source.show(id, day),
                votes: closed ? joined.filter((p) => p.vote === id).length : null,
              })),
            },
    };
  }

  const path = friendPlansPath;
  app.use(path, auth, (req, res, next) => {
    res.set("Cache-Control", "private, no-store").vary("Cookie");
    const viewer = req.session?.userId;
    if (!viewer || !active.get(viewer)) return res.status(403).json({ error: "Sign in to use plans." });
    if (req.method !== "GET" && (!source.sameOrigin(req) || !req.is("application/json")))
      return res.status(403).json({ error: "Open this action in Zaylist." });
    res.locals.viewer = viewer;
    next();
  });
  const planById = db.prepare("SELECT * FROM friend_plans WHERE id=?");
  registerPlanExpenses(app, db, (id, viewer) => {
    const row = planById.get(id) as Row | undefined;
    const plan = row && project(row, viewer, now());
    return plan && !plan.invited ? plan : null;
  }, source.moderate);
  app.get(path, (_req, res) => {
    const viewer = res.locals.viewer as number;
    const time = now();
    const rows = db
      .prepare(
        `SELECT p.* FROM friend_plans p JOIN friend_plan_members m ON m.plan=p.id
      WHERE m.member=? AND m.status<>'declined' ORDER BY p.starts_at`,
      )
      .all(viewer) as Row[];
    res.json(rows.map((row) => project(row, viewer, time)).filter(Boolean));
  });
  app.get(path + "/prompts", (_req, res) => {
    const viewer = res.locals.viewer as number;
    const rows = db
      .prepare(
        `SELECT p.* FROM friend_plan_members m JOIN friend_plans p ON m.plan=p.id
      WHERE m.member=? AND m.prompt=1 AND m.status='joined' ORDER BY p.starts_at`,
      )
      .all(viewer) as Row[];
    const time = now();
    res.json(
      rows.flatMap((row) => {
        if (!access(row, viewer)) return [];
        return activeQuestion(row, time) ? [{ id: row.id, revision: row.revision }] : [];
      }),
    );
  });
  app.get(path + "/friends", (req, res) => {
    const query = String(req.query.q ?? "")
      .trim()
      .toLowerCase()
      .slice(0, 64);
    const candidates = db
      .prepare(
        friends +
          ` AND (instr(lower(u.display_name),@q)>0 OR instr(lower(u.username),@q)>0)
      ORDER BY name COLLATE NOCASE`,
      )
      .iterate({ viewer: res.locals.viewer, q: query }) as IterableIterator<PlanFriend & { username: string }>;
    const results: PlanFriend[] = [];
    for (const candidate of candidates) {
      if (!isGuideSystemUsername(candidate.username)) results.push({ id: candidate.id, name: candidate.name });
      if (results.length === 30) break;
    }
    res.json(results);
  });
  app.get(path + "/:id/shows", (req, res) => {
    const row = db
      .prepare("SELECT * FROM friend_plans WHERE id=? AND owner=?")
      .get(String(req.params.id), res.locals.viewer) as Row | undefined;
    if (!row) return res.status(404).json({ error: unavailable().message });
    const time = now();
    res.json(source.catalogue(pacificTodayDate(row.starts_at)).filter((show) => show.startsAt > time));
  });
  // The invitation preview only needs the show date. No personal details,
  // recipient list or draft leave the device until the creator sends it.
  app.get(path + "/shows", (req, res) => {
    const day = req.query.day;
    const time = now();
    if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        parsePacificDateTime(day) === null || day < pacificTodayDate(time)) {
      return res.status(400).json({ error: "Choose a valid date for the plan." });
    }
    res.json(source.catalogue(day).filter((show) => show.startsAt > time));
  });

  // Called in the same transaction as membership and the invitation.
  function openBallot(id: string, day: string, time: number, poll: { events: number[]; closesAt: number | null }) {
    const deadline = poll.closesAt;
    const events = new Set(poll.events);
    if (events.size < 2 || !deadline || deadline <= time ||
        [...events].some((eventId) => (source.show(eventId, day)?.startsAt ?? 0) <= deadline)) {
      throw new PlanError("Choose at least two available shows and a future voting deadline before they start.");
    }
    db.prepare("UPDATE friend_plans SET closes_at=? WHERE id=?").run(deadline, id);
    const add = db.prepare("INSERT INTO friend_plan_options(plan,event_id) VALUES(?,?)");
    for (const eventId of events) add.run(id, eventId);
  }

  // A saved notice is only deliverable while its original recipient can still act.
  if (source.inbox.outbox) {
    const check = ({ref, actor, kind, revision}: NoticeSource, to: number) => {
      const row = planById.get(ref) as Row | undefined;
      if (!row) return;
      const scope = access(row, actor);
      const participant = scope?.people.find(person => person.id === to);
      if (!scope || scope.me.status !== "joined" || !participant) return;
      const time = now();
      if (kind === "invitation") {
        return row.owner === actor && time < row.starts_at && participant.status === "invited" ? row.name : undefined;
      }
      if (kind === "dinner") {
        const dinner = readDinner(ref);
        return actor === row.owner && dinnerRecipient(row, participant, time) &&
          dinner?.revision === revision && dinner.startsAt > time && dinnerName(dinner.placeId)
          ? "Group plan update" : undefined;
      }
      if (participant.status !== "joined" || row.revision !== revision) return;
      if (kind === "ballot") {
        return row.owner === actor && row.closes_at && row.closes_at > time && participant.vote == null
          ? row.name : undefined;
      }
      return participant.prompt && activeQuestion(row, time) ? row.name : undefined;
    };
    const checks = source.inbox.outbox.checks;
    checks.invitation = checks.ballot = checks.attendance = checks.dinner = check;
  }

  type NoticeKind = Exclude<NoticeSource["kind"], "pickup">;
  type Tell = (to: number, subject: string, kind: NoticeKind) => void;
  function write(res: Response, run: (tell: Tell, send: Array<() => boolean>) => string) {
    const notices: { to: number; subject: string; kind: NoticeKind }[] = [];
    const send: (() => boolean)[] = [];
    try {
      const id = db.transaction(() => {
        const ref = run((to, subject, kind) => notices.push({ to, subject, kind }), send);
        if (!notices.length) return ref;
        const row = planById.get(ref) as Row;
        const dinner = notices.some(n => n.kind === "dinner") ? readDinner(ref) : undefined;
        for (const { to, subject, kind } of notices) {
          const revision = kind === "dinner" ? dinner!.revision : row.revision;
          send.push(stageNotice(source.inbox, {actor: res.locals.viewer, ref, revision, kind}, {
            to,
            subject,
            body: "Open your private plan in Hub to review it.",
            context: "GROUP_PLAN",
            thread: decisionThreadId("plan", ref, to),
          }));
        }
        return ref;
      }).immediate();
      // Attempt every recipient, including those after the first failure.
      const deliveryPending = send.map(deliver => deliver()).includes(false);
      res.json({ id, ...(deliveryPending ? {deliveryPending} : {}) });
    } catch (error) {
      if (error instanceof PlanError) return res.status(error.status).json({ error: error.message });
      throw error;
    }
  }
  app.post(path, (req, res) => {
    const input = creation.safeParse(req.body);
    if (!input.success)
      return res.status(400).json({ error: "Add the plan name, city, start time and at least one friend." });
    const { name, city, startsAt, requestId, invitees, poll } = input.data;
    const owner = res.locals.viewer as number;
    if (source.moderate(res, "Private plan", { name, city })) return;
    write(res, (tell) => {
      const prior = db
        .prepare("SELECT id FROM friend_plans WHERE owner=? AND request_id=?")
        .get(owner, requestId) as { id: string } | undefined;
      if (prior) return prior.id;
      const time = now();
      if (!startsAt || startsAt <= time) throw new PlanError("Choose a future start time in Portland.");
      const id = randomUUID();
      db.prepare("INSERT INTO friend_plans(id,owner,name,city,starts_at,request_id) VALUES(?,?,?,?,?,?)").run(
        id,
        owner,
        name,
        city,
        startsAt,
        requestId,
      );
      const add = db.prepare("INSERT INTO friend_plan_members(plan,member,status) VALUES(?,?,?)");
      add.run(id, owner, "joined");
      const invited = new Set<number>();
      for (const member of new Set(invitees)) {
        const person = isFriend.get({ viewer: owner, member }) as { username: string } | undefined;
        if (
          !person ||
          isGuideSystemUsername(person.username) ||
          [...invited].some((other) => !compatible(member, other))
        )
          throw new PlanError("This invitation list is unavailable. Check your friends and try again.");
        invited.add(member);
        add.run(id, member, "invited");
        tell(member, "You have a plan invitation", "invitation");
      }
      if (poll) openBallot(id, pacificTodayDate(startsAt), time, poll);
      return id;
    });
  });
  app.post(path + "/:id", (req, res) => {
    const input = change.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: "Check your selection and try again." });
    const data = input.data;
    const viewer = res.locals.viewer as number;
    const id = String(req.params.id);
    write(res, (tell, send) => {
      const row = planById.get(id) as Row | undefined;
      if (!row) throw unavailable();
      const scope = access(row, viewer);
      if (!scope) throw unavailable();
      const { people, me } = scope;
      const time = now();
      if (data.action === "join" || data.action === "decline") {
        if (me.status !== "invited") throw changed();
        if (time >= row.starts_at) throw new PlanError("This invitation has ended.", 409);
        const join = data.action === "join";
        db.prepare(
          "UPDATE friend_plan_members SET status=?,attendance=?,prompt=? WHERE plan=? AND member=?",
        ).run(
          join ? "joined" : "declined",
          join && row.choice ? "maybe" : null,
          Number(join && !!row.choice),
          id,
          viewer,
        );
        return id;
      }
      if (me.status !== "joined") throw unavailable();
      if ("revision" in data && data.revision !== row.revision) throw changed();
      const day = pacificTodayDate(row.starts_at);
      if (data.action === "dinner" || data.action === "retryDinner") {
        if (viewer !== row.owner) throw new PlanError("Only the plan creator can update dinner.", 403);
        const prior = readDinner(id);
        if (data.expectedRevision !== (prior?.revision ?? 0)) throw changed();
        if (data.action === "retryDinner") {
          const retry = prior && pendingDinner(row, prior);
          if (!retry?.length) throw new PlanError("This group update is no longer waiting.", 409);
          send.push(...retry);
          return id;
        }
        const { startsAt, placeId, partySize } = data;
        if (!startsAt || startsAt <= time || pacificTodayDate(startsAt) !== day)
          throw new PlanError("Choose a future time on the plan date in Portland.");
        if (!dinnerName(placeId)) throw new PlanError("That dinner place is unavailable. Choose another place.", 409);
        if (prior?.placeId === placeId && prior.startsAt === startsAt && prior.partySize === partySize) return id;
        // The immediate transaction serializes the independent dinner revision.
        // Changes to it never touch a poll, attendance, ride, or booking.
        db.prepare(`INSERT INTO friend_plan_dinner(plan,place_id,starts_at,party_size,revision)
          VALUES(?,?,?,?,1) ON CONFLICT(plan) DO UPDATE SET place_id=excluded.place_id,
          starts_at=excluded.starts_at, party_size=excluded.party_size, revision=revision+1`)
          .run(id, placeId, startsAt, partySize);
        for (const p of people)
          if (dinnerRecipient(row, p, time)) tell(p.id, "Your group plan changed", "dinner");
        return id;
      }
      const options = optionsQuery.all(id) as { id: number }[];
      if ("eventId" in data) {
        if (!options.some((o) => o.id === data.eventId))
          throw new PlanError("Choose an option on this ballot.");
        const show = source.show(data.eventId, day);
        if (!show || show.startsAt <= time) throw new PlanError("That show is no longer available.", 409);
      }
      switch (data.action) {
        case "meet-there": {
          if(row.choice!==data.eventId || source.show(data.eventId,day)?.startsAt!==data.startsAt)throw changed();
          const state=arrival(row,viewer,time);
          if(!state)throw changed();
          if(state==="ride")throw new PlanError("Check your existing ride first. Your seat or request hasn’t changed.",409);
          if(state!=="own") db.prepare(`INSERT INTO friend_plan_arrivals(plan,member,revision,event_id,starts_at)
            VALUES(?,?,?,?,?) ON CONFLICT(plan,member) DO UPDATE SET revision=excluded.revision,
            event_id=excluded.event_id,starts_at=excluded.starts_at`).run(id,viewer,row.revision,data.eventId,data.startsAt);
          break;
        }
        case "share": {
          const at = source.stopTime(db, viewer, data.gatheringId, time);
          if (at == null) throw new PlanError("This stop is unavailable.", 403);
          db.prepare("INSERT OR IGNORE INTO friend_plan_times(plan,member,gathering) VALUES(?,?,?)").run(
            id,
            viewer,
            data.gatheringId,
          );
          break;
        }
        case "send": {
          if (viewer !== row.owner) throw unavailable();
          if (row.closes_at !== null) throw changed();
          openBallot(id, day, time, data);
          for (const p of people)
            if (p.id !== viewer && p.status === "joined") tell(p.id, "A group vote is open", "ballot");
          break;
        }
        case "vote": {
          if (!row.closes_at || time >= row.closes_at || me.vote != null) throw changed();
          db.prepare("UPDATE friend_plan_members SET vote=? WHERE plan=? AND member=?").run(
            data.eventId,
            id,
            viewer,
          );
          break;
        }
        case "confirm": {
          if (!row.closes_at || time < row.closes_at || row.choice) throw changed();
          db.prepare("DELETE FROM friend_plan_removed_pick WHERE plan=?").run(id);
          db.prepare("UPDATE friend_plans SET choice=?,confirmed_by=?,revision=revision+1 WHERE id=?").run(
            data.eventId,
            viewer,
            id,
          );
          db.prepare(
            `UPDATE friend_plan_members SET attendance=CASE WHEN member=? THEN 'confirmed' ELSE 'maybe' END,
            prompt=(member<>?) WHERE plan=? AND status='joined'`,
          ).run(viewer, viewer, id);
          for (const p of people)
            if (p.id !== viewer && p.status === "joined") tell(p.id, "Confirm your attendance", "attendance");
          break;
        }
        case "answer": {
          if (!me.prompt || !activeQuestion(row, time))
            throw changed();
          db.prepare("UPDATE friend_plan_members SET attendance=?,prompt=0 WHERE plan=? AND member=?").run(
            data.going ? "confirmed" : "maybe",
            id,
            viewer,
          );
          break;
        }
        case "undo": {
          if (viewer !== row.owner) throw new PlanError("Only the plan creator can undo the pick.", 403);
          if (!row.choice) throw changed();
          db.prepare(
            "UPDATE friend_plans SET choice=NULL,confirmed_by=NULL,revision=revision+1 WHERE id=?",
          ).run(id);
          db.prepare("DELETE FROM friend_plan_arrivals WHERE plan=?").run(id);
          // Keep existing attendance until that member replies. A removed pick is never a stop.
          db.prepare("INSERT OR REPLACE INTO friend_plan_removed_pick(plan,event_id) VALUES(?,?)").run(id,row.choice);
          db.prepare("UPDATE friend_plan_members SET prompt=1 WHERE plan=? AND status='joined'").run(id);
          if ((source.show(row.choice, day)?.startsAt ?? 0) > time) {
            for (const p of people) if (p.status === "joined") tell(p.id, "The group pick changed. Are you still going?", "attendance");
          }
          break;
        }
      }
      return id;
    });
  });
}
