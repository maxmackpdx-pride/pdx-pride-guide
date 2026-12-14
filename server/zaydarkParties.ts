import { randomUUID } from "node:crypto";
import type { Express, Request, RequestHandler } from "express";
import type Database from "better-sqlite3";
import { afterzClosesAt } from "@shared/afterzWindow";
import { moderateFields, moderationMessage } from "@shared/contentModeration";
import { parsePacificDateTime } from "@shared/missedConnections";
import { darkPartyPath as path, partyBounds, partyMember, type DarkParty } from "@shared/zaydarkParties";

type Room = DarkParty & { hostId: number };
const clean = (value: unknown) => typeof value === "string" ? value.trim() : "";
const key = (value: unknown) => typeof value === "string" && /^[\w-]{16,80}$/.test(value);

// Private, addressed invitations only. Never project party details into maps,
// public Eventz, Afterz discovery, notifications or a shared URL.
export function registerDarkParties(
  app: Express, db: Database.Database, eligible: (req: Request) => Promise<boolean>,
  sameOrigin: (req: Request) => boolean, now = Date.now,
) {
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
  `);
  const expire = db.prepare("DELETE FROM zd_parties WHERE closes_at<=?");
  const cleanup = () => { if (db.open) expire.run(now()); };
  cleanup();
  const timer = setInterval(cleanup, 60_000);
  timer.unref();

  const blocked = (a: number,b: number) => !!db.prepare(`SELECT 1 FROM member_blocks
    WHERE (blocker_user_id=? AND blocked_user_id=?) OR (blocker_user_id=? AND blocked_user_id=?)`).get(a,b,b,a);
  const active = "u.status='active' AND COALESCE(u.shadow_banned,0)=0 AND TRIM(u.display_name)<>''";
  const target = (username: string, host: number, viewer: number) => {
    const user = db.prepare(`SELECT u.id FROM users u WHERE u.username=? COLLATE NOCASE AND ${active}`)
      .get(username.replace(/^@/,"")) as {id:number} | undefined;
    if (user && user.id!==host && user.id!==viewer && !blocked(host,user.id) && !blocked(viewer,user.id)) return user.id;
  };
  // Only the exact name the member agreed to share in this room. A future
  // profile change must never reveal a new name to past contacts.
  const consentedName = (req:Request) => {
    const user=req.session.userId!;
    const shareName=clean(req.body?.shareName);
    if (!shareName || req.body.viewerId!==user) return;
    const row=db.prepare("SELECT display_name AS name FROM users WHERE id=?").get(user) as {name:string|null};
    if (row.name?.trim()===shareName) return shareName;
  };
  const query = `SELECT p.id,p.host_id AS hostId,p.host_name AS hostName,p.title,p.starts_at AS startsAt,
    p.closes_at AS closesAt,CASE WHEN p.host_id=@user THEN 'host' ELSE a.role END AS role
    FROM zd_parties p JOIN users u ON u.id=p.host_id
    LEFT JOIN zd_party_members a ON a.party_id=p.id AND a.user_id=@user
    WHERE p.closes_at>@now AND ${active} AND (p.host_id=@user OR a.role IN ('cohost','cohost-invite','guest','invited'))
    AND NOT EXISTS(SELECT 1 FROM member_blocks WHERE (blocker_user_id=@user AND blocked_user_id=p.host_id)
      OR (blocked_user_id=@user AND blocker_user_id=p.host_id))`;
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
    const rows=db.prepare(query+" ORDER BY p.starts_at").all({user:req.session.userId,now:now()}) as DarkParty[];
    if (req.query.inbox==="1") return res.json(rows.filter(p=>partyMember(p.role)).map(
      ({id,startsAt,closesAt})=>({id,startsAt,closesAt})));
    res.json(rows.map(({id,title,hostName,role,startsAt,closesAt})=>({id,title,hostName,role,startsAt,closesAt})));
  });
  app.post(path,(req,res)=>{
    const user=req.session.userId!, request=req.body?.requestId;
    if (!key(request)) return res.status(400).json({error:"Missing request ID."});
    const existing=db.prepare("SELECT id FROM zd_parties WHERE host_id=? AND request_key=?").get(user,request);
    if (existing) return res.json(existing);
    const sharedName=consentedName(req);
    if (!sharedName) return res.status(403).json({error:"Confirm which display name you’ll share first."});
    const title=clean(req.body.title), address=clean(req.body.address), cohost=clean(req.body.cohost);
    const when=clean(req.body.start);
    const instant=now(), startsAt=/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(when) ? parsePacificDateTime(when) : null;
    if (!startsAt || startsAt<=instant || when>partyBounds(instant).max)
      return res.status(400).json({error:"Choose a future Pacific time up to 10 days ahead."});
    if (!title || title.length>80 || address.length>240)
      return res.status(400).json({error:"Enter a title up to 80 characters and private address up to 240."});
    const decision=moderateFields({title});
    if (decision.verdict!=="ALLOW") return res.status(400).json({error:moderationMessage(decision.reasons[0]?.category || "OTHER")});
    const other=cohost ? target(cohost,user,user) : undefined;
    if (cohost && !other) return res.status(400).json({error:"That cohost is unavailable. Check the username."});
    const id=randomUUID();
    db.transaction(()=>{
      db.prepare(`INSERT INTO zd_parties(id,host_id,host_name,title,starts_at,closes_at,address,request_key)
        VALUES (?,?,?,?,?,?,?,?)`).run(id,user,sharedName,title,startsAt,afterzClosesAt(startsAt),address,request);
      if (other) db.prepare("INSERT INTO zd_party_members(party_id,user_id,member_key,role) VALUES(?,?,?,'cohost-invite')").run(id,other,randomUUID());
    })();
    res.json({id});
  });
  const find:RequestHandler=(req,res,next)=>{
    const room=db.prepare(query+" AND p.id=@id").get({user:req.session.userId,now:now(),id:req.params.id}) as DarkParty | undefined;
    if (!room) return res.status(404).json({error:"This party is unavailable."});
    res.locals.party=room;
    next();
  };
  const inside:RequestHandler=(_req,res,next)=>{
    if (!partyMember(res.locals.party.role)) return res.status(403).json({error:"Accept your invitation first."});
    next();
  };
  app.get(path+"/:id",find,(req,res)=>{
    const {hostId,...details}=res.locals.party as Room;
    const {role,id}=details;
    const location=partyMember(role) ? db.prepare("SELECT address FROM zd_parties WHERE id=?").get(id) as {address:string} : {};
    const members=role==="host" || role==="cohost" ? db.prepare(`SELECT m.member_key AS key, m.shared_name AS name, m.role
      FROM zd_party_members m JOIN users u ON m.user_id=u.id
      WHERE m.party_id=? AND m.role NOT IN ('declined','removed') AND ${active}
      AND NOT EXISTS(SELECT 1 FROM member_blocks WHERE (blocker_user_id=? AND blocked_user_id=u.id)
        OR (blocked_user_id=? AND blocker_user_id=u.id))`).all(id,req.session.userId,req.session.userId) : undefined;
    res.json({...details,...location,members});
  });
  app.post(path+"/:id",find,(req,res)=>{
    const {hostId,id,role}=res.locals.party as Room;
    const user=req.session.userId!, action=req.body?.action;
    const owner=role==="host", manager=owner || role==="cohost";
    if (action==="close" && owner) {
      db.prepare("DELETE FROM zd_parties WHERE id=?").run(id);
    } else if (action==="address" && owner && typeof req.body.address==="string") {
      const address=clean(req.body.address);
      if (address.length>240) return res.status(400).json({error:"Enter up to 240 characters."});
      db.prepare("UPDATE zd_parties SET address=? WHERE id=?").run(address,id);
    } else if (action==="accept" && (role==="cohost-invite" || role==="invited")) {
      const sharedName=consentedName(req);
      if (!sharedName) return res.status(403).json({error:"Confirm which display name you’ll share first."});
      db.prepare("UPDATE zd_party_members SET role=?,shared_name=? WHERE party_id=? AND user_id=?")
        .run(role==="invited"?"guest":"cohost",sharedName,id,user);
    } else if (action==="leave" && !owner) {
      db.prepare("UPDATE zd_party_members SET role='declined',shared_name=NULL WHERE party_id=? AND user_id=?").run(id,user);
    } else if (action==="invite" && manager) {
      const cohost=req.body.cohost===true;
      if (cohost && !owner) return res.sendStatus(403);
      const other=target(clean(req.body.username),hostId,user);
      if (!other) return res.status(400).json({error:"That member is unavailable. Check the username."});
      const inserted=db.prepare("INSERT OR IGNORE INTO zd_party_members(party_id,user_id,member_key,role) VALUES(?,?,?,?)")
        .run(id,other,randomUUID(),cohost?"cohost-invite":"invited").changes;
      if (!inserted) return res.status(409).json({error:"Already invited, unavailable or the cohost spot is filled."});
    } else if (action==="remove" && manager && key(req.body.memberKey)) {
      const changed=db.prepare(`UPDATE zd_party_members SET role='removed',shared_name=NULL WHERE party_id=? AND member_key=?
        AND (?=1 OR role IN ('invited','guest'))`).run(id,req.body.memberKey,Number(owner)).changes;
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
      WHERE m.party_id=? AND ${active}
      AND NOT EXISTS(SELECT 1 FROM member_blocks WHERE (blocker_user_id=? AND blocked_user_id=u.id)
        OR (blocked_user_id=? AND blocker_user_id=u.id)) ORDER BY m.id DESC LIMIT 100`).all(req.params.id,user,user);
    res.json(rows.reverse());
  });
  app.post(path+"/:id/chat",find,inside,(req,res)=>{
    const user=req.session.userId!, text=clean(req.body?.body), request=req.body?.requestId;
    if (!key(request) || !text || text.length>1000) return res.status(400).json({error:"Enter up to 1,000 characters."});
    const decision=moderateFields({body:text});
    if (decision.verdict!=="ALLOW") return res.status(400).json({error:moderationMessage(decision.reasons[0]?.category || "OTHER")});
    db.prepare(`INSERT INTO zd_party_messages(party_id,user_id,body,created_at,request_key) VALUES(?,?,?,?,?)
      ON CONFLICT(party_id,user_id,request_key) DO NOTHING`).run(req.params.id,user,text,now(),request);
    res.json({saved:true});
  });
  return () => clearInterval(timer);
}
