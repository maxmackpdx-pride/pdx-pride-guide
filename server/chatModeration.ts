import type Database from "better-sqlite3";
import type { Express, Request, RequestHandler, Response } from "express";
import { addCalendarDays, pacificTodayDate } from "@shared/riverBrats";

type DB = Database.Database;
const DAY = 86_400_000;
const VOTE_WINDOW = 36 * 3_600_000;
const COOLDOWN = 30 * DAY;
const CITY = "city";
const prepared = new WeakSet<DB>();

// These are independent of parent community, event, attendance and platform roles.
// An opaque tenure id prevents old ballots from following a moderator into a new term.
export function ensureChatModeration(db: DB) {
  if (prepared.has(db)) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS chat_mod_seats (
      id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL, member INTEGER NOT NULL,
      expires INTEGER NOT NULL, UNIQUE(room, member));
    CREATE TABLE IF NOT EXISTS chat_mod_votes (
      tenure INTEGER NOT NULL REFERENCES chat_mod_seats(id) ON DELETE CASCADE,
      voter INTEGER NOT NULL, voted INTEGER NOT NULL, PRIMARY KEY(tenure, voter));
    CREATE TABLE IF NOT EXISTS chat_mod_cooldowns (
      room TEXT NOT NULL, member INTEGER NOT NULL, until_ms INTEGER NOT NULL, PRIMARY KEY(room,member));
    CREATE TABLE IF NOT EXISTS chat_mod_restrictions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL, member INTEGER NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('mute','remove')), UNIQUE(room,member));
    CREATE TABLE IF NOT EXISTS chat_mod_pins (room TEXT PRIMARY KEY, message INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS chat_mod_hidden (room TEXT NOT NULL, message INTEGER NOT NULL, PRIMARY KEY(room,message));
  `);
  prepared.add(db);
}

type Room = {
  key: string;
  table: string;
  where: string;
  args: (string | number)[];
};
// Only the following adapters can supply SQL. Clients never supply a table or room key.
export const chatRooms = {
  city: (): Room => ({ key: CITY, table: "zaydark_city_messages", where: "1", args: [] }),
  group: (id: string): Room => ({ key: "group:" + id, table: "member_group_messages", where: "group_id=?", args: [id] }),
  event: (id: number): Room => ({ key: "event:" + id, table: "event_chat_messages", where: "event_id=?", args: [id] }),
  community: (id: string): Room => ({ key: "community:" + id, table: "community_chat_messages", where: "community_id=?", args: [id] }),
  staff: (kind: string, id: number, room: string): Room => ({
    key: ["staff",kind,id,room].join(":"), table: "roster_chat_messages", where: "kind=? AND ref=? AND room=?", args: [kind,id,room],
  }),
  beach: (id: string): Room => ({
    key: "beach:" + id, table: "beach_chat_messages", where: "beach_id=? AND calendar_date>=?",
    args: [id, addCalendarDays(pacificTodayDate(), -14)],
  }),
  outz: (id: string): Room => ({
    key: "outz:" + id, table: "outz_chat_messages", where: "place_id=? AND calendar_date>=?",
    args: [id, new Date(Date.now() - 14 * DAY).toISOString().slice(0, 10)],
  }),
};

function outzAnonymousColumn(db: DB) {
  try {
    return (db.prepare("PRAGMA table_info(outz_chat_messages)").all() as Array<{name:string}>).some(c => c.name === "is_anonymous");
  } catch {
    return false;
  }
}

/** True while the member holds an unexpired mod seat in this room. */
export function holdsChatModSeat(db: DB, room: Room, member: number, now = Date.now()) {
  try {
    return Boolean(db.prepare("SELECT 1 FROM chat_mod_seats WHERE room=? AND member=? AND expires>?").get(room.key,member,now));
  } catch {
    return false;
  }
}

export function chatRestriction(db: DB, room: Room, viewer: number) {
  const row = db.prepare("SELECT action FROM chat_mod_restrictions WHERE room=? AND member=?")
    .get(room.key, viewer) as {action: "mute" | "remove"} | undefined;
  return row?.action;
}

// One calendar month, clamped to month end. No activity credit for polling or opening a stream.
function nextMonth(now: number) {
  const then = new Date(now);
  const day = then.getUTCDate();
  then.setUTCMonth(then.getUTCMonth() + 2, 0);
  then.setUTCDate(Math.min(day, then.getUTCDate()));
  return then.getTime();
}
export function recordChatActivity(db: DB, room: Room, id: number, now = Date.now()) {
  db.prepare("UPDATE chat_mod_seats SET expires=? WHERE room=? AND member=? AND expires>?")
    .run(nextMonth(now), room.key, id, now);
}

export function isActiveCityModerator(db: DB, userId: number, now = Date.now()) {
  ensureChatModeration(db);
  return Boolean(db.prepare("SELECT 1 FROM chat_mod_seats WHERE room=? AND member=? AND expires>?").get(CITY,userId,now));
}

type Access = {
  room: Room;
  // Called again for every mutation. A seat never grants access to the room itself.
  member: (id: number) => boolean;
  blocked: (first: number, second: number) => boolean;
};
type Seat = { id:number; member:number; expires:number };

function vacateSeat(db: DB, key: string, seat: Seat, lapseOrImpeachment?: number) {
  db.prepare("DELETE FROM chat_mod_votes WHERE tenure=?").run(seat.id);
  db.prepare("DELETE FROM chat_mod_seats WHERE room=? AND id=?").run(key,seat.id);
  if (lapseOrImpeachment !== undefined) {
    db.prepare("INSERT OR REPLACE INTO chat_mod_cooldowns VALUES(?,?,?)")
      .run(key,seat.member,lapseOrImpeachment+COOLDOWN);
  }
}

// Called in the same transaction as a voluntary leave. Rejoining must not
// turn a pending inactivity lapse into a free claim.
export function leaveChatModeration(db: DB, room: Room, viewer: number, now = Date.now()) {
  const seat = db.prepare("SELECT id,member,expires FROM chat_mod_seats WHERE room=? AND member=?")
    .get(room.key,viewer) as Seat | undefined;
  if (seat) vacateSeat(db,room.key,seat,seat.expires<=now ? seat.expires : undefined);
  db.prepare("DELETE FROM chat_mod_votes WHERE voter=? AND tenure IN (SELECT id FROM chat_mod_seats WHERE room=?)")
    .run(viewer,room.key);
}

type Command = { action?:unknown; seat?:unknown; message?:unknown; restriction?:unknown };
class Refused extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
function positiveInteger(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) throw new Refused(400, "Choose an item in this chat.");
  return value;
}

export function moderateChat(db: DB, access: Access, viewer: number, command?: Command, now = Date.now()) {
  ensureChatModeration(db);
  const {room, blocked, member} = access;
  const key = room.key;
  const limit = key === CITY ? 4 : 2;
  const profile = (id: number) => db.prepare("SELECT username,display_name,status,shadow_banned FROM users WHERE id=?").get(id) as {
    display_name?: string; username?: string; status: string; shadow_banned?: number;
  } | undefined;
  const allowed = (id:number) => {
    const account = profile(id);
    return account?.status === "active" && !account.shadow_banned && chatRestriction(db,room,id) !== "remove" && member(id);
  };
  const display = (id: number) => {
    if (id === viewer) return "You";
    const user = profile(id);
    if (!user || blocked(viewer,id) || user.shadow_banned || user.status !== "active") return "Member";
    if (room.table === "beach_chat_messages" && db.prepare(
      "SELECT 1 FROM beach_chat_messages WHERE beach_id=? AND user_id=? AND is_anonymous=1 LIMIT 1")
      .get(room.args[0],id)) return "Anonymous";
    // Anonymous Outzide check-ins chat under a room-only alias (Dec 14). Older databases may not
    // have the column yet, so check before asking.
    if (room.table === "outz_chat_messages" && outzAnonymousColumn(db) && db.prepare(
      "SELECT 1 FROM outz_chat_messages WHERE place_id=? AND user_id=? AND is_anonymous=1 LIMIT 1")
      .get(room.args[0],id)) return "Anonymous";
    // Never reveal the owner of an anonymous message via the mute/restore list.
    if (room.table === "event_chat_messages" && db.prepare(
      `SELECT 1 FROM attendances WHERE event_id=? AND user_id=? AND (is_anonymous=1 OR visibility='anonymous')
       UNION ALL SELECT 1 FROM event_chat_messages WHERE event_id=? AND user_id=? AND (identity_recorded=0 OR is_anonymous=1) LIMIT 1`)
      .get(room.args[0],id,room.args[0],id)) return "Anonymous";
    return user.display_name || user.username || "Member";
  };
  const message = (id: number) => {
    const row = db.prepare(`SELECT m.id,m.user_id AS author,m.body FROM ${room.table} m
      WHERE m.id=? AND ${room.where}
      AND NOT EXISTS (SELECT 1 FROM chat_mod_hidden h WHERE h.room=? AND h.message=m.id)`)
      .get(id,...room.args,key) as {id:number; author:number; body:string} | undefined;
    if (!row || (row.author !== viewer && blocked(viewer,row.author))) return;
    const user = profile(row.author);
    if (user?.status !== "active" || ((key === CITY || room.table === "member_group_messages")
        && (!user.display_name?.trim() || (user.shadow_banned && row.author !== viewer)))) return;
    return row;
  };
  const seats = () => db.prepare("SELECT id,member,expires FROM chat_mod_seats WHERE room=? ORDER BY id").all(key) as Seat[];
  function eligibleVotes(tenure:number) {
    const rows = db.prepare("SELECT voter FROM chat_mod_votes WHERE tenure=?").all(tenure) as {voter:number}[];
    return rows.filter(v=>allowed(v.voter));
  }
  const transaction = db.transaction(() => {
    if (!allowed(viewer)) throw new Refused(403, "This chat is unavailable.");
    const muted = chatRestriction(db,room,viewer) === "mute";
    for (const seat of seats()) {
      if (seat.expires <= now) vacateSeat(db,key,seat, seat.expires);
      else if (!allowed(seat.member)) vacateSeat(db,key,seat);
      else db.prepare("DELETE FROM chat_mod_votes WHERE tenure=? AND voted<?").run(seat.id,now-VOTE_WINDOW);
    }
    const cooldown = (db.prepare("SELECT until_ms FROM chat_mod_cooldowns WHERE room=? AND member=? AND until_ms>?")
      .get(key,viewer,now) as {until_ms:number} | undefined)?.until_ms ?? null;
    if (command) {
      const current = seats();
      const own = current.find(s=>s.member===viewer);
      const { action } = command;
      if (action === "claim") {
        if (muted || cooldown) throw new Refused(403,"You cannot claim a spot yet.");
        if (own || current.length >= limit) throw new Refused(409,"That spot is unavailable.");
        db.prepare("INSERT INTO chat_mod_seats(room,member,expires) VALUES(?,?,?)").run(key,viewer,nextMonth(now));
      } else if (action === "vote") {
        const id = positiveInteger(command.seat);
        const target = current.find(s=>s.id===id);
        if (!target || target.member === viewer) throw new Refused(409,"Select another current moderator.");
        db.prepare("INSERT OR IGNORE INTO chat_mod_votes(tenure,voter,voted) VALUES(?,?,?)").run(id,viewer,now);
        if (eligibleVotes(id).length >= 4) vacateSeat(db,key,target,now);
      } else {
        if (!own) throw new Refused(403,"Only moderators of this chat can do that.");
        if (action === "restore") {
          const result = db.prepare("DELETE FROM chat_mod_restrictions WHERE room=? AND id=?").run(key,positiveInteger(command.restriction));
          if (!result.changes) throw new Refused(404,"Restriction no longer active.");
        } else if (action === "unpin") {
          const id = positiveInteger(command.message);
          if (!message(id) || !db.prepare("DELETE FROM chat_mod_pins WHERE room=? AND message=?").run(key,id).changes)
            throw new Refused(409,"That message is no longer pinned.");
        } else {
          const id = positiveInteger(command.message);
          const row = message(id);
          if (!row) throw new Refused(404,"Message unavailable in this chat.");
          if (action === "delete") {
            db.prepare("INSERT INTO chat_mod_hidden VALUES(?,?)").run(key,id);
            db.prepare("DELETE FROM chat_mod_pins WHERE room=? AND message=?").run(key,id);
          } else if (action === "pin") {
            const changed = db.prepare(`INSERT INTO chat_mod_pins VALUES(?,?)
              ON CONFLICT(room) DO UPDATE SET message=excluded.message WHERE message<>excluded.message`).run(key,id);
            if (!changed.changes) throw new Refused(409,"That message is already pinned.");
          } else if (action === "mute" || action === "remove") {
            if (current.some(s=>s.member===row.author)) throw new Refused(409,"Use the member vote to remove a moderator.");
            const changed = db.prepare(`INSERT INTO chat_mod_restrictions(room,member,action) VALUES(?,?,?)
              ON CONFLICT(room,member) DO UPDATE SET action=excluded.action
                WHERE action='mute' AND excluded.action='remove'`).run(key,row.author,action);
            if (!changed.changes) throw new Refused(409,"This sender is already restricted. Restore access first.");
          } else throw new Refused(400,"Unknown chat action.");
        }
        recordChatActivity(db,room,viewer,now);
      }
    }
    const active = seats();
    const moderator = active.some(s=>s.member===viewer);
    const pin = db.prepare("SELECT message FROM chat_mod_pins WHERE room=?").get(key) as {message:number} | undefined;
    const pinned = pin && message(pin.message);
    const restricted = moderator ? db.prepare("SELECT id,member,action FROM chat_mod_restrictions WHERE room=?").all(key) as {
      id:number;member:number;action:string;
    }[] : [];
    return {
      limit, muted, moderator, cooldown,
      pinned: pinned ? { id: pinned.id, body: pinned.body } : null,
      restrictions: restricted.map(r=>({id:r.id,name:display(r.member),action:r.action})),
      seats:active.map(s=>{
        const votes = eligibleVotes(s.id);
        return {id:s.id, name:display(s.member), mine:s.member===viewer,
          votes:votes.length, voted:votes.some(v=>v.voter===viewer)};
      }),
    };
  });
  return transaction.immediate();
}

export function registerChatModeration(
  app: Express, db: DB, path: string, guards: RequestHandler[],
  resolve: (req: Request,res: Response) => Access | null | Promise<Access | null>,
) {
  ensureChatModeration(db);
  const handler: RequestHandler = async (req,res) => {
    res.set("Cache-Control","private, no-store");
    const post = req.method === "POST";
    if (post && (!req.is("application/json") || req.get("Sec-Fetch-Site") === "cross-site" || !req.body?.action)) {
      return res.status(400).json({error:"Choose a chat action."});
    }
    const access = await resolve(req,res);
    if (!access || !req.session.userId) return res.sendStatus(403);
    try {
      res.json(moderateChat(db,access,req.session.userId,post ? req.body : undefined));
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      res.status(e.status).json({error:e.message});
    }
  };
  app.get(path+"/moderation", ...guards, handler);
  app.post(path+"/moderation", ...guards, handler);
}
