import { randomUUID } from "node:crypto";
import type { Express, Request } from "express";
import type Database from "better-sqlite3";
import { moderateFields, moderationMessage } from "@shared/contentModeration";

// Each invitation owns its snapshot. Editing a future share cannot change what
// anyone else sees, and removing the last share deletes the last copy.
export function registerZayDarkProfileShares(
  app: Express,
  db: Database.Database,
  eligible: (req: Request) => Promise<boolean>,
  sameOrigin: (req: Request) => boolean,
) {
  const path = "/api/maps/v1/zaydark/profile-shares";
  db.exec(`CREATE TABLE IF NOT EXISTS zaydark_profile_shares (
    id TEXT PRIMARY KEY,
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    alias TEXT NOT NULL, interests TEXT NOT NULL, bio TEXT NOT NULL,
    accepted INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL,
    CHECK (owner_id <> recipient_id), UNIQUE(owner_id, recipient_id)
  );
  CREATE INDEX IF NOT EXISTS zaydark_profile_recipient ON zaydark_profile_shares(recipient_id);`);
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='member_blocks'").get()) {
    db.exec(`CREATE TRIGGER IF NOT EXISTS zaydark_end_shares AFTER INSERT ON member_blocks
      BEGIN
        DELETE FROM zaydark_profile_shares
          WHERE (owner_id=NEW.blocker_user_id AND recipient_id=NEW.blocked_user_id)
             OR (owner_id=NEW.blocked_user_id AND recipient_id=NEW.blocker_user_id);
      END;`);
  }
  const active = "u.status='active' AND COALESCE(u.shadow_banned,0)=0 AND LENGTH(TRIM(u.display_name))>0";
  const available = `${active} AND NOT EXISTS (
    SELECT 1 FROM member_blocks WHERE (blocker_user_id=@viewer AND blocked_user_id=u.id)
      OR (blocked_user_id=@viewer AND blocker_user_id=u.id))`;

  app.use(path, async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    res.vary("Cookie");
    if (req.method !== "GET" && (!sameOrigin(req) || !req.is("application/json")))
      return res.status(403).json({ error: "Same-origin JSON required." });
    if (!(await eligible(req)) ||
        !db.prepare(`SELECT 1 FROM users u WHERE id=? AND ${active}`).get(req.session.userId))
      return res.status(403).json({ error: "Confirm adult access and complete your member profile first." });
    next();
  });

  app.get(path, (req, res) => {
    const viewer = req.session.userId!;
    // Keep pending content out of the result entirely, including on a direct API request.
    const shares = db.prepare(`
      SELECT s.id, u.id AS peerId, u.username, s.owner_id=@viewer AS outgoing, s.accepted,
        CASE WHEN s.owner_id=@viewer OR s.accepted THEN s.alias END AS alias,
        CASE WHEN s.owner_id=@viewer OR s.accepted THEN s.interests END AS interests,
        CASE WHEN s.owner_id=@viewer OR s.accepted THEN s.bio END AS bio
      FROM zaydark_profile_shares s JOIN users u
        ON u.id=CASE WHEN s.owner_id=@viewer THEN s.recipient_id ELSE s.owner_id END
      WHERE (s.owner_id=@viewer OR s.recipient_id=@viewer) AND ${available}
      ORDER BY s.created_at DESC
    `).all({ viewer });
    // The development logger records res.json payloads.
    res.type("json").send(JSON.stringify({ viewerId: viewer, shares }));
  });

  app.post(path, (req, res) => {
    const viewer = req.session.userId!;
    const { action, viewerId, id, recipientId, username, confirmed } = req.body ?? {};
    if (viewerId !== viewer) return res.status(403).json({ error: "Account changed. Reload this page." });
    const unavailable = () => res.status(404).json({ error: "This share is unavailable." });
    if (action === "share") {
      if (confirmed !== true || !Number.isSafeInteger(recipientId) || recipientId === viewer ||
          typeof username !== "string") return res.status(400).json({ error: "Confirm the recipient." });
      const { alias, interests, bio } = req.body;
      if (typeof alias !== "string" || !alias.trim() || alias.length > 40 ||
          typeof interests !== "string" || interests.length > 120 ||
          typeof bio !== "string" || bio.length > 320)
        return res.status(400).json({ error: "Check your private profile fields." });
      const decision = moderateFields({ alias, interests, bio });
      if (decision.verdict !== "ALLOW")
        return res.status(400).json({ error: moderationMessage(decision.reasons[0]?.category || "OTHER") });
      const inserted = db.prepare(`INSERT INTO zaydark_profile_shares
        (id,owner_id,recipient_id,alias,interests,bio,created_at)
        SELECT @id,@viewer,u.id,@alias,@interests,@bio,@now FROM users u
          WHERE u.id=@recipientId AND u.username=@username COLLATE NOCASE
          AND ${available} ON CONFLICT(owner_id,recipient_id) DO NOTHING`)
        .run({ id: randomUUID(), viewer, recipientId, username, now: Date.now(),
          alias: alias.trim(), interests: interests.trim(), bio: bio.trim() });
      if (!inserted.changes) return unavailable();
      return res.sendStatus(201);
    }
    if (typeof id !== "string") return unavailable();
    const change = action === "accept"
      ? db.prepare(`UPDATE zaydark_profile_shares SET accepted=1 WHERE id=@id AND recipient_id=@viewer
          AND accepted=0 AND EXISTS (SELECT 1 FROM users u WHERE u.id=owner_id AND ${available})`)
          .run({ id, viewer })
      : action === "decline"
        ? db.prepare("DELETE FROM zaydark_profile_shares WHERE id=? AND recipient_id=?").run(id, viewer)
        : action === "revoke"
          ? db.prepare("DELETE FROM zaydark_profile_shares WHERE id=? AND owner_id=?").run(id, viewer)
          : null;
    if (!change?.changes) return unavailable();
    res.sendStatus(204);
  });
}
