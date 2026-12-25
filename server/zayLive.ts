import { inAudience } from "../shared/discoveryIdentity";
import { liveAnswers, readIdentity } from "./discoveryIdentity";
import { randomUUID } from "node:crypto";
import type { Express } from "express";
import { afterzClosesAt } from "../shared/afterzWindow";
import { pacificTodayDate } from "../shared/missedConnections";
import type Database from "better-sqlite3";
import { isActiveCityModerator } from "./chatModeration";
import { ensureDarkAliases, darkAlias } from "./zaydarkAlias";

type Member = {
  id: number; status: string; username: string;
  displayName?: string | null; shadowBanned?: boolean | null;
};
type Directory = {
  getUserById(id: number): Member | undefined;
  isMemberInteractionBlocked(a: number, b: number): boolean;
};
type Presence = {
  sid: string; token: string; card: string; name: string;
  expires: number; cutoff: number;
  choices: Map<string, "pass" | "like">;
};
const ttl = 20_000;
const path = "/api/maps/v1/zaydark/live";

/** A single Portland room. This process never receives a location or saves a match. */
export function registerZayLive(app: Express, storage: Directory, db: Database.Database, now = Date.now) {
  ensureDarkAliases(db);
  // Keep only an account's current-day total. Never save targets, choices or matches.
  db.exec(`CREATE TABLE IF NOT EXISTS zaydark_daily_swipes (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    day TEXT NOT NULL, total INTEGER NOT NULL
  )`);
  const getTotal = db.prepare("SELECT total FROM zaydark_daily_swipes WHERE user_id=? AND day=?");
  const takeSwipe = db.prepare(`INSERT INTO zaydark_daily_swipes(user_id,day,total) VALUES(?,?,1)
    ON CONFLICT(user_id) DO UPDATE SET day=excluded.day,
      total=CASE WHEN day=excluded.day THEN total+1 ELSE 1 END
    WHERE day<excluded.day OR (day=excluded.day AND total<?)
    RETURNING total`);
  const room = new Map<number, Presence>();
  const stopped = new Map<string, number>();
  function leave(id: number) {
    const entry = room.get(id);
    if (!entry) return;
    room.delete(id);
    for (const other of room.values()) other.choices.delete(entry.card);
  }
  function purge() {
    const t = now();
    for (const [id, entry] of room) if (entry.expires <= t) leave(id);
    for (const [key, until] of stopped) if (until <= t) stopped.delete(key);
  }
  setInterval(purge, 5_000).unref();

  app.post("/api/auth/logout", (req, _res, next) => {
    for (const [id, entry] of room) if (entry.sid === req.sessionID) leave(id);
    next();
  });
  app.post(path, (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.vary("Cookie");
    const deny = (code: number) => res.status(code).json({ error: "Live unavailable" });
    if (req.get("Origin") !== req.protocol + "://" + req.get("Host") ||
        req.get("Sec-Fetch-Site") === "cross-site" || !req.is("application/json"))
      return deny(403);
    const { action, token, card } = req.body ?? {};
    if (typeof token !== "string" || !/^[a-f0-9-]{36}$/i.test(token)) return deny(400);
    const id = req.session?.userId;
    if (!id || !req.sessionID) return deny(401);
    purge();
    let me = room.get(id);
    const owns = me?.sid === req.sessionID && me.token === token;
    const key = req.sessionID + "/" + token;
    if (action === "stop") {
      // A keepalive stop can beat an in-flight start.
      stopped.set(key, now() + ttl);
      if (owns) leave(id);
      return res.json({ live: false });
    }
    const member = (uid: number) => {
      const user = storage.getUserById(uid);
      return user?.id === uid && user.status === "active" && !user.shadowBanned &&
        user.displayName?.trim() && user.username ? user : null;
    };
    try {
      const consent = req.session.zaydarkMapConsent;
      const user = member(id);
      if (!user || consent?.userId !== id || consent.version !== "zaydark18/v1" ||
          !(Date.parse(consent.confirmedAt) <= now() + 60_000)) {
        if (me?.sid === req.sessionID) leave(id);
        return deny(403);
      }
      const name = darkAlias(db, id);
      if (!name) { leave(id); return deny(403); }
      if (action === "start") {
        if (req.body.shareAlias !== true || req.body.name !== name ||
            req.body.account !== id || stopped.has(key)) return deny(403);
        if (!owns) {
          leave(id);
          me = { sid: req.sessionID, token, name, card: randomUUID(), choices: new Map(),
            cutoff: afterzClosesAt(now()), expires: 0 };
          room.set(id, me);
        }
      } else if (!owns || !me) return deny(410);
      if (!me || me.name !== name) {
        leave(id);
        return deny(410);
      }
      if (!["start", "pulse", "like", "pass"].includes(action)) return deny(400);
      const instant = now();
      const day = pacificTodayDate(instant);
      const limit = isActiveCityModerator(db, id, instant) ? 25 : 10;
      let used = (getTotal.get(id, day) as {total:number} | undefined)?.total ?? 0;

      // Return one undecided card. Neither one-sided likes nor profile handles
      // are disclosed. A fresh opt-in creates a fresh, unlinkable card id.
      const identity = readIdentity(db, id);
      let next: { card: string; name: string; answers?: string[] } | null = null;
      const matches: { name: string; username: string }[] = [];
      let applied = false;
      for (const [uid, peer] of room) {
        if (uid === id) continue;
        const other = member(uid);
        if (!other || darkAlias(db, uid) !== peer.name) {
          leave(uid);
          continue;
        }
        // Recheck both audiences on every pulse and decision. Stale cards
        // cannot spend a swipe or maintain a match after visibility changes.
        const theirs = readIdentity(db, uid);
        if (storage.isMemberInteractionBlocked(id, uid) ||
            !inAudience(theirs, identity) || !inAudience(identity, theirs)) {
          me.choices.delete(peer.card);
          peer.choices.delete(me.card);
          continue;
        }
        if (used < limit && !me.choices.has(peer.card) && !next) {
          if ((action === "pass" || action === "like") && card === peer.card) {
            const result = takeSwipe.get(id, day, limit) as {total:number} | undefined;
            used = result?.total ?? limit;
            if (result) {
              me.choices.set(peer.card, action);
              applied = true;
            }
          } else {
            const answers = liveAnswers(db, uid, theirs);
            next = { card: peer.card, name: peer.name, ...(answers.length ? {answers} : {}) };
          }
        }
        if (me.choices.get(peer.card) === "like" && peer.choices.get(me.card) === "like")
          matches.push({ name: peer.name, username: other.username });
      }
      me.expires = Math.min(me.cutoff, now() + ttl);
      return res.json({ live: true, next, matches, applied, remaining: me.expires - now(),
        swipes: { limit, left: Math.max(0, limit - used) } });
    } catch {
      if (room.get(id)?.sid === req.sessionID) leave(id);
      return deny(503);
    }
  });
}
