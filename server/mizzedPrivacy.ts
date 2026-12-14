import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";

export const newMizzedId = () => "mc_" + randomUUID();

export type ConnectionConsent = {
  thread_id: string;
  poster_user_id: number;
  replier_user_id: number;
  poster_shared_name: string | null;
  replier_shared_name: string | null;
  poster_revealed: number;
  replier_revealed: number;
};

/** Old push URLs still resolve, but no list, archive, reply or push emits an account-bearing key. */
export function ensureMizzedPrivacy(db: Database.Database) {
  db.transaction(() => {
    // The migration updates by thread id. The same index serves subsequent
    // participant, archive and conversation reads without scanning all mail.
    db.exec(`CREATE INDEX IF NOT EXISTS messages_thread_history ON messages(thread_id,created_at);
    CREATE TABLE IF NOT EXISTS mizzed_outz_links (
      wall_id INTEGER PRIMARY KEY, place_id TEXT NOT NULL, mizzed_id INTEGER NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS mizzed_thread_aliases (
      legacy_id TEXT PRIMARY KEY, thread_id TEXT NOT NULL UNIQUE
    )`);
    const columns = db.pragma("table_info(missed_connection_threads)") as { name: string }[];
    if (!columns.some(c => c.name === "poster_shared_name")) {
      db.exec(`ALTER TABLE missed_connection_threads ADD COLUMN poster_shared_name TEXT;
        ALTER TABLE missed_connection_threads ADD COLUMN replier_shared_name TEXT;`);
    }
    // Preserve past mutual consent. An old one-sided opt-in did not consent to today's new flow.
    const old = db.prepare(`SELECT thread_id FROM missed_connection_threads
      UNION SELECT thread_id FROM messages WHERE context_type='MISSED_CONNECTION'`).all() as {thread_id:string}[];
    const updateArchive = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='member_thread_archives'").get()
      ? db.prepare("UPDATE member_thread_archives SET thread_id=? WHERE thread_id=?") : null;
    const save = db.prepare("INSERT INTO mizzed_thread_aliases (legacy_id,thread_id) VALUES (?,?)");
    const moveThread = db.prepare("UPDATE missed_connection_threads SET thread_id=? WHERE thread_id=?");
    const resetOptIn = db.prepare(`UPDATE missed_connection_threads SET poster_revealed=0,replier_revealed=0
      WHERE thread_id=? AND poster_revealed!=replier_revealed`);
    const moveMessages = db.prepare("UPDATE messages SET thread_id=?,context_type='MISSED_CONNECTION' WHERE thread_id=?");
    for (const { thread_id: previous } of old) {
      if (/^mc_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(previous)) continue;
      const id = newMizzedId();
      save.run(previous, id);
      resetOptIn.run(previous);
      moveThread.run(id, previous);
      moveMessages.run(id, previous);
      updateArchive?.run(id, previous);
    }
  })();
}

export function resolveMizzedId(db: Database.Database, id: string): string {
  const alias = db.prepare("SELECT thread_id FROM mizzed_thread_aliases WHERE legacy_id=?").get(id) as {thread_id:string} | undefined;
  return alias?.thread_id ?? id;
}

export function connectionConsent(row: ConnectionConsent | undefined, viewer: number) {
  if (!row || (row.poster_user_id !== viewer && row.replier_user_id !== viewer)) return null;
  const iAmPoster = row.poster_user_id === viewer;
  return {
    iAmPoster,
    myName: iAmPoster ? row.poster_shared_name : row.replier_shared_name,
    peerName: iAmPoster ? row.replier_shared_name : row.poster_shared_name,
    posterRevealed: Boolean(row.poster_revealed),
    replierRevealed: Boolean(row.replier_revealed),
    iRevealed: Boolean(iAmPoster ? row.poster_revealed : row.replier_revealed),
    bothRevealed: Boolean(row.poster_revealed && row.replier_revealed),
  };
}

// Whitelist, never spread the joined SQL row. It contains both snake_case and camelCase
// account identifiers, even if the display name was overwritten.
export function projectMizzedMessage(msg: Record<string, any>, viewer: number, row?: ConnectionConsent) {
  const consent = connectionConsent(row, viewer);
  if (consent?.bothRevealed) return { ...msg, masked: false };
  const self = msg.fromUserId === viewer;
  const other = consent?.peerName || "Anonymous";
  return {
    id: msg.id, threadId: msg.threadId, isRead: msg.isRead, self, masked: true,
    createdAt: msg.createdAt, subject: msg.subject, body: msg.body,
    contextType: "MISSED_CONNECTION", contextId: msg.contextId, contextLabel: msg.contextLabel,
    from_username: self ? "You" : "Anonymous", from_display_name: self ? "You" : other,
    to_username: self ? "Anonymous" : "You", to_display_name: self ? other : "You",
  };
}
