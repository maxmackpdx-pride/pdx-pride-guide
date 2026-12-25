import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { Express, RequestHandler } from "express";
import { z } from "zod";
import type { Message } from "@shared/schema";
import type { DecisionNotice, NoticeInput, NoticeSource } from "./decisionInbox";
import { sameOrigin } from "./mapSocialRoutes";
import type { IStorage } from "./storage";

type DB = Database.Database;
type Transport = Pick<IStorage, "resolveGuideAdminUser" | "sendMessage" | "scheduleMessagePush">;
type Pending = { id: string; actor: number; source: string; notice: string };
const deliveryPath = "/api/inbox/delivery";
const requestKey = z.string().uuid().optional();

function pushAfterCommit(transport: Transport, message: Message) {
  // An optional device alert cannot change the result of an Inbox write.
  try {
    transport.scheduleMessagePush(message);
  } catch {
    console.warn("[inbox] Device alert unavailable");
  }
}

/**
 * IN1. Domain writes stage the recipient notice in the same transaction.
 * Delivery only inserts the Inbox message and removes the pending item, atomically.
 * A crash on either side of commit leaves exactly one of those records.
 */
export function registerInboxDelivery(
  app: Express,
  db: DB,
  auth: RequestHandler,
  transport: Transport,
  inbox: DecisionNotice,
) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS inbox_pending_notices (
      id TEXT PRIMARY KEY, actor INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source TEXT NOT NULL, notice TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS inbox_pending_actor ON inbox_pending_notices(actor);
    CREATE TABLE IF NOT EXISTS inbox_message_requests (
      sender INTEGER NOT NULL, request_id TEXT NOT NULL, reply_to TEXT,
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      PRIMARY KEY(sender,request_id)
    )
  `);
  const find = db.prepare("SELECT * FROM inbox_pending_notices WHERE id=? AND actor=?");
  const clear = db.prepare("DELETE FROM inbox_pending_notices WHERE id=?");
  const add = db.prepare("INSERT INTO inbox_pending_notices(id,actor,source,notice) VALUES(?,?,?,?)");
  const pendingFor = db.prepare(`SELECT * FROM inbox_pending_notices WHERE actor=@actor
    AND json_extract(source,'$.kind')=@kind AND json_extract(source,'$.ref')=@ref
    AND json_extract(source,'$.revision')=@revision`);
  const active = db.prepare("SELECT 1 FROM users WHERE id=? AND status='active'");
  const checks: NonNullable<DecisionNotice["outbox"]>["checks"] = {};

  function current(row: Pending) {
    const source = JSON.parse(row.source) as NoticeSource;
    const notice = JSON.parse(row.notice) as NoticeInput;
    if (!active.get(row.actor) || !active.get(notice.to)) return;
    const title = checks[source.kind]?.(source, notice.to);
    if (title) return { title, notice };
  }

  const attempt = db.transaction((id: string, actor: number) => {
    const row = find.get(id, actor) as Pending | undefined;
    if (!row) return;
    const item = current(row);
    if (!item) {
      clear.run(id);
      return;
    }
    const sender = transport.resolveGuideAdminUser();
    if (!sender || sender.id === item.notice.to) throw Error("Sender unavailable");
    const { to, subject, body, thread, context, label } = item.notice;
    const message = transport.sendMessage(sender.id, to, subject, body, {
      threadId: thread,
      contextType: context,
      contextLabel: label ?? null,
      deferPush: true,
    });
    clear.run(id);
    return message;
  });

  function send(id: string, actor: number) {
    try {
      const message = attempt.immediate(id, actor);
      if (!message) return "unavailable";
      pushAfterCommit(transport, message);
      return "sent";
    } catch {
      return "pending";
    }
  }
  inbox.outbox = {
    checks,
    // Retry only the original failed recipients. send() checks access again
    // atomically with inserting the message and removing the pending record.
    pending(source) {
      return (pendingFor.all(source) as Pending[])
        .filter(row => current(row))
        .map(row => () => send(row.id, source.actor) !== "pending");
    },
    stage(source, notice) {
      const id = randomUUID();
      add.run(id, source.actor, JSON.stringify(source), JSON.stringify(notice));
      return () => send(id, source.actor) !== "pending";
    },
  };
  app.use(deliveryPath, auth, (req, res, next) => {
    res.set("Cache-Control", "private, no-store").vary("Cookie");
    if (!active.get(req.session.userId!)) return res.status(403).json({ error: "Inbox unavailable." });
    next();
  });
  app.get(deliveryPath, (req, res) => {
    const rows = db
      .prepare("SELECT * FROM inbox_pending_notices WHERE actor=? ORDER BY rowid DESC")
      .all(req.session.userId!) as Pending[];
    const items = rows.flatMap((row) => {
      const item = current(row);
      return item ? [{ id: row.id, title: item.title }] : [];
    });
    res.json({ items });
  });
  app.post(deliveryPath + "/:id/retry", (req, res) => {
    if (!sameOrigin(req) || !req.is("application/json"))
      return res.status(403).json({ error: "Open this update in Zaylist." });
    if (!z.object({}).strict().safeParse(req.body).success)
      return res.status(400).json({ error: "Only the saved update can be retried." });
    const outcome = send(String(req.params.id), req.session.userId!);
    if (outcome === "unavailable")
      return res.status(404).json({ error: "This update is no longer waiting." });
    if (outcome === "pending")
      return res.status(503).json({ error: "Your answer is saved. Delivery is still pending." });
    res.json({ ok: true });
  });
}

type SendArgs = Parameters<IStorage["sendMessage"]>;

/** A retried POST after a lost response must return the same message, not send another. */
export function sendInboxMessageOnce(
  db: DB,
  storage: Transport,
  key: unknown,
  ...args: SendArgs
): { message: Message } | { error: string; status: number } {
  const parsed = requestKey.safeParse(key);
  if (!parsed.success) return { error: "Invalid message key.", status: 400 } as const;
  const requestId = parsed.data;
  const [sender, to, subject, body, options] = args;
  const replyTo = options?.threadId ?? null;
  const result = db
    .transaction(() => {
      if (requestId) {
        const prior = db
          .prepare(
            `
        SELECT r.reply_to AS replyTo, m.id, m.from_user_id AS fromUserId, m.to_user_id AS toUserId,
          m.subject, m.body, m.is_read AS isRead, m.thread_id AS threadId, m.context_type AS contextType,
          m.context_id AS contextId, m.context_label AS contextLabel, m.created_at AS createdAt,
          m.deleted_by_from AS deletedByFrom, m.deleted_by_to AS deletedByTo
        FROM inbox_message_requests r JOIN messages m ON m.id=r.message_id
        WHERE r.sender=? AND r.request_id=?
      `,
          )
          .get(sender, requestId) as (Message & { replyTo: string | null }) | undefined;
        if (prior) {
          if (
            prior.deletedByFrom ||
            prior.fromUserId !== sender ||
            prior.toUserId !== to ||
            prior.replyTo !== replyTo ||
            prior.body !== body ||
            prior.subject !== subject ||
            prior.contextId !== (options?.contextId ?? null) ||
            prior.contextType !== (options?.contextType ?? "THREAD")
          )
            return null;
          const { replyTo: _replyTo, ...message } = prior;
          return {
            fresh: false,
            message: {
              ...message,
              isRead: !!message.isRead,
              deletedByFrom: !!message.deletedByFrom,
              deletedByTo: !!message.deletedByTo,
            },
          };
        }
      }
      const message = storage.sendMessage(sender, to, subject, body, { ...options, deferPush: true });
      if (requestId)
        db.prepare(
          "INSERT INTO inbox_message_requests(sender,request_id,reply_to,message_id) VALUES(?,?,?,?)",
        ).run(sender, requestId, replyTo, message.id);
      return { fresh: true, message };
    })
    .immediate();
  if (!result)
    return { error: "This message changed. Check Messages before sending again.", status: 409 } as const;
  if (result.fresh) pushAfterCommit(storage, result.message);
  return { message: result.message } as const;
}
