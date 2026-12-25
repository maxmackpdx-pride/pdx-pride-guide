import { randomUUID } from "node:crypto";
import type { Database } from "better-sqlite3";
import type { Express, RequestHandler } from "express";
import { isDemoAuthor } from "../shared/demo";
import { moderateFields } from "../shared/contentModeration";
import { validateGigPostContent } from "../shared/boardModeration";
import { gigDeskPath, type GigDeal, type GigRole, type GigTerms } from "../shared/gigAgreements";
import type { WorkItem } from "../shared/workInbox";

type Data = Record<string, unknown>;
type Row = {
  id: number;
  gig_id: number;
  title: string;
  thread_id: string;
  version: number;
  hiring_id: number;
  talent_id: number;
  hiring_name: string;
  talent_name: string;
  status: GigDeal["status"];
  turn: GigRole | null;
  response: string;
  active: string | null;
  pending: string | null;
  billing: GigDeal["billing"];
  last_action: string;
  actor_id: number | null;
  updated_at: string;
};
type MessageSender = (
  from: number,
  to: number,
  subject: string,
  body: string,
  opts: { threadId: string; contextType: "GIG"; contextId: number; contextLabel: string; deferPush: true },
) => unknown;

class DealError extends Error {
  constructor(
    public code: number,
    message: string,
  ) {
    super(message);
  }
}
const unavailable = () => new DealError(404, "This gig is unavailable.");
const stale = () => new DealError(409, "The agreement changed. Open the latest version.");
function field(value: unknown, limit: number, required = false) {
  const text = typeof value === "string" ? value.trim() : "";
  if ((required && !text) || text.length > limit)
    throw new DealError(400, "Check your response and try again.");
  return text;
}
function check(fields: Record<string, string>) {
  const error = validateGigPostContent({ description: Object.values(fields).join(" ") });
  if (error || moderateFields(fields).verdict === "BLOCK")
    throw new DealError(400, error || "Check your message against the house rules.");
}
function terms(body: Data): GigTerms {
  const value = {
    fee: field(body.fee, 80, true),
    callTime: field(body.callTime, 5, true),
    details: field(body.details, 500, true),
  };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value.callTime)) throw new DealError(400, "Select a call time.");
  check(value);
  return value;
}
const canTalk = `NOT EXISTS (SELECT 1 FROM member_blocks b
    WHERE (b.blocker_user_id=a.hiring_id AND b.blocked_user_id=a.talent_id)
       OR (b.blocker_user_id=a.talent_id AND b.blocked_user_id=a.hiring_id))`;
// Reassignment never transfers an application or pay history to a new poster.
function rows(db: Database, viewer: number, id: number | null = null) {
  return db
    .prepare(
      `SELECT a.*,g.title,h.username AS hiring_name,t.username AS talent_name,history.actor_id
    FROM gig_agreements a JOIN gig_posts g ON g.id=a.gig_id AND g.user_id=a.original_owner
    LEFT JOIN gig_agreement_history history ON history.agreement_id=a.id AND history.version=a.version
    JOIN users h ON h.id=a.hiring_id JOIN users t ON t.id=a.talent_id
    WHERE (a.hiring_id=? OR a.talent_id=?) AND (? IS NULL OR a.id=?) AND ${canTalk}
      AND (g.status='LIVE' OR (g.status='CLOSED' AND a.active IS NOT NULL))
    ORDER BY a.updated_at DESC,a.id DESC`,
    )
    .all(viewer, viewer, id, id) as Row[];
}
function view(a: Row, viewer: number): GigDeal {
  const role = a.hiring_id === viewer ? "hiring" : "talent";
  return {
    id: a.id,
    gigId: a.gig_id,
    threadId: a.thread_id,
    title: a.title,
    version: a.version,
    role,
    other: role === "hiring" ? a.talent_name : a.hiring_name,
    status: a.status,
    turn: a.turn,
    response: JSON.parse(a.response),
    active: a.active ? JSON.parse(a.active) : null,
    pending: a.pending ? JSON.parse(a.pending) : null,
    billing: a.billing,
    lastAction: a.last_action,
    updatedAt: a.updated_at,
  };
}

export function gigWorkItems(db: Database, userId: number): Omit<WorkItem, "read">[] {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='gig_agreements'").get()) return [];
  return rows(db, userId).map((a) => {
    const role = a.hiring_id === userId ? "hiring" : "talent";
    const lane = a.turn === role ? "answer" : a.turn ? "asked" : "receipt";
    const title = a.turn
      ? a.pending
        ? a.active
          ? "Gigz change request"
          : "Gigz offer"
        : a.billing !== "NONE"
          ? "Gigz payment update"
          : a.status === "QUOTED"
            ? "Gigz quote"
            : "Gigz application"
      : a.last_action === "decline" && a.active
        ? "Original Gigz terms kept"
        : a.status === "BOOKED"
          ? "Gigz booking confirmed"
          : "Gigz response updated";
    return {
      key: "gig-" + a.id + "-" + a.version,
      target: "gigz",
      side: role,
      focus: "gig-" + a.id,
      lane,
      title,
      at: a.updated_at,
      // Only alert the other party about a confirmed booking or a change to it.
      ...(a.active && a.actor_id != null && a.actor_id !== userId &&
        (a.pending || a.last_action === "accept" || a.last_action === "decline")
        ? { urgency: a.last_action === "accept" ? "approval" as const : "urgent-change" as const }
        : {}),
    };
  });
}

export function registerGigAgreements(
  app: Express, db: Database, auth: RequestHandler, send: MessageSender,
  publicEvent?: (gigId: number, ownerId: number) => GigDeal["event"],
) {
  db.exec(`CREATE TABLE IF NOT EXISTS gig_agreements (
    id INTEGER PRIMARY KEY AUTOINCREMENT, gig_id INTEGER NOT NULL, original_owner INTEGER NOT NULL,
    hiring_id INTEGER NOT NULL, talent_id INTEGER NOT NULL, thread_id TEXT NOT NULL UNIQUE,
    response TEXT NOT NULL, status TEXT NOT NULL, turn TEXT, active TEXT, pending TEXT,
    version INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL, last_action TEXT NOT NULL,
    billing TEXT NOT NULL DEFAULT 'NONE', CHECK (hiring_id != talent_id),
    UNIQUE(gig_id,hiring_id,talent_id));
    CREATE INDEX IF NOT EXISTS gig_agreements_hiring ON gig_agreements(hiring_id);
    CREATE INDEX IF NOT EXISTS gig_agreements_talent ON gig_agreements(talent_id);
    CREATE TABLE IF NOT EXISTS gig_agreement_history (
      agreement_id INTEGER NOT NULL, version INTEGER NOT NULL, actor_id INTEGER NOT NULL,
      action TEXT NOT NULL, active TEXT, pending TEXT, at TEXT NOT NULL,
      PRIMARY KEY(agreement_id,version));`);
  function record(actor: number, id: number, action: string, message: string) {
    const a = rows(db, actor, id)[0];
    if (!a) throw unavailable();
    db.prepare("INSERT INTO gig_agreement_history VALUES (?,?,?,?,?,?,?)").run(
      id,
      a.version,
      actor,
      action,
      a.active,
      a.pending,
      a.updated_at,
    );
    // One existing private conversation. Work inbox handles the actionable alert.
    // Do not send the quote or message text to an external notification channel.
    send(actor, a.hiring_id === actor ? a.talent_id : a.hiring_id, "Gigz · " + a.title, message, {
      threadId: a.thread_id,
      contextType: "GIG",
      contextId: a.gig_id,
      contextLabel: a.title,
      deferPush: true,
    });
    return view(a, actor);
  }
  function start(actor: number, gigId: number, body: Data) {
    const g = db
      .prepare(
        `SELECT g.user_id,g.post_type,g.name,u.username FROM gig_posts g
      JOIN users u ON u.id=g.user_id WHERE g.id=? AND g.status='LIVE'`,
      )
      .get(gigId) as { user_id: number; post_type: string; name: string; username: string } | undefined;
    if (!g || g.user_id === actor || isDemoAuthor({ username: g.username, displayName: g.name }))
      throw unavailable();
    const invite = g.post_type === "LOOKING_FOR_WORK";
    const [hiring, talent] = invite ? [actor, g.user_id] : [g.user_id, actor];
    const existing = db
      .prepare(`SELECT id FROM gig_agreements WHERE gig_id=? AND hiring_id=? AND talent_id=?`)
      .get(gigId, hiring, talent) as { id: number } | undefined;
    const action = body.action;
    if (invite ? action !== "offer" : action !== "apply" && action !== "quote")
      throw new DealError(400, "Choose a valid response.");
    const pending = invite ? terms(body) : null;
    const response = {
      message: pending?.details ?? field(body.message, 500, true),
      availability: field(body.availability, 120, action === "apply"),
      fee: field(body.fee, 80, action === "quote"),
    };
    check(response);
    const status = invite ? "OFFERED" : action === "apply" ? "APPLIED" : "QUOTED";
    if (existing) {
      const previous = rows(db, actor, existing.id)[0];
      if (!previous) throw unavailable();
      // The same network request can be retried safely. A changed application
      // must not appear sent when the original response is already on file.
      if (
        previous.status !== status ||
        previous.response !== JSON.stringify(response) ||
        previous.pending !== (pending ? JSON.stringify(pending) : null)
      )
        throw new DealError(409, "You already responded to this post. Open Gigz in Manage to continue.");
      return view(previous, actor);
    }
    const thread = "gigz-" + randomUUID();
    const id = Number(
      db
        .prepare(
          `INSERT INTO gig_agreements(gig_id,original_owner,hiring_id,talent_id,
      thread_id,response,status,turn,pending,updated_at,last_action) VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .run(
          gigId,
          g.user_id,
          hiring,
          talent,
          thread,
          JSON.stringify(response),
          status,
          invite ? "talent" : "hiring",
          pending ? JSON.stringify(pending) : null,
          new Date().toISOString(),
          String(action),
        ).lastInsertRowid,
    );
    return record(
      actor,
      id,
      String(action),
      [
        invite ? "Private offer" : action === "apply" ? "Application" : "Private quote",
        response.fee,
        response.availability,
        pending?.callTime,
        response.message,
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }

  function change(actor: number, id: number, body: Data) {
    const a = rows(db, actor, id)[0];
    if (!a) throw unavailable();
    if (a.version !== body.version || ["WITHDRAWN", "DECLINED"].includes(a.status)) throw stale();
    const role = a.hiring_id === actor ? "hiring" : "talent";
    const other = role === "hiring" ? "talent" : "hiring";
    const action = String(body.action);
    let { status, active, pending, billing, turn } = a;
    let note = "";
    if (action === "offer" || action === "counter" || action === "revise") {
      if (billing !== "NONE" || status === "COMPLETED") throw stale();
      if (action === "offer" && (role !== "hiring" || pending || active || turn !== role)) throw stale();
      if (action === "counter" && (!pending || turn !== role)) throw stale();
      if (action === "revise" && (!active || pending || turn)) throw stale();
      const next = terms(body);
      pending = JSON.stringify(next);
      if (pending === active || pending === a.pending) throw new DealError(400, "Change at least one term.");
      if (!active) status = "OFFERED";
      turn = other;
      note = [active ? "Proposed change" : "Private offer", next.fee, next.callTime, next.details].join("\n");
    } else if (action === "accept" && pending && turn === role) {
      // Proposing is agreement by the sender. Only the other party can accept.
      active = pending;
      pending = null;
      status = "BOOKED";
      turn = null;
      note = "Both parties agreed. Open Gigz for the confirmed terms.";
    } else if (action === "decline" && turn === role && billing === "NONE") {
      pending = null;
      status = active ? "BOOKED" : "DECLINED";
      turn = null;
      note = active ? "The original terms remain in effect." : "The request was declined.";
    } else if (action === "withdraw" && !active && turn === other) {
      pending = null;
      status = "WITHDRAWN";
      turn = null;
      note = "The request was withdrawn.";
    } else if (
      action === "invoice" &&
      role === "talent" &&
      status === "BOOKED" &&
      !pending &&
      billing === "NONE"
    ) {
      billing = "INVOICED";
      turn = "hiring";
      note = "Payment requested for the agreed fee.";
    } else if (action === "sent" && role === "hiring" && billing === "INVOICED") {
      billing = "SENT";
      turn = "talent";
      note = "Hiring marked payment sent. Please confirm when received.";
    } else if (action === "received" && role === "talent" && billing === "SENT") {
      billing = "RECEIVED";
      turn = null;
      status = "COMPLETED";
      note = "Payment confirmed by talent. Gig complete.";
    } else if (
      action === "complete" &&
      active &&
      !pending &&
      billing === "NONE" &&
      status === "BOOKED" &&
      role === "talent"
    ) {
      status = "COMPLETED";
      turn = null;
      note = "Talent marked this gig complete.";
    } else throw stale();
    db.prepare(
      `UPDATE gig_agreements SET active=?,pending=?,turn=?,status=?,billing=?,last_action=?,
      version=version+1,updated_at=? WHERE id=?`,
    ).run(active, pending, turn, status, billing, action, new Date().toISOString(), id);
    return record(actor, id, action, note);
  }

  const privateResponse: RequestHandler = (_req, res, next) => {
    res.set("Cache-Control", "private, no-store").vary("Cookie");
    next();
  };
  const write =
    (fn: typeof change): RequestHandler =>
    (req, res, next) => {
      try {
        const actor = req.session.userId!;
        const id = Number(req.params.id);
        if (!Number.isSafeInteger(id) || id < 1) throw unavailable();
        res.json(db.transaction(() => fn(actor, id, req.body ?? {})).immediate());
      } catch (e) {
        if (e instanceof DealError) return void res.status(e.code).json({ error: e.message });
        next(e);
      }
    };
  app.get(gigDeskPath, auth, privateResponse, (req, res) => {
    const user = req.session.userId!;
    // Resolve the current public occurrence only after filtering by parties and blocks.
    res.json({ items: rows(db, user).map((row) => ({
      ...view(row, user),
      event: publicEvent?.(row.gig_id, row.hiring_id),
    })) });
  });
  app.post("/api/gigs/:id/applications", auth, privateResponse, write(start));
  app.post(gigDeskPath + "/:id", auth, privateResponse, write(change));
}
