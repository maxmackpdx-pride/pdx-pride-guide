import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { MissedConnection } from "@shared/schema";
import type { IStorage } from "./storage";

export const newMizzedId = () => "mc_" + randomUUID();
const opaqueThreadId = /^mc_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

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
    CREATE INDEX IF NOT EXISTS mizzed_post_replies ON missed_connection_threads(missed_connection_id,poster_user_id);
    CREATE TABLE IF NOT EXISTS mizzed_reply_requests (
      sender_id INTEGER NOT NULL, request_id TEXT NOT NULL,
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      PRIMARY KEY(sender_id,request_id)
    );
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
      if (opaqueThreadId.test(previous)) continue;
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

/** MZ1 is the poster's private inbox for one post, never a public comment list. */
export function mizzedReplyPreviews(db: Database.Database, postId: number, viewer: number) {
  const rows = db.prepare(`
    SELECT t.thread_id AS threadId, m.body, m.created_at AS createdAt, m.is_read AS isRead
    FROM missed_connection_threads t
    JOIN missed_connections p ON p.id=t.missed_connection_id AND p.user_id=t.poster_user_id
    JOIN users u ON u.id=t.replier_user_id AND u.status='active' AND coalesce(u.shadow_banned,0)=0
    JOIN messages m ON m.id=(
      SELECT reply.id FROM messages reply
      WHERE reply.thread_id=t.thread_id
        AND reply.from_user_id=t.replier_user_id AND reply.to_user_id=t.poster_user_id
        AND reply.deleted_by_to=0 AND reply.context_type='MISSED_CONNECTION'
        AND (reply.context_id IS NULL OR reply.context_id=t.missed_connection_id)
      ORDER BY reply.created_at DESC, reply.id DESC LIMIT 1
    )
    WHERE t.missed_connection_id=@postId AND t.poster_user_id=@viewer AND p.status IN ('ACTIVE','EXPIRED')
      AND t.replier_user_id<>@viewer
      AND NOT EXISTS (SELECT 1 FROM member_blocks b
        WHERE (b.blocker_user_id=@viewer AND b.blocked_user_id=t.replier_user_id)
           OR (b.blocker_user_id=t.replier_user_id AND b.blocked_user_id=@viewer))
    ORDER BY m.created_at DESC, m.id DESC
  `).all({ postId, viewer }) as { threadId: string; body: string; createdAt: string; isRead: number }[];
  // If a legacy writer is still running during a rolling upgrade, wait for
  // migration instead of returning a link containing both account IDs.
  return rows.filter(row => opaqueThreadId.test(row.threadId)).map(({threadId,body,createdAt,isRead}) => ({
    threadId, body, createdAt, isRead: Boolean(isRead),
  }));
}

/** A lost HTTP response must not create a second conversation or notification. */
export function sendMizzedReply(
  db: Database.Database,
  storage: Pick<IStorage, "sendMessage" | "createMissedConnectionThread" | "scheduleMessagePush">,
  post: Pick<MissedConnection, "id" | "userId" | "title">,
  sender: number,
  body: string,
  requestId?: string,
) {
  const result = db.transaction(() => {
    if (requestId) {
      const prior = db.prepare(`
        SELECT m.id, m.subject, m.body, m.created_at AS createdAt, m.thread_id AS threadId,
          m.context_id AS contextId, m.context_label AS contextLabel, m.is_read AS isRead,
          m.from_user_id AS fromUserId, m.to_user_id AS toUserId, m.deleted_by_from AS deleted
        FROM mizzed_reply_requests r JOIN messages m ON m.id=r.message_id
        WHERE r.sender_id=? AND r.request_id=?
      `).get(sender, requestId) as {
        contextId: number; fromUserId: number; toUserId: number; body: string; isRead: number; deleted: number;
      } | undefined;
      if (prior) {
        if (prior.deleted || prior.contextId !== post.id || prior.fromUserId !== sender ||
          prior.toUserId !== post.userId || prior.body !== body) return null;
        return { receipt: projectMizzedMessage({ ...prior, isRead: Boolean(prior.isRead) }, sender) };
      }
    }
    // The recipient, source and subject all come from the stored post.
    const message = storage.sendMessage(sender, post.userId, "MIZZED CONNECTION: " + post.title, body, {
      contextType: "MISSED_CONNECTION", contextId: post.id, contextLabel: post.title, deferPush: true,
    });
    storage.createMissedConnectionThread(message.threadId, post.id, post.userId, sender);
    if (requestId) {
      db.prepare("INSERT INTO mizzed_reply_requests(sender_id,request_id,message_id) VALUES(?,?,?)")
        .run(sender, requestId, message.id);
    }
    return { receipt: projectMizzedMessage(message, sender), message };
  }).immediate();
  if (result?.message) storage.scheduleMessagePush(result.message);
  return result?.receipt ?? null;
}
