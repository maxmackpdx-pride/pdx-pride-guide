import session from "express-session";
import type { SessionData } from "express-session";

const { Store } = session;
import type Database from "better-sqlite3";

/** Persist login sessions on the same SQLite volume as user data. */
export class BetterSqliteSessionStore extends Store {
  private readonly getStmt;
  private readonly setStmt;
  private readonly touchStmt;
  private readonly destroyStmt;
  private readonly pruneStmt;
  private readonly pruneTimer: ReturnType<typeof setInterval>;

  constructor(db: Database.Database, pruneIntervalMs = 60 * 60 * 1000) {
    super();
    db.exec(`
      CREATE TABLE IF NOT EXISTS express_sessions (
        sid TEXT PRIMARY KEY,
        sess TEXT NOT NULL,
        expired INTEGER NOT NULL
      )
    `);
    db.exec(`CREATE INDEX IF NOT EXISTS express_sessions_expired_idx ON express_sessions(expired)`);
    this.getStmt = db.prepare(
      `SELECT sess FROM express_sessions WHERE sid = ? AND expired > ?`,
    );
    this.setStmt = db.prepare(
      `INSERT OR REPLACE INTO express_sessions (sid, sess, expired) VALUES (?, ?, ?)`,
    );
    this.touchStmt = db.prepare(
      "UPDATE express_sessions SET expired=?, sess=json_set(sess,'$.cookie.expires',?) WHERE sid=? AND expired>?",
    );
    this.destroyStmt = db.prepare(`DELETE FROM express_sessions WHERE sid = ?`);
    this.pruneStmt = db.prepare(`DELETE FROM express_sessions WHERE expired <= ?`);
    this.pruneStmt.run(Date.now());
    this.pruneTimer = setInterval(() => {
      try {
        this.pruneStmt.run(Date.now());
      } catch (error) {
        console.error("Session cleanup failed:", error);
      }
    }, pruneIntervalMs);
    this.pruneTimer.unref();
  }

  close() {
    clearInterval(this.pruneTimer);
  }

  get(sid: string, callback: (err: unknown, session?: SessionData | null) => void) {
    try {
      const row = this.getStmt.get(sid, Date.now()) as { sess: string } | undefined;
      callback(null, row ? (JSON.parse(row.sess) as SessionData) : null);
    } catch (err) {
      callback(err);
    }
  }

  set(sid: string, session: SessionData, callback?: (err?: unknown) => void) {
    try {
      const maxAge = session.cookie?.maxAge ?? 7 * 24 * 60 * 60 * 1000;
      this.setStmt.run(sid, JSON.stringify(session), Date.now() + maxAge);
      callback?.();
    } catch (err) {
      callback?.(err);
    }
  }

  destroy(sid: string, callback?: (err?: unknown) => void) {
    try {
      this.destroyStmt.run(sid);
      callback?.();
    } catch (err) {
      callback?.(err);
    }
  }

  touch(sid: string, session: SessionData, callback?: (err?: unknown) => void) {
    // Parallel reads may have started before an adult consent change or logout.
    try {
      const now = Date.now();
      const expires = now + (session.cookie?.maxAge ?? 7 * 24 * 60 * 60 * 1000);
      this.touchStmt.run(expires, new Date(expires).toISOString(), sid, now);
      callback?.();
    } catch (err) {
      callback?.(err);
    }
  }
}