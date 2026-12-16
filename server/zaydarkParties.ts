import { findLocationArea } from "@shared/locationDisclosure";
import { randomUUID } from "node:crypto";
import type { Express, Request, RequestHandler } from "express";
import type Database from "better-sqlite3";
import { afterzClosesAt } from "@shared/afterzWindow";
import { moderateFields, moderationMessage } from "@shared/contentModeration";
import { parsePacificDateTime } from "@shared/missedConnections";
import { placeMax, placeTypes, validArrivalWindow } from "@shared/partyDoor";
import {
  darkPartyPath as path, darkPartyRules, darkPartyTypes, partyBounds, partyMember,
  type DarkParty, type PartyMember, type PartyDetail,
} from "@shared/zaydarkParties";
import { registerPartyVault } from "./zaydarkPartyVault";
import type { DecisionNotice } from "./decisionInbox";
import { decisionThreadId } from "@shared/decisionInbox";

type DB = Database.Database;
type Room = Omit<PartyDetail, "types" | "unlocksAt"> & { hostId: number; memberKey: string; tags: string; sharedName: string };
const clean = (value: unknown) => typeof value === "string" ? value.trim() : "";
const key = (value: unknown) => typeof value === "string" && /^[\w-]{16,80}$/.test(value);
const date = (s: string) => /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s) ? parsePacificDateTime(s) : null;
const day = 86_400_000;
const halfHour = 1_800_000;

const active = "u.status='active' AND COALESCE(u.shadow_banned,0)=0 AND TRIM(u.display_name)<>''";
const visible = `${active} AND NOT EXISTS (SELECT 1 FROM member_blocks
  WHERE (blocker_user_id=@user AND blocked_user_id=u.id) OR (blocked_user_id=@user AND blocker_user_id=u.id))`;
const seatCount = "(SELECT COUNT(*) FROM zd_party_members WHERE party_id=p.id AND role='guest')";
const query = `SELECT p.id,p.host_id AS hostId,p.host_name AS hostName,p.title,p.starts_at AS startsAt,
    p.closes_at AS closesAt,CASE WHEN p.host_id=@user THEN 'host' ELSE a.role END AS role,
    CASE WHEN p.host_id=@user THEN p.host_name ELSE a.shared_name END AS sharedName,
    CASE WHEN p.host_id=@user THEN p.id ELSE a.member_key END AS memberKey,
    p.neighborhood, p.place_type AS placeType, p.max_guests AS maxGuests, p.rules, p.tags,
    COALESCE(p.ends_at,p.closes_at) AS endsAt, COALESCE(p.arrive_from,p.starts_at) AS arriveFrom,
    COALESCE(p.arrive_by,p.closes_at) AS arriveBy,p.entry_cutoff AS entryCutoff,
    a.confirmed_at AS confirmedAt,a.arrived_at AS arrivedAt, ${seatCount} AS going
    FROM zd_parties p JOIN users u ON u.id=p.host_id
    LEFT JOIN zd_party_members a ON a.party_id=p.id AND a.user_id=@user
    WHERE p.closes_at>@now AND ${visible}
      AND (p.host_id=@user OR a.role IN ('cohost','cohost-invite','guest','invited','requested','waitlisted'))`;

export function ensureDarkPartyTables(db: DB) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS zd_parties(
      id TEXT PRIMARY KEY, host_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      host_name TEXT NOT NULL,
      title TEXT NOT NULL, starts_at INTEGER NOT NULL, closes_at INTEGER NOT NULL,
      address TEXT NOT NULL, request_key TEXT NOT NULL, UNIQUE(host_id,request_key)
    );
    CREATE INDEX IF NOT EXISTS zd_expiry ON zd_parties(closes_at);
    CREATE TABLE IF NOT EXISTS zd_party_members(
      party_id TEXT NOT NULL REFERENCES zd_parties(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      member_key TEXT NOT NULL UNIQUE, shared_name TEXT,
      role TEXT NOT NULL, PRIMARY KEY(party_id,user_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS zd_one_cohost ON zd_party_members(party_id)
      WHERE role IN ('cohost','cohost-invite');
    CREATE TABLE IF NOT EXISTS zd_party_messages(
      id INTEGER PRIMARY KEY, party_id TEXT NOT NULL REFERENCES zd_parties(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL, created_at INTEGER NOT NULL, request_key TEXT NOT NULL,
      UNIQUE(party_id,user_id,request_key)
    );
    CREATE INDEX IF NOT EXISTS zd_chat_history ON zd_party_messages(party_id,id);
    CREATE TRIGGER IF NOT EXISTS zd_erase_party AFTER DELETE ON zd_parties BEGIN
      DELETE FROM zd_party_messages WHERE party_id=OLD.id;
      DELETE FROM zd_party_members WHERE party_id=OLD.id;
    END;
    CREATE TABLE IF NOT EXISTS zd_party_photos(
      id TEXT PRIMARY KEY, party_id TEXT NOT NULL REFERENCES zd_parties(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL, image BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS zd_media_expiry ON zd_party_photos(expires_at);
    CREATE INDEX IF NOT EXISTS zd_media_room ON zd_party_photos(party_id);
    CREATE TRIGGER IF NOT EXISTS zd_purge_photos AFTER DELETE ON zd_parties BEGIN
      DELETE FROM zd_party_photos WHERE party_id=OLD.id;
    END;
  `);
  // Upgrade open invitations in place. A missing end time keeps the original
  // 6 AM limit. Previously accepted members never have to share a new name.
  function extend(table: string, columns: Record<string,string>) {
    const names = new Set((db.prepare("PRAGMA table_info(" + table + ")").all() as {name:string}[]).map(c=>c.name));
    for (const [name, definition] of Object.entries(columns)) {
      if (!names.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
    }
  }
  extend("zd_parties",{
    place_type: "TEXT NOT NULL DEFAULT 'house'", max_guests: "INTEGER NOT NULL DEFAULT 100",
    neighborhood: "TEXT NOT NULL DEFAULT ''", rules: "TEXT NOT NULL DEFAULT ''", tags: "TEXT NOT NULL DEFAULT '[]'",
    door_notes: "TEXT NOT NULL DEFAULT ''", ends_at:"INTEGER", arrive_from:"INTEGER", arrive_by:"INTEGER", entry_cutoff:"INTEGER",
  });
  // A fresh invitation must never attach a newly consented display name
  // to messages from a previous visit, including after a profile change.
  extend("zd_party_messages",{member_key:"TEXT"});
  extend("zd_party_members",{
    agreed_at:"INTEGER", requested_at:"INTEGER", approved_at:"INTEGER", confirmed_at:"INTEGER", arrived_at:"INTEGER",
  });
}

// Caller is responsible for checking adult consent in the current session.
// Room IDs alone never authorize a location, media item, or message.
export function darkPartyAccess(db:DB, id:string, user:number, now = Date.now()) {
  if (!db.prepare(`SELECT 1 FROM users u WHERE u.id=? AND ${active}`).get(user)) return;
  const row=db.prepare(query+" AND p.id=@id").get({user,id,now}) as Room | undefined;
  if (!row || !partyMember(row.role)) return;
  const {hostId, role, startsAt, closesAt, endsAt, entryCutoff, confirmedAt, arrivedAt, sharedName, memberKey}=row;
  return {hostId,role,startsAt,closesAt,endsAt,entryCutoff,confirmedAt,arrivedAt,sharedName,memberKey};
}

// The Owner Desk receives a snapshot only of the reported message. Saving
// that snapshot with the report keeps it reviewable after the room closes.
export function darkPartyEvidence(db:DB, partyId:string, messageId:number, viewerId:number, now = Date.now()) {
  if (!darkPartyAccess(db,partyId,viewerId,now)) return;
  const row=db.prepare(`SELECT m.user_id AS author,m.body,m.created_at AS sent FROM zd_party_messages m
    JOIN users u ON u.id=m.user_id WHERE m.party_id=@partyId AND m.id=@messageId AND ${visible}`)
    .get({partyId,messageId,user:viewerId}) as {author:number;body:string;sent:number} | undefined;
  if (!row) return;
  return `ZayDark party ${partyId}, message ${messageId}, member ${row.author}, ${new Date(row.sent).toISOString()}\n${row.body}`;
}

function parseParty(body: Record<string,any>, instant: number) {
  const title=clean(body.title), address=clean(body.address), doorNotes=clean(body.doorNotes);
  const neighborhood=findLocationArea(body.neighborhood)?.label, rules=clean(body.rules);
  const placeType=body.placeType, maxGuests=Number(body.maxGuests);
  if (!placeTypes.includes(placeType)) return {error:"Choose Apartment, House or Hotel. Venues belong in Eventz."};
  if (!["number","string"].includes(typeof body.maxGuests) || !Number.isInteger(maxGuests) || maxGuests<1 || maxGuests>placeMax(placeType)) {
    return {error:`Choose a guest cap from 1 to ${placeMax(placeType)}.`};
  }
  const when=clean(body.start), startsAt=date(when);
  if (!startsAt || startsAt<=instant || when>partyBounds(instant).max)
    return {error:"Choose a future Pacific time up to 10 days ahead."};
  const closesAt=afterzClosesAt(startsAt);
  const endsAt=date(clean(body.end)), arriveFrom=date(clean(body.arriveFrom)), arriveBy=date(clean(body.arriveBy));
  const entryCutoff=body.entryCutoff ? date(clean(body.entryCutoff)) : null;
  if (!endsAt || endsAt>closesAt || !arriveFrom || !arriveBy || (body.entryCutoff && !entryCutoff)
    || !validArrivalWindow({startsAt,endsAt,arriveFrom,arriveBy,entryCutoff})) {
    return {error:"Set the arrival window within the party, up to the entry cutoff. End by 6 AM Pacific."};
  }
  if (!title || title.length>80 || address.length>240 || doorNotes.length>500)
    return {error:"Use a title up to 80 characters, address up to 240 and door notes up to 500."};
  if (!neighborhood || !rules || rules.length>600)
    return {error:"Choose a listed area and add house rules up to 600 characters."};
  const types=body.types ?? [];
  if (!Array.isArray(types) || types.length>darkPartyTypes.length || !types.every(tag=>darkPartyTypes.includes(tag))) {
    return {error:"Choose party types from the list."};
  }
  const decision=moderateFields({title,neighborhood,rules});
  if (decision.verdict!=="ALLOW") return {error:moderationMessage(decision.reasons[0]?.category || "OTHER")};
  return {data:{title,address,doorNotes,neighborhood,rules,placeType,maxGuests,startsAt,closesAt,
    endsAt,arriveFrom,arriveBy,entryCutoff,tags:JSON.stringify([...new Set(types)])}};
}

function partyCard(room: Room): DarkParty {
  const {id,title,hostName,role,startsAt,closesAt,endsAt,neighborhood,placeType,maxGuests,going}=room;
  return {id,title,hostName,role,startsAt,closesAt,endsAt,neighborhood:findLocationArea(neighborhood)?.label ?? "",placeType,maxGuests,going,types:JSON.parse(room.tags)};
}

function partyDetail(db:DB, room:Room, user:number, now:number): PartyDetail {
  const {role,id,arriveFrom,arriveBy,entryCutoff,arrivedAt,confirmedAt}=room;
  const unlocksAt=room.startsAt-day;
  const detail:PartyDetail={...partyCard(room),arriveFrom,arriveBy,entryCutoff,arrivedAt,confirmedAt,
    rules:room.rules || darkPartyRules,unlocksAt};
  const manager=role==="host" || role==="cohost";
  if (role==="host" || (partyMember(role) && now>=unlocksAt && now<room.endsAt &&
      (manager || arrivedAt || !entryCutoff || now<entryCutoff))) {
    const location=db.prepare("SELECT address,door_notes AS doorNotes FROM zd_parties WHERE id=?").get(id);
    Object.assign(detail,location);
  }
  if (manager) {
    const rows=db.prepare(`SELECT m.member_key AS key, m.shared_name AS name, m.role, m.arrived_at AS arrivedAt, m.confirmed_at AS confirmedAt
      FROM zd_party_members m JOIN users u ON m.user_id=u.id
      WHERE m.party_id=@id AND m.role NOT IN ('declined','removed') AND ${visible}
      ORDER BY COALESCE(m.approved_at,m.requested_at),m.rowid`).all({id,user}) as PartyMember[];
    detail.members=rows.filter(m=>partyMember(m.role));
    detail.invitations=rows.filter(m=>m.role==="invited" || m.role==="cohost-invite");
    detail.requests=rows.filter(m=>m.role==="requested");
    detail.waitlist=rows.filter(m=>m.role==="waitlisted");
  }
  return detail;
}

function promoteNext(db:DB, room:Room, now:number) {
  if (now >= (room.entryCutoff ?? room.endsAt)) return;
  db.prepare(`UPDATE zd_party_members SET role='guest' WHERE party_id=@id AND member_key=(
    SELECT m.member_key FROM zd_party_members m JOIN users u ON m.user_id=u.id
    WHERE m.party_id=@id AND m.role='waitlisted' AND ${visible} AND m.agreed_at IS NOT NULL
    ORDER BY m.approved_at, m.rowid LIMIT 1
  ) AND (SELECT COUNT(*) FROM zd_party_members WHERE party_id=@id AND role='guest') < @cap`)
    .run({id:room.id,user:room.hostId,cap:room.maxGuests});
}

// Party details are visible only to people selected by a host. No public
// discovery, map dots or addresses in the URL, chat list or push payload.
export function registerDarkParties(
  app: Express, db: DB, eligible: (req: Request) => Promise<boolean>,
  sameOrigin: (req: Request) => boolean, now = Date.now, inbox?: DecisionNotice,
) {
  // ZayDark notices never name the party or the people in it: "Private night" only.
  const notify = (to: number, partyId: string, context: "ZAYDARK_INVITE" | "ZAYDARK_REQUEST" | "ZAYDARK_STATUS", subject: string, body: string) =>
    inbox?.({ to, context, thread: decisionThreadId("zaydark", partyId, to), label: "Private night", subject, body });
  ensureDarkPartyTables(db);
  const expire = db.prepare("DELETE FROM zd_parties WHERE closes_at<=?");
  const purge = db.prepare("DELETE FROM zd_party_photos WHERE expires_at<=?");
  const cleanup = () => { if (db.open) { purge.run(now()); expire.run(now()); } };
  cleanup();
  const timer = setInterval(cleanup, 60_000);
  timer.unref();

  const blocked = (a: number,b: number) => !!db.prepare(`SELECT 1 FROM member_blocks
    WHERE (blocker_user_id=? AND blocked_user_id=?) OR (blocker_user_id=? AND blocked_user_id=?)`).get(a,b,b,a);
  const target = (username: string, host: number, viewer: number) => {
    const user = db.prepare(`SELECT u.id FROM users u WHERE u.username=? COLLATE NOCASE AND ${active}`)
      .get(username.replace(/^@/,"")) as {id:number} | undefined;
    if (user && user.id!==host && user.id!==viewer && !blocked(host,user.id) && !blocked(viewer,user.id)) return user.id;
  };
  // Only the exact name the member agreed to share in this room.
  const consentedName = (req:Request) => {
    const user=req.session.userId!;
    const shareName=clean(req.body?.shareName);
    if (!shareName || req.body.viewerId!==user) return;
    const row=db.prepare("SELECT display_name AS name FROM users WHERE id=?").get(user) as {name:string|null};
    if (row.name?.trim()===shareName) return shareName;
  };
  const isInbox = (req: Request) => req.method==="GET" && req.query.inbox==="1" && req.path==="/";
  app.use(path, async (req,res,next)=>{
    res.set("Cache-Control","private, no-store").vary("Cookie");
    if (req.method !== "GET" && (!sameOrigin(req) || !req.is("application/json"))) return res.sendStatus(403);
    const user=req.session?.userId;
    if (!user || !(await eligible(req)) || !db.prepare(`SELECT 1 FROM users u WHERE u.id=? AND ${active}`).get(user)) {
      if (isInbox(req)) return res.json([]);
      return res.status(403).json({error:"Enter ZayDark with a display name and confirmed adult access."});
    }
    next();
  });
  app.get(path,(req,res)=>{
    const rows=db.prepare(query+" ORDER BY p.starts_at").all({user:req.session.userId,now:now()}) as Room[];
    if (req.query.inbox==="1" && req.query.invites==="1") return res.json(rows.map(
      ({id,startsAt,closesAt,going,role})=>({id,startsAt,closesAt,going,role})));
    if (req.query.inbox==="1") return res.json(rows.filter(p=>partyMember(p.role)).map(
      ({id,startsAt,closesAt})=>({id,startsAt,closesAt})));
    res.json(rows.map(partyCard));
  });
  app.post(path,(req,res)=>{
    const user=req.session.userId!, request=req.body?.requestId;
    if (!key(request)) return res.status(400).json({error:"Missing request ID."});
    const existing=db.prepare("SELECT id FROM zd_parties WHERE host_id=? AND request_key=?").get(user,request);
    if (existing) return res.json(existing);
    const sharedName=consentedName(req);
    if (!sharedName) return res.status(403).json({error:"Confirm which display name you’ll share first."});
    const party=parseParty(req.body,now());
    if (!party.data) return res.status(400).json({error:party.error});
    const cohost=clean(req.body.cohost);
    const other=cohost ? target(cohost,user,user) : undefined;
    if (cohost && !other) return res.status(400).json({error:"That cohost is unavailable. Check the username."});
    const id=randomUUID();
    db.transaction(()=>{
      db.prepare(`INSERT INTO zd_parties(id,host_id,host_name,title,starts_at,closes_at,address,request_key,
        place_type,max_guests,neighborhood,rules,tags,door_notes,ends_at,arrive_from,arrive_by,entry_cutoff)
        VALUES (@id,@user,@sharedName,@title,@startsAt,@closesAt,@address,@request,@placeType,@maxGuests,
          @neighborhood,@rules,@tags,@doorNotes,@endsAt,@arriveFrom,@arriveBy,@entryCutoff)`)
        .run({...party.data,id,user,sharedName,request});
      if (other) db.prepare("INSERT INTO zd_party_members(party_id,user_id,member_key,role) VALUES(?,?,?,'cohost-invite')").run(id,other,randomUUID());
    })();
    if (other) notify(other, id, "ZAYDARK_INVITE", "Private night: cohost invite",
      "You've been asked to cohost a private night. Open it to see the house rules and say yes or no.");
    res.json({id});
  });
  const find:RequestHandler=(req,res,next)=>{
    const room=db.prepare(query+" AND p.id=@id").get({user:req.session.userId,now:now(),id:req.params.id}) as Room | undefined;
    if (!room) return res.status(404).json({error:"This party is unavailable."});
    res.locals.party=room;
    next();
  };
  const inside:RequestHandler=(_req,res,next)=>{
    if (!partyMember(res.locals.party.role)) return res.status(403).json({error:"Only hosts and approved guests can enter."});
    next();
  };
  app.get(path+"/:id",find,(req,res)=>{
    res.json(partyDetail(db,res.locals.party,req.session.userId!,now()));
  });
  app.post(path+"/:id",find,(req,res)=>{
    const room=res.locals.party as Room;
    const {hostId,id,role}=room;
    const user=req.session.userId!, action=req.body?.action, instant=now();
    const owner=role==="host", manager=owner || role==="cohost";
    const entryClosed=instant>=(room.entryCutoff ?? room.endsAt);
    if (entryClosed && ["accept","request","approve","invite","arrive","confirm"].includes(action)) {
      return res.status(409).json({error:"Entry has ended."});
    }
    if (action==="close" && owner) {
      db.prepare("DELETE FROM zd_parties WHERE id=?").run(id);
    } else if (action==="address" && owner && typeof req.body.address==="string") {
      const address=clean(req.body.address);
      const notes=typeof req.body.doorNotes==="string" ? clean(req.body.doorNotes) : null;
      if (address.length>240 || (notes && notes.length>500)) return res.status(400).json({error:"Check the address and door notes."});
      db.prepare("UPDATE zd_parties SET address=?,door_notes=COALESCE(?,door_notes) WHERE id=?").run(address,notes,id);
    } else if ((action==="accept" && role==="cohost-invite") || (["request","accept"].includes(action) && role==="invited")) {
      const sharedName=consentedName(req);
      if (!sharedName || req.body.agreeRules!==true) return res.status(403).json({error:"Agree to the house rules and confirm your display name first."});
      db.prepare(`UPDATE zd_party_members SET role=?,shared_name=?,agreed_at=?,requested_at=? WHERE party_id=? AND user_id=?`)
        .run(role==="invited"?"requested":"cohost",sharedName,instant,instant,id,user);
      notify(hostId, id, "ZAYDARK_REQUEST", role==="invited" ? "Private night: new request" : "Private night: cohost accepted",
        role==="invited" ? "Someone you invited asked for their spot. Open the party to approve it." : "Your cohost said yes. They can help at the door now.");
    } else if (action==="approve" && owner && key(req.body.memberKey)) {
      const changed=db.prepare(`UPDATE zd_party_members SET approved_at=@now,
        role=CASE WHEN (SELECT COUNT(*) FROM zd_party_members WHERE party_id=@id AND role='guest')>=@cap
          THEN 'waitlisted' ELSE 'guest' END
        WHERE party_id=@id AND member_key=@key AND role='requested' AND agreed_at IS NOT NULL
          AND EXISTS(SELECT 1 FROM users u WHERE u.id=zd_party_members.user_id AND ${visible})`)
        .run({id,key:req.body.memberKey,user,now:instant,cap:room.maxGuests}).changes;
      if (!changed) return res.status(409).json({error:"This request is unavailable."});
      const approved=db.prepare("SELECT user_id AS userId, role FROM zd_party_members WHERE party_id=? AND member_key=?")
        .get(id,req.body.memberKey) as {userId:number;role:string}|undefined;
      if (approved) notify(approved.userId, id, "ZAYDARK_STATUS",
        approved.role==="guest" ? "Private night: you're in" : "Private night: waitlisted",
        approved.role==="guest" ? "The host approved your spot. The address unlocks in the party when it's time."
          : "The host approved you, but the room is full. You're on the waitlist and will hear here if a spot opens.");
    } else if (action==="invite" && manager) {
      const cohost=req.body.cohost===true;
      if (cohost && !owner) return res.sendStatus(403);
      if (cohost && db.prepare("SELECT 1 FROM zd_party_members WHERE party_id=? AND role IN ('cohost','cohost-invite')").get(id)) {
        return res.status(409).json({error:"The cohost spot is filled."});
      }
      const other=target(clean(req.body.username),hostId,user);
      if (!other) return res.status(400).json({error:"That member is unavailable. Check the username."});
      const inserted=db.prepare(`INSERT OR IGNORE INTO zd_party_members(party_id,user_id,member_key,role)
        VALUES(?,?,?,?) ON CONFLICT(party_id,user_id) DO UPDATE SET
        role=excluded.role,member_key=excluded.member_key WHERE zd_party_members.role='declined'`)
        .run(id,other,randomUUID(),cohost?"cohost-invite":"invited").changes;
      if (!inserted) return res.status(409).json({error:"Already invited, unavailable or the cohost spot is filled."});
      notify(other, id, "ZAYDARK_INVITE", cohost ? "Private night: cohost invite" : "Private night invite",
        cohost ? "You've been asked to cohost a private night. Open it to see the house rules and say yes or no."
          : "You're invited to a private night. Open it to see the house rules and ask for your spot.");
    } else if ((action==="leave" && !owner) || (action==="remove" && manager && key(req.body.memberKey))) {
      const leaving=action==="leave";
      const changed=db.transaction(()=>{
        const row=db.prepare(`UPDATE zd_party_members SET role=@next,shared_name=NULL,requested_at=NULL,agreed_at=NULL,
            approved_at=NULL,arrived_at=NULL,confirmed_at=NULL
          WHERE party_id=@id AND ((@leave=1 AND user_id=@user) OR
            (@leave=0 AND member_key=@key AND (@owner=1 OR role NOT IN ('cohost','cohost-invite'))))
            AND role NOT IN ('removed','declined') RETURNING user_id`)
          .get({next:leaving?"declined":"removed",id,user,leave:Number(leaving),key:leaving?"":req.body.memberKey,owner:Number(owner)}) as {user_id:number}|undefined;
        if (!row) return false;
        db.prepare("DELETE FROM zd_party_photos WHERE user_id=? AND party_id=?").run(row.user_id,id);
        promoteNext(db,room,instant);
        return true;
      })();
      if (!changed) return res.sendStatus(403);
    } else if (action==="confirm" && role==="guest" && instant>=room.startsAt-halfHour) {
      db.prepare("UPDATE zd_party_members SET confirmed_at=COALESCE(confirmed_at,?) WHERE party_id=? AND user_id=?").run(instant,id,user);
    } else if (action==="arrive" && instant>=room.startsAt-halfHour && (role==="guest" || (manager && key(req.body.memberKey)))) {
      const changed=db.prepare(`UPDATE zd_party_members SET arrived_at=COALESCE(arrived_at,@now),confirmed_at=COALESCE(confirmed_at,@now)
        WHERE party_id=@id AND role='guest' AND ((@manager=1 AND member_key=@key) OR (@manager=0 AND user_id=@user))
          AND EXISTS(SELECT 1 FROM users u WHERE u.id=zd_party_members.user_id AND ${visible})`)
        .run({now:instant,id,manager:Number(manager),key:manager?req.body.memberKey:"",user}).changes;
      if (!changed) return res.sendStatus(403);
    } else return res.sendStatus(403);
    res.json({ok:true});
  });
  app.get(path+"/:id/chat",find,inside,(req,res)=>{
    const user=req.session.userId!;
    const rows=db.prepare(`SELECT m.id,m.body,m.created_at AS createdAt,
      CASE WHEN p.host_id=m.user_id THEN p.host_name ELSE COALESCE(a.shared_name,'Former guest') END AS name
      FROM zd_party_messages m JOIN users u ON u.id=m.user_id JOIN zd_parties p ON p.id=m.party_id
      LEFT JOIN zd_party_members a ON a.party_id=m.party_id AND a.user_id=m.user_id
        AND (a.member_key=m.member_key OR (m.member_key IS NULL AND a.agreed_at IS NULL))
      WHERE m.party_id=@id AND ${visible} ORDER BY m.id DESC LIMIT 100`).all({id:req.params.id,user});
    res.json(rows.reverse());
  });
  app.post(path+"/:id/chat",find,inside,(req,res)=>{
    const user=req.session.userId!, text=clean(req.body?.body), request=req.body?.requestId;
    if (!key(request) || !text || text.length>1000) return res.status(400).json({error:"Enter up to 1,000 characters."});
    const decision=moderateFields({body:text});
    if (decision.verdict!=="ALLOW") return res.status(400).json({error:moderationMessage(decision.reasons[0]?.category || "OTHER")});
    db.prepare(`INSERT INTO zd_party_messages(party_id,user_id,body,created_at,request_key,member_key) VALUES(?,?,?,?,?,?)
      ON CONFLICT(party_id,user_id,request_key) DO NOTHING`).run(req.params.id,user,text,now(),request,res.locals.party.memberKey);
    res.json({saved:true});
  });
  registerPartyVault(app,db,find,inside,eligible,now);
  return () => clearInterval(timer);
}
