import { createHash } from "node:crypto";
import { chatRooms, chatRestriction, recordChatActivity } from "./chatModeration";
import { BUDDY_KINDS, isBuddyPreference, validBuddyPlan, type BuddyPlan, validBuddyPreference, type BuddyPreference, type DestinationCounts, type OutzCounts } from "@shared/outzBuddy";
import { PUBLIC_OUTZ_WALL_POST } from "./outzWallVisibility";
import { initializeOutzMizzed, linkOutzMizzed, wallConnection, readableOutzMizzed, activeOutzWindow } from "./outzMizzed";
import { LEGACY_DRAWER_SEAT_REQUEST_PREFIX } from "@shared/ridezPrivacy";
import { sqlite, storage } from "./storage";
import { DEMO_USERNAMES, isDemoAuthor } from "@shared/demo";
import { seedOutzBoardDemo, seedOutzBoardMissedDemo } from "./outzBoardDemo";
import { MISSED_CONNECTION_KIND } from "@shared/outzBlendedIds";
import {
  formatBeachGoingChip,
  beachCheckinDateOptions,
  pacificTodayDate,
  riverBratsChatAccessFromDates,
  riverBratsChatClosesAtIso,
} from "@shared/riverBrats";

type OutzCheckinInput = {
  userId: number;
  placeId: string;
  arrivalHour: number;
  departHour: number;
  note: string | null;
  calendarDate: string;
  isAnonymous: boolean;
};

function ensureOutzSocialSchema() {
  try {
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS outz_checkins (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        place_id TEXT NOT NULL,
        arrival_hour INTEGER NOT NULL,
        depart_hour INTEGER NOT NULL,
        note TEXT,
        calendar_date TEXT NOT NULL,
        is_anonymous INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT ''
      );
      CREATE UNIQUE INDEX IF NOT EXISTS outz_checkin_user_day_idx
        ON outz_checkins(user_id, place_id, calendar_date);
      CREATE INDEX IF NOT EXISTS outz_checkin_place_day_idx
        ON outz_checkins(place_id, calendar_date, is_active);
      CREATE TABLE IF NOT EXISTS outz_chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        place_id TEXT NOT NULL,
        calendar_date TEXT NOT NULL,
        user_id INTEGER NOT NULL,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS outz_chat_place_date_idx
        ON outz_chat_messages(place_id, calendar_date, created_at);
      CREATE TABLE IF NOT EXISTS outz_place_ratings (
        place_id TEXT NOT NULL,
        user_id INTEGER NOT NULL,
        rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
        updated_at TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (place_id, user_id)
      );
      CREATE TABLE IF NOT EXISTS outz_wall_posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        place_id TEXT NOT NULL,
        user_id INTEGER NOT NULL,
        post_kind TEXT NOT NULL,
        body TEXT NOT NULL,
        trip_date TEXT,
        created_at TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS outz_wall_posts_place_idx
        ON outz_wall_posts(place_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS outz_wall_comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        post_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS outz_wall_comments_post_idx
        ON outz_wall_comments(post_id, created_at ASC);
    `);
    const checkinColumns = sqlite.prepare("PRAGMA table_info(outz_checkins)").all() as Array<{ name: string }>;
    if (!checkinColumns.some(column => column.name === "cancelled_at")) {
      sqlite.transaction(() => {
        sqlite.exec("ALTER TABLE outz_checkins ADD COLUMN cancelled_at TEXT");
        // Legacy inactive rows cannot distinguish cancellation from expiry.
        sqlite.exec("UPDATE outz_checkins SET cancelled_at = 'legacy-inactive' WHERE is_active = 0");
      })();
    }
    const wallColumns = sqlite.prepare("PRAGMA table_info(outz_wall_posts)").all() as Array<{ name: string }>;
    if (!wallColumns.some(column => column.name === "buddy_preference")) sqlite.exec("ALTER TABLE outz_wall_posts ADD COLUMN buddy_preference TEXT");
    if (!wallColumns.some(column => column.name === "buddy_plan")) sqlite.exec("ALTER TABLE outz_wall_posts ADD COLUMN buddy_plan TEXT");
    if (!wallColumns.some(column => column.name === "updated_at")) sqlite.exec("ALTER TABLE outz_wall_posts ADD COLUMN updated_at TEXT");
    // Anonymous check-ins chat under a room-only alias (Dec 14). The real sender stays stored for reports and bans.
    const chatColumns = sqlite.prepare("PRAGMA table_info(outz_chat_messages)").all() as Array<{ name: string }>;
    if (!chatColumns.some(column => column.name === "is_anonymous")) sqlite.exec("ALTER TABLE outz_chat_messages ADD COLUMN is_anonymous INTEGER NOT NULL DEFAULT 0");
  } catch (error) {
    console.error("[outz-social] schema migration failed:", error);
  }
}
ensureOutzSocialSchema();
initializeOutzMizzed(sqlite);
try { seedOutzBoardDemo(sqlite); } catch (error) { console.warn("[boot] seed_outz_board_demo_v1 skipped:", error instanceof Error ? error.message : error); }
try { seedOutzBoardMissedDemo(sqlite); } catch (error) { console.warn("[boot] seed_outz_board_demo_missed_v1 skipped:", error instanceof Error ? error.message : error); }

/** Both save paths upsert the same unique (user_id, place_id) follow. Expose only totals. */
function destinationSaveCounts(): Record<string, number> {
  const rows = sqlite.prepare(`
    SELECT f.place_id AS placeId, COUNT(*) AS saves
    FROM outz_destination_follows f JOIN users u ON u.id = f.user_id
    GROUP BY f.place_id
  `).all() as {placeId: string; saves: number}[];
  return Object.fromEntries(rows.map(row => [row.placeId, row.saves]));
}

export function isFollowingOutzDestination(userId: number, placeId: string): boolean {
  return !!sqlite.prepare("SELECT 1 FROM outz_destination_follows WHERE user_id = ? AND place_id = ?")
    .get(userId, placeId);
}

export function followOutzDestination(userId: number, placeId: string, placeName: string): void {
  sqlite.prepare(`INSERT INTO outz_destination_follows (user_id, place_id, place_name, created_at)
    VALUES (?, ?, ?, ?) ON CONFLICT(user_id, place_id) DO UPDATE SET place_name = excluded.place_name`)
    .run(userId, placeId, placeName, new Date().toISOString());
}

export function unfollowOutzDestination(userId: number, placeId: string): void {
  sqlite.prepare("DELETE FROM outz_destination_follows WHERE user_id = ? AND place_id = ?")
    .run(userId, placeId);
}

export function expireOutzCheckins() {
  sqlite.prepare("UPDATE outz_checkins SET is_active = 0 WHERE is_active = 1 AND expires_at <= ?")
    .run(new Date().toISOString());
}

export function getOutzCheckins(placeId: string, calendarDate: string, viewerUserId?: number) {
  expireOutzCheckins();
  const rows = sqlite.prepare(`
    SELECT c.id, c.user_id AS userId, c.place_id AS placeId, c.arrival_hour AS arrivalHour,
           c.depart_hour AS departHour, c.note, c.calendar_date AS calendarDate,
           c.is_anonymous AS isAnonymous, c.created_at AS createdAt,
           u.username, u.display_name AS displayName, u.avatar_choice AS avatarChoice, u.photo_url AS photoUrl
    FROM outz_checkins c
    JOIN users u ON u.id = c.user_id
    WHERE c.place_id = ? AND c.calendar_date = ? AND c.is_active = 1
    ORDER BY c.arrival_hour ASC, c.created_at ASC
  `).all(placeId, calendarDate) as any[];
  const visibleRows = viewerUserId == null
    ? rows
    : rows.filter(row => row.userId === viewerUserId || !storage.isMemberInteractionBlocked(viewerUserId, row.userId));
  const viewerCheckedIn = viewerUserId != null && visibleRows.some(row => row.userId === viewerUserId);
  return visibleRows.map(row => {
    const isMine = viewerUserId != null && row.userId === viewerUserId;
    const shouldMask = !isMine && (!viewerCheckedIn || Boolean(row.isAnonymous));
    return shouldMask
      ? { ...row, username: "anonymous", displayName: "Anonymous", photoUrl: null, avatarChoice: null, isAnonymous: true, masked: true, isMine: false }
      : { ...row, isAnonymous: Boolean(row.isAnonymous), masked: false, isMine };
  });
}

export function getOutzCheckinByUser(placeId: string, userId: number, calendarDate: string) {
  expireOutzCheckins();
  return sqlite.prepare(`
    SELECT * FROM outz_checkins
    WHERE place_id = ? AND user_id = ? AND calendar_date = ? AND is_active = 1
  `).get(placeId, userId, calendarDate) as any | undefined;
}

export function getOutzChatDatesForUser(placeId: string, userId: number) {
  expireOutzCheckins();
  const now = new Date().toISOString();
  const rows = sqlite.prepare(`
    SELECT calendar_date AS calendarDate FROM outz_checkins
    WHERE place_id = ? AND user_id = ? AND is_active = 1 AND expires_at > ?
    ORDER BY calendar_date ASC
  `).all(placeId, userId, now) as Array<{ calendarDate: string }>;
  return rows.map(row => String(row.calendarDate));
}

/** Outzide place rooms the user can chat in right now (any active check-in, anonymous included). */
export function getOutzChatRoomsForUser(userId: number, names: (placeId: string) => string | null, now = Date.now()) {
  expireOutzCheckins();
  const nowIso = new Date(now).toISOString();
  const rows = sqlite.prepare(`
    SELECT DISTINCT place_id AS placeId FROM outz_checkins
    WHERE user_id = ? AND is_active = 1 AND expires_at > ?
  `).all(userId, nowIso) as Array<{ placeId: string }>;
  const out: any[] = [];
  for (const { placeId } of rows) {
    if (chatRestriction(sqlite,chatRooms.outz(placeId),userId)==="remove") continue;
    const title = names(placeId);
    if (!title) continue;
    const dates = getOutzChatDatesForUser(placeId, userId);
    const access = riverBratsChatAccessFromDates(dates, now);
    if (!access.open || !access.closesAt) continue;
    out.push({
      kind: "OUTZ",
      id: placeId,
      title,
      state: "OPEN" as const,
      opensAt: access.opensAt || nowIso,
      closesAt: access.closesAt,
      goingDates: [...dates].sort(),
      href: `/outzide?place=${encodeURIComponent(placeId)}&tab=community`,
    });
  }
  return out;
}

export function upsertOutzCheckin(data: OutzCheckinInput) {
  const createdAt = new Date().toISOString();
  const expiresAt = riverBratsChatClosesAtIso(data.calendarDate);
  const existing = sqlite.prepare(`
    SELECT id FROM outz_checkins WHERE user_id = ? AND place_id = ? AND calendar_date = ?
  `).get(data.userId, data.placeId, data.calendarDate) as { id: number } | undefined;
  if (existing) {
    sqlite.prepare(`
      UPDATE outz_checkins
      SET arrival_hour = ?, depart_hour = ?, note = ?, is_anonymous = ?, is_active = 1, cancelled_at = NULL, expires_at = ?, created_at = ?
      WHERE id = ?
    `).run(data.arrivalHour, data.departHour, data.note, data.isAnonymous ? 1 : 0, expiresAt, createdAt, existing.id);
    return { id: existing.id };
  }
  const result = sqlite.prepare(`
    INSERT INTO outz_checkins (user_id, place_id, arrival_hour, depart_hour, note, calendar_date, is_anonymous, is_active, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `).run(data.userId, data.placeId, data.arrivalHour, data.departHour, data.note, data.calendarDate, data.isAnonymous ? 1 : 0, expiresAt, createdAt);
  return { id: Number(result.lastInsertRowid) };
}

export function deleteOutzCheckin(id: number, userId: number) {
  const result = sqlite.prepare("UPDATE outz_checkins SET is_active = 0, cancelled_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?")
    .run(id, userId);
  return result.changes > 0;
}

export function getOutzChatMessages(placeId: string, viewerUserId: number) {
  const myDates = getOutzChatDatesForUser(placeId, viewerUserId);
  const access = riverBratsChatAccessFromDates(myDates);
  if (!myDates.length || !access.open || chatRestriction(sqlite,chatRooms.outz(placeId),viewerUserId)==="remove") {
    return { messages: [], members: [], expiresAt: access.closesAt, chatOpen: false };
  }
  const historyFrom = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
  const rows = sqlite.prepare(`
    SELECT m.id, m.user_id AS userId, m.body, m.created_at AS createdAt, m.is_anonymous AS isAnonymous,
           u.username, u.display_name AS displayName, u.photo_url AS photoUrl, u.avatar_choice AS avatarChoice
    FROM outz_chat_messages m
    JOIN users u ON u.id = m.user_id
    WHERE m.place_id = ? AND m.calendar_date >= ?
      AND NOT EXISTS (SELECT 1 FROM chat_mod_hidden h WHERE h.room=? AND h.message=m.id)
    ORDER BY m.created_at ASC
    LIMIT 300
  `).all(placeId, historyFrom, chatRooms.outz(placeId).key) as any[];
  const memberRows = sqlite.prepare(`
    SELECT DISTINCT c.user_id AS userId, u.username, u.display_name AS displayName, u.photo_url AS photoUrl, u.avatar_choice AS avatarChoice
    FROM outz_checkins c JOIN users u ON u.id = c.user_id
    WHERE c.place_id = ? AND c.is_active = 1 AND c.is_anonymous = 0 AND c.expires_at > ?
    ORDER BY c.created_at ASC
  `).all(placeId, new Date().toISOString()) as any[];
  const allowed = (row: any) => row.userId === viewerUserId || !storage.isMemberInteractionBlocked(viewerUserId, row.userId);
  return {
    messages: rows.filter(allowed).map(row => row.isAnonymous && row.userId !== viewerUserId
      ? { id: row.id, body: row.body, createdAt: row.createdAt, userId: 0, username: outzChatAlias(placeId, row.userId),
          displayName: outzChatAlias(placeId, row.userId), photoUrl: null, avatarChoice: null, isAnonymous: true, isMine: false }
      : { ...row, isAnonymous: Boolean(row.isAnonymous), isMine: row.userId === viewerUserId }),
    members: memberRows.filter(row=>allowed(row) && chatRestriction(sqlite,chatRooms.outz(placeId),row.userId)!=="remove"),
    expiresAt: access.closesAt,
    chatOpen: true,
  };
}

/** Stable within one destination's room, unlinkable across rooms: "Anon 4F2". */
export function outzChatAlias(placeId: string, userId: number) {
  const salt = process.env.SESSION_SECRET || "zaylist-outz-alias";
  return "Anon " + createHash("sha256").update(salt + ":" + placeId + ":" + userId).digest("hex").slice(0, 3).toUpperCase();
}

export function postOutzChatMessage(placeId: string, calendarDate: string, userId: number, body: string) {
  const dates = getOutzChatDatesForUser(placeId, userId);
  const access = riverBratsChatAccessFromDates(dates);
  if (!access.open) throw new Error("Active check-in required");
  if (chatRestriction(sqlite,chatRooms.outz(placeId),userId)) throw new Error("You cannot post in this chat.");
  const stampDate = dates.includes(calendarDate) ? calendarDate : dates[0] || pacificTodayDate();
  const createdAt = new Date().toISOString();
  // A message is anonymous when the sender's check-in for that day is anonymous. Saved per message,
  // so a later named check-in never relabels what was said anonymously.
  const anonymous = (sqlite.prepare(`SELECT is_anonymous AS a FROM outz_checkins
    WHERE place_id = ? AND user_id = ? AND calendar_date = ? AND is_active = 1`).get(placeId, userId, stampDate) as { a: number } | undefined)?.a ? 1 : 0;
  const result = sqlite.prepare(`
    INSERT INTO outz_chat_messages (place_id, calendar_date, user_id, body, created_at, is_anonymous)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(placeId, stampDate, userId, body, createdAt, anonymous);
  recordChatActivity(sqlite,chatRooms.outz(placeId),userId);
  return { id: Number(result.lastInsertRowid), body, createdAt, isMine: true, isAnonymous: Boolean(anonymous), alias: anonymous ? outzChatAlias(placeId, userId) : null };
}

export function getOutzChatPushRecipients(placeId: string, senderId: number): number[] {
  expireOutzCheckins();
  const rows = sqlite.prepare(`
    SELECT DISTINCT user_id AS userId FROM outz_checkins
    WHERE place_id = ? AND user_id != ? AND is_active = 1 AND expires_at > ?
  `).all(placeId, senderId, new Date().toISOString()) as Array<{ userId: number }>;
  const room = chatRooms.outz(placeId);
  return rows.map(row => row.userId).filter(id=>chatRestriction(sqlite,room,id)!=="remove" && !storage.isMemberInteractionBlocked(senderId,id));
}

export function purgeExpiredOutzChatMessages() {
  const cutoff = new Date(Date.now() - 21 * 86_400_000).toISOString().slice(0, 10);
  sqlite.prepare("DELETE FROM outz_chat_messages WHERE calendar_date < ?").run(cutoff);
}

export function getOutzPlaceRating(placeId: string, viewerUserId?: number) {
  const summary = sqlite.prepare(`
    SELECT COUNT(*) AS count, AVG(rating) AS average FROM outz_place_ratings WHERE place_id = ?
  `).get(placeId) as { count: number; average: number | null };
  const mine = viewerUserId == null ? null : sqlite.prepare(`
    SELECT rating FROM outz_place_ratings WHERE place_id = ? AND user_id = ?
  `).get(placeId, viewerUserId) as { rating: number } | undefined;
  return { count: Number(summary.count || 0), average: summary.average == null ? null : Number(summary.average), mine: mine?.rating ?? null };
}

export function upsertOutzPlaceRating(placeId: string, userId: number, rating: number) {
  sqlite.prepare(`
    INSERT INTO outz_place_ratings (place_id, user_id, rating, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(place_id, user_id) DO UPDATE SET rating = excluded.rating, updated_at = excluded.updated_at
  `).run(placeId, userId, rating, new Date().toISOString());
  return getOutzPlaceRating(placeId, userId);
}

/** Missed connections are anonymous on every surface (board, wall, feed); only the poster sees their own name. */
export function anonymizeMissedConnection<T extends { postKind: string; userId?: number }>(row: T, viewerUserId?: number): T {
  if (row.postKind !== MISSED_CONNECTION_KIND || (viewerUserId != null && row.userId === viewerUserId)) return row;
  // Do not inherit account fields when a new join adds an avatar or another identifier.
  const {id, placeId, postKind, body, tripDate, createdAt, updatedAt} = row as T & Record<string,unknown>;
  return { id, placeId, postKind, body, tripDate, createdAt, updatedAt,
    username: "anonymous", displayName: "Anonymous" } as unknown as T;
}

/**
 * Names only for signed-in members (Dec 14): "only be seen by the people you want to be found by".
 * Signed-out readers still see the plan, never who posted or commented. Blocks already apply
 * to every signed-in viewer below.
 */
function withoutAuthor<T extends Record<string, unknown>>(row: T): T {
  // Missed connections are already anonymous everywhere; keep their label.
  if (row.postKind === MISSED_CONNECTION_KIND) return row;
  return { ...row, userId: 0, username: "member", displayName: "Zaylist member", photoUrl: null, avatarChoice: null, masked: true } as T;
}

export function getOutzWallPostKind(id: number): string | undefined {
  return (sqlite.prepare("SELECT post_kind AS postKind FROM outz_wall_posts WHERE id = ?").get(id) as { postKind: string } | undefined)?.postKind;
}

function readBuddyPlan(postKind: string, stored: string|null): BuddyPlan|null {
  if (!stored) return null;
  try {
    const parsed = JSON.parse(stored);
    return validBuddyPlan(postKind,parsed) ? parsed : null;
  } catch { return null; }
}

function storeBuddyPlan(plan?: BuddyPlan|null) {
  if (!plan || (!plan.whoFor.trim() && !plan.goals.length)) return null;
  return JSON.stringify({whoFor:plan.whoFor.trim(),goals:plan.goals});
}

export function getOutzWallPosts(placeId: string, viewerUserId?: number, focusId?: number, preference?: BuddyPreference) {
  const posts = sqlite.prepare(`
    SELECT p.id, p.place_id AS placeId, p.user_id AS userId, p.post_kind AS postKind, p.buddy_preference AS buddyPreference, p.buddy_plan AS buddyPlan, p.body,
           p.trip_date AS tripDate, p.created_at AS createdAt, p.updated_at AS updatedAt, u.username, u.display_name AS displayName,
           u.photo_url AS photoUrl, u.avatar_choice AS avatarChoice
    FROM outz_wall_posts p JOIN users u ON u.id = p.user_id
    WHERE p.place_id = ? AND ${PUBLIC_OUTZ_WALL_POST} AND ${readableOutzMizzed} AND u.username NOT IN (${[...DEMO_USERNAMES].map(() => "?").join(",")})
      AND (? IS NULL OR (p.buddy_preference = ? AND datetime(p.created_at) >= datetime('now','-30 days')
        AND (p.trip_date IS NULL OR p.trip_date >= ?)))
    ORDER BY (p.id = ?) DESC, p.created_at DESC LIMIT 80
  `).all(placeId, ...DEMO_USERNAMES, preference ?? null, preference ?? null, pacificTodayDate(), focusId ?? null) as any[];
  const allowed = (row: any) => viewerUserId == null || row.userId === viewerUserId || !storage.isMemberInteractionBlocked(viewerUserId, row.userId);
  const visiblePosts = posts.filter(allowed);
  const postIds = visiblePosts.filter(p=>p.postKind!==MISSED_CONNECTION_KIND).map(post => Number(post.id));
  const comments = postIds.length ? sqlite.prepare(`
    SELECT c.id, c.post_id AS postId, c.user_id AS userId, c.body, c.created_at AS createdAt,
           u.username, u.display_name AS displayName
    FROM outz_wall_comments c JOIN users u ON u.id = c.user_id
    WHERE c.post_id IN (${postIds.map(() => "?").join(",")}) ORDER BY c.created_at ASC
  `).all(...postIds) as any[] : [];
  const commentsByPost = new Map<number, any[]>();
  for (const comment of comments.filter(allowed)) {
    const list = commentsByPost.get(Number(comment.postId)) ?? [];
    list.push(viewerUserId == null ? { ...withoutAuthor(comment), isMine: false } : { ...comment, isMine: comment.userId === viewerUserId });
    commentsByPost.set(Number(comment.postId), list);
  }
  return visiblePosts.map(post => {
    const row = { ...anonymizeMissedConnection(post, viewerUserId), ...(post.postKind===MISSED_CONNECTION_KIND ? wallConnection(sqlite, post.id) : undefined), buddyPlan: readBuddyPlan(post.postKind,post.buddyPlan), isMine: post.userId === viewerUserId, comments: commentsByPost.get(Number(post.id)) ?? [] };
    return viewerUserId == null ? withoutAuthor(row) : row;
  });
}

/** The Outzide board: only Trip Buddy and Carpool wall posts, across every place. */
export const OUTZ_BOARD_KINDS = [...BUDDY_KINDS, "CARPOOL", "CARPOOL_OFFER", "CARPOOL_REQUEST", "MISSED_CONNECTION"];
/** All active real post metadata; counters/read state must not depend on a paginated feed. */
export function getActiveOutzBoardMetadata(viewerUserId?:number){
 const rows=sqlite.prepare(`SELECT p.id,p.place_id placeId,p.user_id userId,p.post_kind postKind,p.buddy_preference buddyPreference,p.created_at createdAt,u.username,u.display_name displayName FROM outz_wall_posts p JOIN users u ON u.id=p.user_id WHERE ${PUBLIC_OUTZ_WALL_POST} AND p.post_kind IN (${OUTZ_BOARD_KINDS.map(()=>'?').join(',')}) AND ${readableOutzMizzed} AND ${activeOutzWindow} AND (p.trip_date IS NULL OR p.trip_date>=?)`).all(...OUTZ_BOARD_KINDS,pacificTodayDate()) as Array<{id:number;placeId:string;userId:number;postKind:string;buddyPreference:BuddyPreference|null;createdAt:string;username:string;displayName:string|null}>;
 return rows.filter(r=>!isDemoAuthor(r)&&(viewerUserId==null||r.userId===viewerUserId||!storage.isMemberInteractionBlocked(viewerUserId,r.userId)));
}
/** Save authorization uses the full active visibility set, never the paginated feed. */
export function canSaveOutzBoardPost(viewerUserId:number,postId:number){
 return getActiveOutzBoardMetadata(viewerUserId).some(post=>post.id===postId);
}
export function getOutzBoardCounts(viewerUserId?:number): OutzCounts {
 const counts=new Map<string,DestinationCounts>();
 for(const p of getActiveOutzBoardMetadata(viewerUserId)){
  const row: DestinationCounts=counts.get(p.placeId)||{placeId:p.placeId,carpool:0,mizzed:0,buddy:0,total:0};
  if(p.postKind==='MISSED_CONNECTION')row.mizzed++;else if(p.postKind.startsWith('CARPOOL'))row.carpool++;else {
   row.buddy++;
   if (isBuddyPreference(p.buddyPreference)) {
    row.preferences ??= {};
    row.preferences[p.buddyPreference] = (row.preferences[p.buddyPreference] ?? 0) + 1;
   }
  }
  row.total++;counts.set(p.placeId,row);
 }
 return {items:[...counts.values()], saved:destinationSaveCounts()};
}
export function getOutzBoardPosts(viewerUserId?: number, mineOnly = false, postId?: number) {
  const today = pacificTodayDate();
  const kinds = OUTZ_BOARD_KINDS.map(() => "?").join(",");
  const demoNames = [...DEMO_USERNAMES];
  const select = `SELECT p.id, p.place_id AS placeId, p.user_id AS userId, p.post_kind AS postKind, p.buddy_preference AS buddyPreference, p.buddy_plan AS buddyPlan, p.body,
           p.trip_date AS tripDate, p.created_at AS createdAt, u.username, u.display_name AS displayName
    FROM outz_wall_posts p JOIN users u ON u.id = p.user_id`;
  const rows = sqlite.prepare(`${select}
    WHERE ${PUBLIC_OUTZ_WALL_POST} AND p.post_kind IN (${kinds}) AND u.username NOT IN (${demoNames.map(() => "?").join(",")})
      AND ${readableOutzMizzed} AND (${activeOutzWindow} OR (p.post_kind='MISSED_CONNECTION' AND p.id=?))
      AND (p.trip_date IS NULL OR p.trip_date >= ?)
      AND (? IS NULL OR p.id = ?)
    ORDER BY p.created_at DESC LIMIT 120
  `).all(...OUTZ_BOARD_KINDS, ...demoNames, postId ?? null, today, postId ?? null, postId ?? null) as any[];
  // Seeded DEMO cards ride below every real post, regardless of age (they are examples, not activity).
  const demos = mineOnly ? [] : sqlite.prepare(`${select}
    WHERE ${PUBLIC_OUTZ_WALL_POST} AND p.post_kind IN (${kinds}) AND u.username IN (${demoNames.map(() => "?").join(",")})
      AND (? IS NULL OR p.id = ?)
    ORDER BY p.created_at ASC LIMIT 40
  `).all(...OUTZ_BOARD_KINDS, ...demoNames, postId ?? null, postId ?? null) as any[];
  return [...rows, ...demos]
    .filter(row => viewerUserId == null || row.userId === viewerUserId || !storage.isMemberInteractionBlocked(viewerUserId, row.userId))
    .filter(row => !mineOnly || row.userId === viewerUserId)
    .map(row => {
      const item = { ...anonymizeMissedConnection(row, viewerUserId), ...(row.postKind===MISSED_CONNECTION_KIND ? wallConnection(sqlite,row.id) : undefined), buddyPlan: readBuddyPlan(row.postKind,row.buddyPlan), isMine: row.userId === viewerUserId, isDemo: isDemoAuthor({ username: row.username, displayName: row.displayName }) };
      return viewerUserId == null && !item.isDemo ? withoutAuthor(item) : item;
    });
}

export function createOutzWallPost(input: { placeId: string; userId: number; postKind: string; body: string; tripDate: string | null; buddyPreference?: BuddyPreference | null; buddyPlan?: BuddyPlan|null }) {
  if (!validBuddyPlan(input.postKind,input.buddyPlan)) throw new Error("Invalid Trail Mate goals");
  if (!validBuddyPreference(input.postKind, input.buddyPreference)) throw new Error("Invalid Buddy preference");
  if (input.postKind === "CARPOOL_REQUEST" && input.body.trim().startsWith(LEGACY_DRAWER_SEAT_REQUEST_PREFIX)) {
    throw new Error("Seat requests are paused in the map drawer. Nothing was posted.");
  }
  return sqlite.transaction(() => {
    const result = sqlite.prepare(`
    INSERT INTO outz_wall_posts (place_id, user_id, post_kind, body, trip_date, buddy_preference, buddy_plan, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(input.placeId, input.userId, input.postKind, input.body, input.tripDate, input.buddyPreference ?? null, storeBuddyPlan(input.buddyPlan), new Date().toISOString());
    const id = Number(result.lastInsertRowid);
    if (input.postKind===MISSED_CONNECTION_KIND) {
      linkOutzMizzed(sqlite,id);
      return {id, ...wallConnection(sqlite,id)};
    }
    return {id};
  })();
}

export function createOutzWallComment(input: { postId: number; userId: number; body: string }) {
  const post = sqlite.prepare(`SELECT p.id FROM outz_wall_posts p WHERE p.id = ? AND p.post_kind!='MISSED_CONNECTION' AND ${PUBLIC_OUTZ_WALL_POST}`).get(input.postId) as { id: number } | undefined;
  if (!post) throw new Error("Post not found");
  const result = sqlite.prepare(`
    INSERT INTO outz_wall_comments (post_id, user_id, body, created_at) VALUES (?, ?, ?, ?)
  `).run(input.postId, input.userId, input.body, new Date().toISOString());
  return { id: Number(result.lastInsertRowid) };
}

export function getOutzWallPostOwner(postId: number): { userId: number; placeId: string } | undefined {
  return sqlite.prepare("SELECT user_id AS userId, place_id AS placeId FROM outz_wall_posts WHERE id = ?")
    .get(postId) as { userId: number; placeId: string } | undefined;
}

/** Match the author in the mutation itself, including when a caller supplies another user's ID. */
export function updateOutzWallPost(id: number, userId: number, body: string, preference?: BuddyPreference | null, plan?: BuddyPlan|null) {
  if (plan !== undefined && !validBuddyPlan(getOutzWallPostKind(id),plan)) return false;
  if (preference !== undefined && !validBuddyPreference(getOutzWallPostKind(id), preference)) return false;
  return sqlite.prepare(`UPDATE outz_wall_posts AS p SET body=?, updated_at=?,
      buddy_preference=CASE WHEN ? THEN ? ELSE buddy_preference END,
      buddy_plan=CASE WHEN ? THEN ? ELSE buddy_plan END
    WHERE id=? AND user_id=? AND ${PUBLIC_OUTZ_WALL_POST}`)
    .run(body, new Date().toISOString(), Number(preference !== undefined), preference ?? null, Number(plan !== undefined), storeBuddyPlan(plan), id, userId).changes > 0;
}

export function deleteOutzWallPost(id: number, userId: number) {
  return sqlite.transaction(() => {
    const owned = sqlite.prepare("SELECT id FROM outz_wall_posts WHERE id=? AND user_id=?").get(id, userId);
    if (!owned) return false;
    sqlite.prepare("DELETE FROM outz_wall_comments WHERE post_id=?").run(id);
    return sqlite.prepare("DELETE FROM outz_wall_posts WHERE id=? AND user_id=?").run(id, userId).changes > 0;
  })();
}

/** Private profile history; check-in identities are not public profile data. */
export function getOutzProfileAdventures(userId: number, viewerUserId?: number, today = pacificTodayDate()) {
  if (userId !== viewerUserId) return undefined;
  const rows = sqlite.prepare(`SELECT id, place_id AS placeId, calendar_date AS calendarDate,
    arrival_hour AS arrivalHour, depart_hour AS departHour
    FROM outz_checkins WHERE user_id = ? AND cancelled_at IS NULL
    ORDER BY calendar_date ASC, arrival_hour ASC`).all(userId) as Array<{
      id: number; placeId: string; calendarDate: string; arrivalHour: number; departHour: number;
    }>;
  return {
    upcoming: rows.filter(row => row.calendarDate >= today),
    previous: rows.filter(row => row.calendarDate < today).reverse(),
  };
}

/** Map summaries reuse the same per-date visibility policy as the check-in cards. */
export function getOutzMapCheckins(viewerUserId?:number){
 expireOutzCheckins();const dates=beachCheckinDateOptions(),first=dates[0],last=dates[dates.length-1];
 const groups=sqlite.prepare(`SELECT DISTINCT place_id AS placeId,calendar_date AS calendarDate FROM outz_checkins WHERE is_active=1 AND calendar_date BETWEEN ? AND ? UNION SELECT DISTINCT beach_id AS placeId,calendar_date AS calendarDate FROM beach_checkins WHERE is_active=1 AND calendar_date BETWEEN ? AND ?`).all(first,last,first,last) as {placeId:string;calendarDate:string}[];
 const places=new Map<string,Map<number,any>>();
 for(const g of groups){const rows=['rooster-rock','sauvie-island'].includes(g.placeId)?storage.getBeachCheckins(g.placeId,g.calendarDate,viewerUserId):getOutzCheckins(g.placeId,g.calendarDate,viewerUserId);const people=places.get(g.placeId)||new Map();
 for(const row of rows){if(!people.has(row.userId))people.set(row.userId,{masked:!!row.masked||!!row.isAnonymous,displayName:row.masked||row.isAnonymous?'Anonymous':row.displayName||row.username,photoUrl:row.masked||row.isAnonymous?null:row.photoUrl});}places.set(g.placeId,people);}
 return [...places].map(([placeId,people])=>({placeId,total:people.size,people:[...people.values()].slice(0,5)}));
}
