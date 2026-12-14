import { chatRooms, chatRestriction, recordChatActivity, registerChatModeration } from "./chatModeration";
import type { Express, Request } from "express";
import type Database from "better-sqlite3";
import { moderateFields, moderationMessage } from "@shared/contentModeration";

export function registerCityChat(
  app: Express,
  db: Database.Database,
  eligible: (req: Request) => Promise<boolean>,
  sameOrigin: (req: Request) => boolean,
) {
  const path = "/api/maps/v1/zaydark/city-chat";
  db.exec(`CREATE TABLE IF NOT EXISTS zaydark_city_messages (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL, created_at INTEGER NOT NULL, request_key TEXT NOT NULL, UNIQUE(user_id,request_key))`);
  app.use(path, async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    res.vary("Cookie");
    if (!(await eligible(req)))
      return res.status(403).json({
        error:
          "Confirm adult access with a completed profile to enter city chat.",
      });
    next();
  });
  const room = chatRooms.city();
  registerChatModeration(app,db,path,[],req=>{
    if (req.method==="POST" && !sameOrigin(req)) return null;
    return {
      room,
      member: id => !!db.prepare("SELECT 1 FROM users WHERE id=? AND status='active' AND TRIM(display_name)<>''").get(id),
      blocked: (a,b) => !!db.prepare(`SELECT 1 FROM member_blocks WHERE
        (blocker_user_id=? AND blocked_user_id=?) OR (blocker_user_id=? AND blocked_user_id=?)`).get(a,b,b,a),
    };
  });
  app.get(path, async (req, res) => {
    const viewer = req.session.userId!;
    if (chatRestriction(db,room,viewer)==="remove") return res.status(403).json({error:"You were removed from this chat."});
    const feed =
      db.prepare(`SELECT m.id,m.body,u.display_name AS name FROM zaydark_city_messages m
      JOIN users u ON u.id=m.user_id WHERE u.status='active' AND TRIM(u.display_name)<>''
      AND NOT EXISTS (SELECT 1 FROM chat_mod_hidden h WHERE h.room='city' AND h.message=m.id)
      AND (u.id=? OR COALESCE(u.shadow_banned,0)=0)
      AND NOT EXISTS (SELECT 1 FROM member_blocks WHERE (blocker_user_id=? AND blocked_user_id=m.user_id)
        OR (blocked_user_id=? AND blocker_user_id=m.user_id)) ORDER BY m.id DESC LIMIT 80`);
    const snapshot = () => feed.all(viewer, viewer, viewer).reverse();
    if (!req.get("accept")?.includes("text/event-stream"))
      return res.json(snapshot());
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
        if (req.session.userId !== viewer || !(await eligible(req)) || chatRestriction(db,room,viewer)==="remove")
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
    if (
      !body ||
      body.length > 500 ||
      typeof key !== "string" ||
      !/^[\w-]{16,80}$/.test(key)
    )
      return res
        .status(400)
        .json({ error: "Write a message of 1–500 characters." });
    const decision = moderateFields({ body });
    if (decision.verdict !== "ALLOW")
      return res.status(400).json({
        error: moderationMessage(decision.reasons[0]?.category || "OTHER"),
      });
    const existing = db
      .prepare(
        "SELECT id FROM zaydark_city_messages WHERE user_id=? AND request_key=?",
      )
      .get(userId, key);
    if (existing) return res.json(existing);
    const { n } = db
      .prepare(
        "SELECT COUNT(*) n FROM zaydark_city_messages WHERE user_id=? AND created_at>?",
      )
      .get(userId, Date.now() - 60000) as { n: number };
    if (n >= 20)
      return res
        .status(429)
        .json({ error: "Please wait before sending another message." });
    const row = db
      .prepare(
        "INSERT INTO zaydark_city_messages(user_id,body,created_at,request_key) VALUES(?,?,?,?)",
      )
      .run(userId, body, Date.now(), key);
    recordChatActivity(db,room,userId);
    res.status(201).json({ id: Number(row.lastInsertRowid) });
  });
}
