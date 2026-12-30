import { darkAlias, registerDarkAlias } from "./zaydarkAlias";
import { chatRooms, chatRestriction, recordChatActivity, registerChatModeration } from "./chatModeration";
import type { Express, Request } from "express";
import type Database from "better-sqlite3";
import { moderateFields, moderationMessage } from "@shared/contentModeration";

const day = 86_400_000;

// Same visibility for the feed, thread, replies, pins and moderator actions.
// Drafts are returned only by the author's own queue. Expiry applies even to
// the author, and a hidden or blocked parent hides its replies as well.
const live = `WITH active AS (
  SELECT m.* FROM zaydark_city_messages m JOIN users u ON u.id=m.user_id
  WHERE u.status='active' AND TRIM(u.display_name)<>'' AND (m.user_id=@viewer OR COALESCE(u.shadow_banned,0)=0)
    AND m.cancelled_at IS NULL AND COALESCE(m.publish_at,m.created_at)<=@now
    AND (m.expires_at IS NULL OR m.expires_at>@now)
    AND NOT EXISTS (SELECT 1 FROM chat_mod_hidden h WHERE h.room='city' AND h.message=m.id)
    AND NOT EXISTS (SELECT 1 FROM member_blocks WHERE (blocker_user_id=@viewer AND blocked_user_id=m.user_id)
      OR (blocked_user_id=@viewer AND blocker_user_id=m.user_id))
), visible AS (
  SELECT * FROM active WHERE parent_id IS NULL OR parent_id IN (SELECT id FROM active WHERE parent_id IS NULL)
)`;
const fields = `m.id,m.body,COALESCE(m.alias,'Former member') AS name,m.parent_id AS parentId,
  COALESCE(m.publish_at,m.created_at) AS publishAt,m.expires_at AS expiresAt`;

function textError(body: string) {
  if (!body || body.length>500) return "Write a post of 1 to 500 characters.";
  const decision=moderateFields({body});
  return decision.verdict==="ALLOW" ? null : moderationMessage(decision.reasons[0]?.category || "OTHER");
}
function timingError(publish: number, expiry: number|null, now: number) {
  if (!Number.isSafeInteger(publish) || publish<now || publish>now+day)
    return "Choose a time within the next 24 hours.";
  if (expiry!==null && (!Number.isSafeInteger(expiry) || expiry<=publish || expiry>8640000000000000))
    return "Your post needs to expire after it goes live.";
  return null;
}

export function registerCityChat(
  app: Express,
  db: Database.Database,
  eligible: (req: Request) => Promise<boolean>,
  sameOrigin: (req: Request) => boolean,
  now = Date.now,
) {
  registerDarkAlias(app,db,eligible,sameOrigin,now);
  const path = "/api/maps/v1/zaydark/city-chat";
  db.exec(`CREATE TABLE IF NOT EXISTS zaydark_city_messages (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL, created_at INTEGER NOT NULL, request_key TEXT NOT NULL, UNIQUE(user_id,request_key))`);
  const columns = db.prepare("PRAGMA table_info(zaydark_city_messages)").all() as {name:string}[];
  for (const spec of ["alias TEXT","parent_id INTEGER","publish_at INTEGER","expires_at INTEGER","cancelled_at INTEGER"]) {
    if (!columns.some(column=>column.name===spec.split(" ")[0])) db.exec("ALTER TABLE zaydark_city_messages ADD COLUMN "+spec);
  }
  db.exec("CREATE INDEX IF NOT EXISTS city_threads ON zaydark_city_messages(parent_id,publish_at)");
  app.use(path, async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    res.vary("Cookie");
    if (!(await eligible(req)))
      return res.status(403).json({
        error:
          "Confirm adult access with a completed profile to enter city chat.",
      });
    res.locals.alias = darkAlias(db,req.session.userId!);
    if (!res.locals.alias) return res.status(403).json({error:"Choose your ZayDark alias first."});
    next();
  });
  const room = chatRooms.city();
  registerChatModeration(app,db,path,[],req=>{
    if (req.method==="POST" && !sameOrigin(req)) return null;
    return {
      room,
      alias: id=>darkAlias(db,id),
      onRestrict: id=>{
        // A queued post must never bypass a subsequent mute or removal.
        // Restoring access does not automatically publish cancelled drafts.
        const instant=now();
        db.prepare("UPDATE zaydark_city_messages SET cancelled_at=? WHERE user_id=? AND publish_at>? AND cancelled_at IS NULL")
          .run(instant,id,instant);
      },
      visible: id=>!!db.prepare(live+" SELECT 1 FROM visible WHERE id=@id")
        .get({id,viewer:req.session.userId!,now:now()}),
      member: id => !!db.prepare("SELECT 1 FROM users WHERE id=? AND status='active' AND TRIM(display_name)<>''").get(id),
      blocked: (a,b) => !!db.prepare(`SELECT 1 FROM member_blocks WHERE
        (blocker_user_id=? AND blocked_user_id=?) OR (blocker_user_id=? AND blocked_user_id=?)`).get(a,b,b,a),
    };
  });
  app.get(path, async (req, res) => {
    const viewer = req.session.userId!;
    if (chatRestriction(db,room,viewer)==="remove") return res.status(403).json({error:"You were removed from this chat."});
    // Hub receipts deliberately omit the alias, post body, IDs and feed.
    if (req.query.scheduledTimes === "1") {
      return res.json(db.prepare(`SELECT publish_at AS publishAt FROM zaydark_city_messages
        WHERE user_id=? AND parent_id IS NULL AND cancelled_at IS NULL AND publish_at>?
        ORDER BY publish_at`).all(viewer, now()));
    }
    const thread = req.query.thread===undefined ? null : Number(req.query.thread);
    if (thread!==null && (!Number.isSafeInteger(thread) || thread<=0)) return res.sendStatus(400);
    const feed = db.prepare(live+`
      SELECT ${fields},'live' AS state,
        (SELECT COUNT(*) FROM visible r WHERE r.parent_id=m.id) AS replies
      FROM visible m WHERE m.parent_id IS NULL AND (@thread IS NULL OR m.id=@thread)
      ORDER BY publishAt DESC,m.id DESC LIMIT 80`);
    const replies = db.prepare(live+` SELECT ${fields},'live' AS state FROM visible m
      WHERE m.parent_id=@thread ORDER BY m.id DESC LIMIT 100`);
    const mine = db.prepare(`SELECT ${fields},CASE WHEN m.cancelled_at IS NULL THEN 'scheduled' ELSE 'cancelled' END AS state
      FROM zaydark_city_messages m WHERE m.user_id=@viewer AND m.publish_at>@now AND m.parent_id IS NULL
      ORDER BY m.publish_at`);
    const snapshot = () => {
      const params={viewer,now:now()};
      const posts=feed.all({...params,thread});
      if (thread!==null) return [...posts,...replies.all({...params,thread}).reverse()];
      return [...mine.all(params),...posts];
    };
    if (!req.get("accept")?.includes("text/event-stream"))
      return res.type("json").send(JSON.stringify(snapshot()));
    res.set({ "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" });
    res.flushHeaders();
    let last = "";
    let timer: ReturnType<typeof setTimeout>;
    res.on("close", () => clearTimeout(timer));
    const write = async () => {
      try {
        // Re-read the session and actor before each snapshot, including after logout.
        await new Promise<void>((resolve, reject) =>
          req.session.reload((err) => (err ? reject(err) : resolve())),
        );
        if (req.session.userId !== viewer || !(await eligible(req)) || !darkAlias(db,viewer) || chatRestriction(db,room,viewer)==="remove")
          throw Error("Session ended");
        if (res.destroyed) return;
        const data = JSON.stringify(snapshot());
        if (
          !res.write(data === last ? ": alive\n\n" : "data: " + data + "\n\n")
        )
          return res.end();
        last = data;
        timer = setTimeout(write, 3000);
      } catch {
        if (!res.destroyed) res.end("event: closed\ndata: []\n\n");
      }
    };
    await write();
  });
  app.post(path, (req, res) => {
    if (!sameOrigin(req) || !req.is("application/json"))
      return res.sendStatus(403);
    const userId = req.session.userId!;
    if (chatRestriction(db,room,userId)) return res.status(403).json({error:"You cannot post in this chat."});
    const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
    const key = req.body?.requestId;
    const error = textError(body);
    if (error || typeof key!=="string" || !/^[\w-]{16,80}$/.test(key))
      return res.status(400).json({error:error ?? "Invalid request ID."});
    const existing = db
      .prepare(
        "SELECT id FROM zaydark_city_messages WHERE user_id=? AND request_key=?",
      )
      .get(userId, key);
    if (existing) return res.json(existing);
    const instant = now();
    const parent = req.body.parentId ?? null;
    const publish = req.body.publishAt ?? instant;
    const expiry = req.body.expiresAt ?? null;
    if (parent!==null) {
      if (!Number.isSafeInteger(parent) || publish!==instant || expiry!==null)
        return res.status(400).json({error:"Replies follow the original post’s timing."});
      if (!db.prepare(live+" SELECT 1 FROM visible WHERE id=@parent AND parent_id IS NULL")
           .get({viewer:userId,now:instant,parent}))
        return res.status(404).json({error:"This post is no longer available."});
    }
    const issue = timingError(publish,expiry,instant);
    if (issue) return res.status(400).json({error:issue});
    const { n } = db
      .prepare(
        "SELECT COUNT(*) n FROM zaydark_city_messages WHERE user_id=? AND created_at>?",
      )
      .get(userId, instant - 60000) as { n: number };
    if (n >= 20)
      return res
        .status(429)
        .json({ error: "Please wait before sending another message." });
    const row = db
      .prepare(
        `INSERT INTO zaydark_city_messages(user_id,body,created_at,request_key,alias,parent_id,publish_at,expires_at)
         VALUES(?,?,?,?,?,?,?,?)`,
      )
      .run(userId,body,instant,key,res.locals.alias,parent,publish,expiry);
    recordChatActivity(db,room,userId,instant);
    res.status(201).json({ id: Number(row.lastInsertRowid) });
  });

  app.patch(path+"/:id",(req,res)=>{
    if (!sameOrigin(req) || !req.is("application/json")) return res.sendStatus(403);
    const viewer = req.session.userId!;
    const instant = now();
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id)) return res.sendStatus(400);
    const {action}=req.body ?? {};
    if (action!=="cancel" && chatRestriction(db,room,viewer)) return res.sendStatus(403);
    const post = db.prepare(`SELECT body,publish_at,expires_at,cancelled_at FROM zaydark_city_messages
      WHERE id=? AND user_id=? AND publish_at>? AND parent_id IS NULL`).get(id,viewer,instant) as
      {body:string;publish_at:number;expires_at:number|null;cancelled_at:number|null}|undefined;
    if (!post) return res.status(404).json({error:"That schedule is no longer available."});
    if (action==="cancel" || action==="restore") {
      db.prepare("UPDATE zaydark_city_messages SET cancelled_at=? WHERE id=? AND user_id=?")
        .run(action==="cancel" ? instant : null,id,viewer);
    } else if (action==="edit" && post.cancelled_at===null) {
      const body = typeof req.body.body==="string" ? req.body.body.trim() : post.body;
      const publish = req.body.publishAt ?? post.publish_at;
      const expiry = req.body.expiresAt===undefined ? post.expires_at : req.body.expiresAt;
      const error=textError(body) || timingError(publish,expiry,instant);
      if (error) return res.status(400).json({error});
      db.prepare("UPDATE zaydark_city_messages SET body=?,publish_at=?,expires_at=? WHERE id=? AND user_id=?")
        .run(body,publish,expiry,id,viewer);
    } else return res.status(400).json({error:"Choose a schedule action."});
    res.sendStatus(204);
  });
}
