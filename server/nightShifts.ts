import type Database from "better-sqlite3";
import type { Express, RequestHandler } from "express";
import type { Event } from "@shared/schema";
import type { IStorage } from "./storage";
import type { ZaylistAccess, ZaylistStore } from "./zaylist";
import { sameOrigin } from "./mapSocialRoutes";
import { ownedVenueMatch } from "./hostWorkspace";

type DB = Database.Database;
type Access = (event: number, user: number) => ZaylistAccess;
type Shift = "door" | "bar";
type Staff = { userId: number; username: string; role: Shift; grantedBy: number };

// A shift is a separate, revocable permission for a single show. It never
// confers membership in the roster, access to pay or use of a guest list.
export function nightRole(
  db: DB,
  storage: IStorage,
  accessFor: Access,
  eventId: number,
  userId: number,
  access = accessFor(eventId, userId),
) {
  if (access.editor) return "operator";
  const current = db
    .prepare("SELECT role,granted_by AS grantedBy FROM zaylist_shifts WHERE event_id=? AND user_id=?")
    .get(eventId, userId) as Pick<Staff, "role" | "grantedBy"> | undefined;
  if (
    !current ||
    storage.getUserById(current.grantedBy)?.status !== "active" ||
    !accessFor(eventId, current.grantedBy).allocator ||
    storage.isMemberInteractionBlocked(userId, current.grantedBy)
  )
    return null;
  return current.role;
}

export function registerNightShifts(
  app: Express,
  db: DB,
  storage: IStorage,
  guards: RequestHandler[],
  store: ZaylistStore,
  accessFor: Access,
) {
  db.exec(`CREATE TABLE IF NOT EXISTS zaylist_shifts(
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('door','bar')),
    granted_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY(event_id,user_id)
  );
  CREATE INDEX IF NOT EXISTS zaylist_shift_users ON zaylist_shifts(user_id,event_id);`);
  const path = "/api/events/:id/zaylist/night";
  const has = (name: string) =>
    !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
  function room(event: Event) {
    if (!has("venue_show_rooms")) return null;
    const rows = db
      .prepare(
        `SELECT r.name,s.business_id AS venue FROM venue_show_rooms s JOIN venue_rooms r
      ON r.id=s.room_id AND r.business_id=s.business_id WHERE s.event_id=?`,
      )
      .all(event.id) as { name: string; venue: number }[];
    for (const row of rows) {
      const place = storage.getBusiness(row.venue);
      if (place && place.status === "OPEN" && ownedVenueMatch(event, place)) return row.name;
    }
    return null;
  }
  app.get(path, ...guards, (_req, res) => {
    const event = res.locals.event as Event,
      viewer = res.locals.viewer.id,
      id = event.id;
    const access = accessFor(id, viewer);
    const role = nightRole(db, storage, accessFor, id, viewer, access);
    if (!role) return res.sendStatus(403);
    const { arrived, maxCap, poolSize } = store.counts(id);
    const base = { role, room: room(event), ...(role === "bar" ? {} : { arrived, maxCap, poolSize }) };
    if (role !== "operator") return res.json(base);
    const staff = db
      .prepare(
        `SELECT s.user_id AS userId,s.role,u.username,s.granted_by AS grantedBy
      FROM zaylist_shifts s JOIN users u ON u.id=s.user_id WHERE s.event_id=? AND u.status='active' ORDER BY u.username`,
      )
      .all(id) as Staff[];
    const allocations = (store.allowances(id) as { role: string; spots: number; userId: number }[]).filter(
      (a) => a.role === "promoter",
    );
    const drinks = db
      .prepare("SELECT COUNT(*) FROM zaylist_redemptions WHERE event_id=? AND kind='drink'")
      .pluck()
      .get(id);
    const gigs =
      has("event_gig_links") && has("gig_posts")
        ? db
            .prepare(
              `SELECT DISTINCT g.id,g.title FROM event_gig_links l
      JOIN gig_posts g ON g.id=l.gig_id WHERE l.event_id=? AND g.status='LIVE'
      AND NOT EXISTS(SELECT 1 FROM member_blocks b WHERE (b.blocker_user_id=g.user_id AND b.blocked_user_id=?)
      OR (b.blocker_user_id=? AND b.blocked_user_id=g.user_id))`,
            )
            .all(id, viewer, viewer)
        : [];
    res.json({
      ...base,
      canAssign: access.allocator,
      drinks,
      gigs,
      promoterSpots: allocations.reduce((n, a) => n + a.spots, 0),
      promoterUsed: allocations.reduce((n, a) => n + store.authorityUsed(id, a.userId), 0),
      staff: staff
        .filter((s) => nightRole(db, storage, accessFor, id, s.userId) === s.role)
        .map(({ role, username }) => ({ role, username })),
    });
  });
  app.put(path + "/assignments", ...guards, (req, res) => {
    if (!sameOrigin(req) || !req.is("application/json")) return res.sendStatus(403);
    const { username, role, previous } = req.body ?? {};
    const valid = (r: unknown) => r === null || r === "bar" || r === "door";
    if (
      typeof username !== "string" ||
      !username.trim() ||
      username.length > 60 ||
      !valid(role) ||
      !valid(previous)
    )
      return res.status(400).json({ error: "Choose a member and a single shift." });
    const actor = res.locals.viewer.id,
      event = res.locals.event.id;
    const write = db
      .transaction(() => {
        if (!accessFor(event, actor).allocator) return 403;
        const id = db
          .prepare("SELECT id FROM users WHERE username=? COLLATE NOCASE AND status='active'")
          .pluck()
          .get(username.trim().replace(/^@/, "")) as number | undefined;
        if (
          !id ||
          id === actor ||
          storage.isMemberInteractionBlocked(actor, id) ||
          accessFor(event, id).editor
        )
          return 400;
        const current = nightRole(db, storage, accessFor, event, id);
        if (previous !== current) return 409;
        if (role === null)
          db.prepare("DELETE FROM zaylist_shifts WHERE event_id=? AND user_id=?").run(event, id);
        else
          db.prepare(
            `INSERT INTO zaylist_shifts VALUES (?,?,?,?) ON CONFLICT(event_id,user_id)
        DO UPDATE SET role=excluded.role,granted_by=excluded.granted_by`,
          ).run(event, id, role, actor);
        return 200;
      })
      .immediate();
    if (write !== 200)
      return res
        .status(write)
        .json({
          error:
            write === 409
              ? "The assignment changed. Check the current shift."
              : write === 403
                ? "Assignment access unavailable."
                : "Choose an active member without operator access.",
        });
    res.json({ ok: true });
  });
}
