import type { Express, Request } from "express";
import type Database from "better-sqlite3";
import { moderateFields, moderationMessage } from "@shared/contentModeration";
import { pacificTodayDate } from "@shared/missedConnections";

type DB = Database.Database;

export function ensureDarkAliases(db: DB) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS zaydark_aliases (" +
      "user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, " +
      "alias TEXT NOT NULL COLLATE NOCASE UNIQUE, bio TEXT NOT NULL DEFAULT '')",
  );
}

export function darkAlias(db: DB, id: number) {
  const row = db.prepare("SELECT alias FROM zaydark_aliases WHERE user_id=?").get(id) as
    { alias: string } | undefined;
  return row?.alias;
}

// Validate once during setup. Neither DOB nor the account's public name is
// copied into the private profile. The session's adult opt-in is still required.
function adult(date: unknown, now: number) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const stamp = Date.parse(date);
  if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== date) return false;
  const today = pacificTodayDate(now);
  return date <= Number(today.slice(0, 4)) - 18 + today.slice(4);
}

export function registerDarkAlias(
  app: Express,
  db: DB,
  eligible: (req: Request) => Promise<boolean>,
  sameOrigin: (req: Request) => boolean,
  now: () => number,
) {
  ensureDarkAliases(db);
  const path = "/api/maps/v1/zaydark/alias";
  app.use(path, async (req, res, next) => {
    res.set("Cache-Control", "private, no-store").vary("Cookie");
    if (!(await eligible(req)))
      return res.status(403).json({ error: "Confirm adult access and complete your profile." });
    next();
  });
  app.get(path, (req, res) => {
    const row = db.prepare("SELECT alias,bio FROM zaydark_aliases WHERE user_id=?").get(req.session.userId!);
    res.type("json").send(JSON.stringify(row ?? { alias: null }));
  });
  app.post(path, (req, res) => {
    if (!sameOrigin(req) || !req.is("application/json")) return res.sendStatus(403);
    const { alias, bio = "", birthDate } = req.body ?? {};
    if (!adult(birthDate, now()))
      return res.status(400).json({ error: "Enter a valid date of birth. ZayDark is for adults 18 and over." });
    const handle = typeof alias === "string" ? alias.trim().replace(/^@/, "") : "";
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,38}$/.test(handle) || typeof bio !== "string" || bio.length > 320)
      return res
        .status(400)
        .json({
          error: "Start with a letter or number. Use up to 39 letters, numbers, dots, dashes or underscores.",
        });
    const result = moderateFields({ alias: handle, bio });
    if (result.verdict !== "ALLOW")
      return res.status(400).json({ error: moderationMessage(result.reasons[0]?.category || "OTHER") });
    // Concurrent submissions cannot change the alias attached to this account.
    const saved = db
      .prepare("INSERT INTO zaydark_aliases(user_id,alias,bio) VALUES(?,?,?) ON CONFLICT DO NOTHING")
      .run(req.session.userId!, "@" + handle, bio.trim());
    if (!saved.changes)
      return res.status(409).json({ error: "That alias is unavailable. Try a different one." });
    res
      .status(201)
      .type("json")
      .send(JSON.stringify({ alias: "@" + handle, bio: bio.trim() }));
  });
}
