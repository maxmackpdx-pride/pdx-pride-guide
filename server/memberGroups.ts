import { leaveTrip, tripAccess } from "./outzTrips";
import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { Express, Request, RequestHandler } from "express";
import { moderateFields, moderationMessage } from "@shared/contentModeration";
import { groupKind, smallGroupLimit, type GroupWorld, type GroupSummary, type GroupHistory } from "@shared/memberGroups";
import { ensureDarkAliases, darkAlias } from "./zaydarkAlias";
import { pacificTodayDate } from "@shared/riverBrats";
import type { InsertModerationRequest } from "@shared/schema";
import { chatRooms, chatRestriction, leaveChatModeration, recordChatActivity, registerChatModeration } from "./chatModeration";
import { hasDarkConsent, sameOrigin } from "./mapSocialRoutes";

type DB = Database.Database;
type Group = { id: string; world: GroupWorld; title: string; founder: number | null; history: GroupHistory };
type Message = { id: number; user_id: number; body: string; displayName: string; createdAt: number };
type Reporting = (entry: InsertModerationRequest) => unknown;

// Independent member-created groups only. No club, event, City or party row can be
// looked up as a founder-owned group. Never assign founder rights from a page role.
function ensureMemberGroups(db: DB) {
  ensureDarkAliases(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS member_chat_groups (
      id TEXT PRIMARY KEY, world TEXT NOT NULL CHECK(world IN ('scenez','zaydark','outz-trip')),
      title TEXT NOT NULL COLLATE NOCASE, founder INTEGER REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS member_group_public_titles ON member_chat_groups(world,title) WHERE world<>'outz-trip';
    CREATE TABLE IF NOT EXISTS member_group_credits (
      id TEXT PRIMARY KEY, creator INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_day TEXT NOT NULL, refunded INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS group_credits_account ON member_group_credits(creator,created_day);
    CREATE TABLE IF NOT EXISTS member_group_people (
      group_id TEXT NOT NULL REFERENCES member_chat_groups(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      last_read_id INTEGER NOT NULL DEFAULT 0, muted INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(group_id,user_id)
    );
    CREATE INDEX IF NOT EXISTS group_people_account ON member_group_people(user_id,group_id);
    CREATE TABLE IF NOT EXISTS member_group_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT, group_id TEXT NOT NULL REFERENCES member_chat_groups(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL,
      created_at INTEGER NOT NULL, request_id TEXT NOT NULL, UNIQUE(user_id,request_id)
    );
    CREATE INDEX IF NOT EXISTS group_message_feed ON member_group_messages(group_id,id);
    CREATE INDEX IF NOT EXISTS group_message_rate ON member_group_messages(user_id,created_at);
    CREATE TABLE IF NOT EXISTS member_group_reports (
      message_id INTEGER NOT NULL REFERENCES member_group_messages(id) ON DELETE CASCADE,
      reporter INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY(message_id,reporter)
    );
  `);
  // Preserve existing groups' published history policy. New groups must
  // choose explicitly. The join boundary is separate from read receipts.
  const has = (table:string, column:string) =>
    (db.prepare("PRAGMA table_info("+table+")").all() as {name:string}[]).some(row=>row.name===column);
  if (!has("member_chat_groups","history"))
    db.exec("ALTER TABLE member_chat_groups ADD COLUMN history TEXT NOT NULL DEFAULT 'all' CHECK(history IN ('all','from_join'))");
  if (!has("member_group_people","joined_after_id"))
    db.exec("ALTER TABLE member_group_people ADD COLUMN joined_after_id INTEGER NOT NULL DEFAULT 0");
  if (!has("member_group_messages","alias"))
    db.exec("ALTER TABLE member_group_messages ADD COLUMN alias TEXT");
}

function credits(db: DB, user: number, day: string) {
  // Shared across both worlds. Small-chat deletion returns this month's slot.
  // All creations count toward the hard yearly limit, including delete/remake.
  const rows = db.prepare("SELECT created_day, refunded FROM member_group_credits WHERE creator=? AND created_day BETWEEN ? AND ?")
    .all(user, day.slice(0,4)+"-01-01", day.slice(0,4)+"-12-31") as {created_day:string;refunded:number}[];
  return {
    monthlyAvailable: !rows.some(row => !row.refunded && row.created_day.startsWith(day.slice(0,7))),
    yearlyRemaining: Math.max(0, 3 - rows.length),
  };
}

const accountReady = (db: DB, id: number) => !!db.prepare(`
  SELECT 1 FROM users WHERE id=? AND status='active' AND COALESCE(shadow_banned,0)=0 AND TRIM(display_name)<>''
`).get(id);
const belongs = (db: DB, id: string, member: number) =>
  !!db.prepare("SELECT 1 FROM member_group_people WHERE group_id=? AND user_id=?").get(id,member);
const count = (db: DB, id: string) =>
  (db.prepare("SELECT COUNT(*) AS n FROM member_group_people WHERE group_id=?").get(id) as {n:number}).n;
function summary(db: DB, group: Group, viewer: number): GroupSummary {
  const joined = belongs(db, group.id, viewer);
  return { id: group.id, title: group.title, history: group.history, members: count(db, group.id), joined, founder: joined && group.founder===viewer };
}

// The Inbox count, timeline, reporting and read receipt use the same visible set.
const visibleMessages = `FROM member_group_messages m JOIN users u ON m.user_id=u.id
  JOIN member_group_people reader ON reader.group_id=m.group_id AND reader.user_id=@viewer
  WHERE m.group_id=@room AND u.status='active' AND TRIM(u.display_name)<>'' AND COALESCE(u.shadow_banned,0)=0
  AND m.id>reader.joined_after_id
  AND NOT EXISTS (SELECT 1 FROM chat_mod_hidden h WHERE h.room='group:'||m.group_id AND h.message=m.id)
  AND NOT EXISTS (SELECT 1 FROM member_blocks b WHERE
    (b.blocker_user_id=@viewer AND b.blocked_user_id=m.user_id) OR
    (b.blocked_user_id=@viewer AND b.blocker_user_id=m.user_id))`;

export function memberGroupInbox(db: DB, req: Request, now = Date.now()) {
  const viewer = req.session.userId;
  if (!viewer || !accountReady(db, viewer)) return [];
  const rows = db.prepare(`SELECT g.id, g.title, g.world, p.last_read_id, p.muted
    FROM member_group_people p JOIN member_chat_groups g ON g.id=p.group_id
    WHERE p.user_id=? AND (g.world IN ('scenez','outz-trip') OR (g.world='zaydark' AND ?=1))
    AND NOT EXISTS (SELECT 1 FROM chat_mod_restrictions r WHERE r.room='group:'||p.group_id
      AND r.member=p.user_id AND r.action='remove')`)
    .all(viewer, Number(hasDarkConsent(req, now) && !!darkAlias(db,viewer))) as (Group & {last_read_id:number;muted:number})[];
  const unread = db.prepare(`SELECT COUNT(*) AS n ${visibleMessages} AND m.id>@last AND m.user_id<>@viewer`);
  return rows.filter(row=>row.world!=="outz-trip" || tripAccess(db,row.id,viewer,now)).map(row => ({
    id: row.id, kind: groupKind(row.world), title: row.title, state: "OPEN",
    opensAt: null, closesAt: null, muted: !!row.muted,
    href: row.world==="outz-trip" ? "/outzide" : row.world === "scenez" ? "/scenez?tab=chats" : "/b?drawer=zaydark&tab=groups",
    unreadCount: (unread.get({viewer, room: row.id, last: row.last_read_id}) as {n:number}).n,
  }));
}

function deleteSmallGroup(db: DB, group: Group, viewer: number) {
  const key = chatRooms.group(group.id).key;
  db.prepare("DELETE FROM chat_mod_votes WHERE tenure IN (SELECT id FROM chat_mod_seats WHERE room=?)").run(key);
  for (const table of ["seats","restrictions","cooldowns","pins","hidden"]) {
    db.prepare("DELETE FROM chat_mod_" + table + " WHERE room=?").run(key);
  }
  db.prepare("UPDATE member_group_credits SET refunded=1 WHERE id=? AND creator=?").run(group.id,viewer);
  // Cascades through memberships, messages and report deduplication keys.
  // The original report snapshot in the moderation queue survives.
  db.prepare("DELETE FROM member_chat_groups WHERE id=? AND founder=?").run(group.id,viewer);
}

function validationError(text:string, max:number) {
  if (!text || text.length > max) return "Use 1 to " + max + " characters.";
  const result = moderateFields({body:text});
  return result.verdict === "ALLOW" ? null : moderationMessage(result.reasons[0]?.category || "OTHER");
}

export function registerMemberGroups(
  app: Express, db: DB, requireAuth: RequestHandler, report: Reporting, now = Date.now,
) {
  ensureMemberGroups(db);
  const path="/api/member-groups/:world";
  const detail=path+"/:id";
  const current = (req:Request) => db.prepare("SELECT * FROM member_chat_groups WHERE world=? AND id=?")
    .get(req.params.world, req.params.id) as Group | undefined;
  const blocked = (a:number,b:number) => !!db.prepare(`SELECT 1 FROM member_blocks WHERE
    (blocker_user_id=? AND blocked_user_id=?) OR (blocker_user_id=? AND blocked_user_id=?)`).get(a,b,b,a);

  app.use(path, (req,res,next) => {
    res.set("Cache-Control","private, no-store").vary("Cookie");
    next();
  }, requireAuth, (req,res,next) => {
    if (req.params.world!=="outz-trip" && req.params.world!=="scenez" && req.params.world!=="zaydark") return res.sendStatus(404);
    if (!accountReady(db, req.session.userId!) || (req.params.world==="zaydark" && !hasDarkConsent(req, now())))
      return res.status(403).json({error:"Enter this world with an active account and display name."});
    if (req.params.world==="zaydark") {
      res.locals.alias = darkAlias(db,req.session.userId!);
      if (!res.locals.alias) return res.status(403).json({error:"Choose your ZayDark alias first."});
    }
    if (req.method!=="GET" && (!sameOrigin(req) || !req.is("application/json"))) return res.sendStatus(403);
    next();
  });

  app.get(path, (req,res) => {
    if(req.params.world==="outz-trip")return res.sendStatus(404);
    const viewer = req.session.userId!;
    const groups = db.prepare(`SELECT * FROM member_chat_groups g WHERE world=?
      AND NOT EXISTS (SELECT 1 FROM chat_mod_restrictions r WHERE r.room='group:'||g.id AND r.member=? AND r.action='remove')
      ORDER BY title`).all(req.params.world,viewer) as Group[];
    res.json({...credits(db,viewer,pacificTodayDate(now())), alias:res.locals.alias, groups: groups.map(group=>summary(db,group,viewer))});
  });

  app.post(path, (req,res) => {
    if(req.params.world==="outz-trip")return res.sendStatus(404);
    const viewer = req.session.userId!;
    const title = typeof req.body?.title==="string" ? req.body.title.trim().replace(/\s+/g," ") : "";
    const error = validationError(title,64);
    if (error) return res.status(400).json({error});
    const history = req.body?.history;
    if (history !== "all" && history !== "from_join")
      return res.status(400).json({error:"Choose what new members can read."});
    const created = db.transaction(()=>{
      const day = pacificTodayDate(now());
      const budget = credits(db,viewer,day);
      if (!budget.yearlyRemaining) return {error:"You’ve used this year’s three creations."};
      if (!budget.monthlyAvailable) return {error:"You’ve already started a group this month."};
      const group:Group = { id: randomUUID(), world:req.params.world as GroupWorld, title, history, founder:viewer };
      if (!db.prepare("INSERT INTO member_chat_groups(id,world,title,founder,history) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING")
        .run(group.id,group.world,title,viewer,history).changes) return {error:"This group name is already taken."};
      db.prepare("INSERT INTO member_group_credits(id,creator,created_day) VALUES(?,?,?)").run(group.id,viewer,day);
      db.prepare("INSERT INTO member_group_people(group_id,user_id) VALUES(?,?)").run(group.id,viewer);
      return summary(db,group,viewer);
    }).immediate();
    res.status("error" in created ? 409 : 201).json(created);
  });

  app.use(detail, (req,res,next) => {
    const viewer = req.session.userId!;
    const group = current(req);
    if (group?.world==="outz-trip" && !tripAccess(db,group.id,viewer,now())) return res.sendStatus(404);
    if (!group || chatRestriction(db,chatRooms.group(group.id),viewer)==="remove")
      return res.status(404).json({error:"This group isn’t available."});
    if (!(req.method==="POST" && req.path==="/join") && !belongs(db,group.id,viewer))
      return res.status(403).json({error:"Join this chat first."});
    next();
  });
  registerChatModeration(app,db,detail,[],req=>{
    const group = current(req);
    return group ? {room:chatRooms.group(group.id), blocked,
      alias: group.world==="zaydark" ? id=>darkAlias(db,id) : undefined,
      visible: id=>!!db.prepare(`SELECT 1 ${visibleMessages} AND m.id=@id`)
        .get({viewer:req.session.userId!,room:group.id,id}),
      member:id=>belongs(db,group.id,id) && accountReady(db,id)} : null;
  });

  app.post(detail+"/join", (req,res) => {
    if(req.params.world==="outz-trip")return res.sendStatus(404);
    const viewer = req.session.userId!;
    const group = current(req)!;
    db.prepare(`INSERT OR IGNORE INTO member_group_people(group_id,user_id,last_read_id,joined_after_id)
      SELECT @room,@viewer,COALESCE(MAX(id),0),
        CASE WHEN @history='from_join' THEN COALESCE(MAX(id),0) ELSE 0 END
      FROM member_group_messages WHERE group_id=@room`).run({room:group.id,viewer,history:group.history});
    res.json(summary(db,group,viewer));
  });

  app.get(detail, (req,res) => {
    const group = current(req)!;
    const viewer = req.session.userId!;
    const messages = db.prepare(`SELECT m.id,m.body,m.user_id,m.created_at AS createdAt,
      CASE WHEN @dark=1 THEN COALESCE(m.alias,'Former member') ELSE u.display_name END AS displayName
      ${visibleMessages} ORDER BY m.id DESC LIMIT 100`).all({viewer,room:group.id,dark:Number(group.world==="zaydark")}) as Message[];
    const prefs = db.prepare("SELECT muted FROM member_group_people WHERE group_id=? AND user_id=?")
      .get(group.id,viewer) as {muted:number};
    res.json({...summary(db,group,viewer),alias:res.locals.alias,muted:!!prefs.muted,
      messages:messages.reverse().map(({user_id,...m})=>({...m,isMine:user_id===viewer}))});
  });

  app.post(detail+"/messages", (req,res) => {
    const group = current(req)!;
    const viewer = req.session.userId!;
    const room = chatRooms.group(group.id);
    if (chatRestriction(db,room,viewer)) return res.status(403).json({error:"You can’t post in this chat."});
    const body = typeof req.body?.body==="string" ? req.body.body.trim() : "";
    const error = validationError(body,500);
    if (error) return res.status(400).json({error});
    const key = req.body?.requestId;
    if (typeof key!=="string" || !/^[\w-]{16,80}$/.test(key)) return res.status(400).json({error:"Invalid message ID."});
    const recent = db.prepare("SELECT COUNT(*) AS n FROM member_group_messages WHERE user_id=? AND created_at>?")
      .get(viewer,now()-60000) as {n:number};
    if (recent.n>=20) return res.status(429).json({error:"Please wait before sending another message."});
    const inserted = db.prepare(`INSERT INTO member_group_messages(group_id,user_id,body,created_at,request_id,alias)
      VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,request_id) DO NOTHING`).run(group.id,viewer,body,now(),key,res.locals.alias ?? null);
    if (inserted.changes) recordChatActivity(db,room,viewer,now());
    res.json({ok:true});
  });

  app.put(detail+"/read", (req,res) => {
    const viewer=req.session.userId!;
    const last=req.body?.lastReadId;
    if (!Number.isSafeInteger(last) || !db.prepare(`SELECT m.id ${visibleMessages} AND m.id=@last`)
      .get({viewer,room:req.params.id,last})) return res.sendStatus(400);
    db.prepare("UPDATE member_group_people SET last_read_id=MAX(last_read_id,?) WHERE group_id=? AND user_id=?")
      .run(last,req.params.id,viewer);
    res.sendStatus(204);
  });

  app.patch(detail+"/membership", (req,res) => {
    if (typeof req.body?.muted!=="boolean") return res.sendStatus(400);
    db.prepare("UPDATE member_group_people SET muted=? WHERE group_id=? AND user_id=?")
      .run(Number(req.body.muted),req.params.id,req.session.userId!);
    res.sendStatus(204);
  });

  app.post(detail+"/report", (req,res) => {
    const group=current(req)!;
    const viewer=req.session.userId!;
    const id=req.body?.message;
    if (!Number.isSafeInteger(id)) return res.sendStatus(400);
    const row = db.prepare(`SELECT m.body,u.username ${visibleMessages} AND m.id=@id AND m.user_id<>@viewer`)
      .get({viewer,room:group.id,id}) as {body:string;username:string} | undefined;
    if (!row) return res.sendStatus(404);
    const sender = db.prepare("SELECT display_name,email FROM users WHERE id=?").get(viewer) as {display_name:string;email:string};
    db.transaction(()=>{
      if (!db.prepare("INSERT OR IGNORE INTO member_group_reports VALUES(?,?)").run(id,viewer).changes) return;
      report({ type:"ACCOUNT_REPORT", eventId:0, eventTitle:"@"+row.username, requesterName:sender.display_name,
        requesterEmail:sender.email, proof:[group.world+" group "+group.id+" · "+group.title, "Message "+id+" from @"+row.username, row.body].join("\n") });
    }).immediate();
    res.sendStatus(204);
  });

  // The UI must explicitly confirm which action is intended. Never translate a
  // stale step-down request into a destructive delete when membership changes.
  app.post(detail+"/exit", (req,res) => {
    const viewer = req.session.userId!;
    const action = req.body?.action;
    const result = db.transaction(()=>{
      const group = current(req)!;
      if (group.founder===viewer) {
        if (action==="delete") {
          if (count(db,group.id)>smallGroupLimit) return 409;
          deleteSmallGroup(db,group,viewer);
          return 204;
        }
        if (action!=="step-down") return 403;
        db.prepare("UPDATE member_chat_groups SET founder=NULL WHERE id=? AND founder=?").run(group.id,viewer);
      } else if (action!=="leave") return 403;
      leaveChatModeration(db,chatRooms.group(group.id),viewer);
      if (group.world==="outz-trip") leaveTrip(db,group.id,viewer,now());
      else db.prepare("DELETE FROM member_group_people WHERE group_id=? AND user_id=?").run(group.id,viewer);
      return 204;
    }).immediate();
    if (result===409) return res.status(409).json({error:"Over 15 members. Step down to leave this chat open."});
    if (result===403) return res.status(403).json({error:"That action is unavailable."});
    res.sendStatus(204);
  });
}
