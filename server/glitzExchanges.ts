import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { Express, RequestHandler } from "express";
import { z } from "zod";
import { moderateFields } from "@shared/contentModeration";
import { artworkPattern, exchangesPath, type Exchange, type ExchangeBoard } from "@shared/glitzExchanges";
import { isDemoAuthor } from "@shared/demo";
import type { IStorage } from "./storage";
import type { createBoardArchive } from "./boardArchive";
import { sameOrigin } from "./mapSocialRoutes";

const boards = {
  sellz: { table: "sellz", context: "SELLZ", selected: "RESERVED", open: "'ACTIVE'" },
  giftz: {
    table: "gifting",
    context: "GIFTING",
    selected: "PICKUP_PENDING",
    open: "'OPEN','THREE_INTERESTED','POSTER_CHOOSING','REOPENED'",
  },
} as const;
const base = z.object({
  board: z.enum(["sellz", "giftz"]),
  interestId: z.number().int().positive(),
  revision: z.string().uuid().nullable(),
});
const change = z.discriminatedUnion("action", [
  base
    .extend({
      action: z.literal("suggest"),
      point: z.string().trim().min(3).max(180),
      at: z.number().int().safe(),
    })
    .strict(),
  base.extend({ action: z.literal("confirm") }).strict(),
  base.extend({ action: z.literal("change") }).strict(),
  base.extend({ action: z.literal("cancel") }).strict(),
  base.extend({ action: z.literal("received") }).strict(),
]);
type Row = Omit<Exchange, "owner" | "peer" | "market" | "board"> & {
  giver: number;
  recipient: number;
  giverName: string;
  recipientName: string;
  displayName: string;
  category: string;
};
class Rejected extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
const stale = () => new Rejected(409, "This pickup changed. Review the latest details before continuing.");

export function registerGlitzExchanges(
  app: Express,
  db: Database.Database,
  auth: RequestHandler,
  store: IStorage,
  archive: ReturnType<typeof createBoardArchive>,
  now = Date.now,
) {
  // The meeting point never enters a public post, message, push or map feed.
  db.exec(`CREATE TABLE IF NOT EXISTS glitz_exchanges (
    board TEXT NOT NULL,post_id INTEGER NOT NULL,interest_id INTEGER NOT NULL,
    revision TEXT NOT NULL,state TEXT NOT NULL,point TEXT,at_ms INTEGER,
    PRIMARY KEY(board,interest_id)
  );
  CREATE INDEX IF NOT EXISTS exchange_by_post ON glitz_exchanges(board,post_id);`);
  for (const [board, { table, selected, open }] of Object.entries(boards)) {
    db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_exchange_end AFTER UPDATE OF status,selected_interest_id ON ${table}_posts
      BEGIN
        DELETE FROM glitz_exchanges WHERE board='${board}' AND post_id=old.id
          AND (new.status NOT IN (${open},'${selected}') OR
            (new.status='${selected}' AND interest_id IS NOT new.selected_interest_id) OR
            (old.status='${selected}' AND new.status!='${selected}'));
      END;
      CREATE TRIGGER IF NOT EXISTS ${table}_exchange_remove AFTER DELETE ON ${table}_posts
      BEGIN DELETE FROM glitz_exchanges WHERE board='${board}' AND post_id=old.id; END;
      CREATE TRIGGER IF NOT EXISTS ${table}_exchange_response AFTER DELETE ON ${table}_interests
      BEGIN DELETE FROM glitz_exchanges WHERE board='${board}' AND interest_id=old.id; END;`);
  }
  function rows(board: ExchangeBoard, user: number, id: number | null = null) {
    const { table, open, selected, context } = boards[board];
    return (
      db
        .prepare(
          `SELECT p.id AS postId,p.title,p.category,${board === "sellz" ? "p.price_cents" : "NULL"} AS priceCents,
      p.user_id AS giver,owner.username AS giverName,owner.display_name AS displayName,
      i.id AS interestId,i.user_id AS recipient,buyer.username AS recipientName,
      coalesce(x.state,'contact') AS state,x.revision,x.point,x.at_ms AS at,
      (SELECT m.thread_id FROM messages m WHERE m.context_type='${context}' AND m.context_id=p.id
       AND m.from_user_id=i.user_id AND m.to_user_id=p.user_id AND m.created_at>=i.created_at
       ORDER BY m.id LIMIT 1) AS threadId
      FROM ${table}_interests i JOIN ${table}_posts p ON i.post_id=p.id
      JOIN users owner ON owner.id=p.user_id AND owner.status='active' AND coalesce(owner.shadow_banned,0)=0
      JOIN users buyer ON buyer.id=i.user_id AND buyer.status='active' AND coalesce(buyer.shadow_banned,0)=0
      LEFT JOIN glitz_exchanges x ON x.board='${board}' AND x.interest_id=i.id AND x.post_id=p.id
      WHERE (@id IS NULL OR @id=i.id) AND (p.user_id=@user OR i.user_id=@user) AND i.user_id!=p.user_id
      ${board === "giftz" ? "AND p.post_type='GIFT'" : ""}
      AND ((p.status IN (${open}) AND p.selected_interest_id IS NULL AND i.status='INTERESTED'
        AND (p.expires_at IS NULL OR p.expires_at>@time))
        OR (p.status='${selected}' AND p.selected_interest_id=i.id AND i.status='SELECTED' AND x.state='confirmed'))`,
        )
        .all({ user, id, time: new Date(now()).toISOString() }) as Row[]
    ).filter(
      (r) =>
        r.threadId &&
        !isDemoAuthor({ username: r.giverName, displayName: r.displayName }) &&
        !store.isMemberInteractionBlocked(r.giver, r.recipient),
    );
  }
  app.get(exchangesPath, auth, (req, res) => {
    const user = req.session.userId!;
    res.set("Cache-Control", "private, no-store").vary("Cookie");
    const payload: Exchange[] = [];
    for (const board of ["sellz", "giftz"] as const)
      for (const row of rows(board, user)) {
        const { postId, interestId, title, priceCents, threadId, state, revision, point, at } = row;
        const owner = row.giver === user;
        const market = board === "sellz" && artworkPattern.test(title + " " + row.category) ? "artitz" : board;
        payload.push({
          board,
          market,
          postId,
          interestId,
          title,
          priceCents,
          owner,
          threadId,
          state,
          revision,
          point,
          at,
          peer: owner ? row.recipientName : row.giverName,
        });
      }
    res.json(payload.sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity)));
  });
  app.post(exchangesPath, auth, (req, res) => {
    res.set("Cache-Control", "private, no-store").vary("Cookie");
    if (!sameOrigin(req) || !req.is("application/json"))
      return res.status(403).json({ error: "Open your exchange in Zaylist." });
    const input = change.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: "Check the pickup details." });
    const data = input.data;
    const { action, board, interestId, revision } = data;
    const user = req.session.userId!;
    const { table, context, selected } = boards[board];
    try {
      const message = db
        .transaction(() => {
          const item = rows(board, user, interestId)[0];
          if (!item) throw new Rejected(404, "This exchange is unavailable.");
          const { postId, threadId, title, giver, recipient, state } = item;
          if (revision !== item.revision) throw stale();
          if (action !== "cancel" && user !== (action === "suggest" ? giver : recipient))
            throw new Rejected(403, "This action belongs to the other participant.");
          let body: string;
          switch (action) {
            case "suggest":
              if (
                state !== "contact" &&
                state !== "change" &&
                !(state === "suggested" && item.at && item.at <= now())
              )
                throw stale();
              if (
                data.at <= now() ||
                !Number.isFinite(new Date(data.at).getTime()) ||
                moderateFields({ point: data.point }).verdict !== "ALLOW"
              )
                throw new Rejected(400, "Choose a future time and a public meeting point.");
              db.prepare(
                `INSERT OR REPLACE INTO glitz_exchanges(board,post_id,interest_id,state,point,at_ms,revision)
              VALUES (?,?,?,'suggested',?,?,?)`,
              ).run(board, postId, interestId, data.point, data.at, randomUUID());
              body = "I suggested a pickup. Review the time and meeting point here.";
              break;
            case "change":
              if (state !== "suggested") throw stale();
              db.prepare(
                "UPDATE glitz_exchanges SET state='change',point=NULL,at_ms=NULL,revision=? WHERE board=? AND interest_id=?",
              ).run(randomUUID(), board, interestId);
              body = "Can we change the pickup? Let’s find a different time or place here.";
              break;
            case "confirm": {
              if (state !== "suggested" || !item.at || item.at <= now()) throw stale();
              db.prepare(
                "UPDATE glitz_exchanges SET state='confirmed',revision=? WHERE board=? AND interest_id=?",
              ).run(randomUUID(), board, interestId);
              // The selected post stops other acceptances. Preserve the other
              // requests so the owner can offer a fresh pickup after cancellation.
              db.prepare(`UPDATE ${table}_interests SET status='SELECTED' WHERE id=?`).run(interestId);
              db.prepare(`UPDATE ${table}_posts SET selected_interest_id=?,status=? WHERE id=?`).run(
                interestId,
                selected,
                postId,
              );
              body = "Pickup confirmed. Only the two of us can see the agreed meeting point.";
              break;
            }
            case "cancel":
              if (state !== "confirmed") throw stale();
              if (board === "sellz") store.setSellzStatus(postId, giver, "ACTIVE");
              else store.reopenGiftingPost(postId, giver);
              body = "Pickup cancelled. The listing is available again.";
              break;
            case "received":
              if (state !== "confirmed") throw stale();
              archive.archive(board, postId, giver);
              body = "Item received. The handoff is complete and the listing is archived.";
              break;
          }
          const sent = store.sendMessage(user, user === giver ? recipient : giver, title, body, {
            threadId,
            contextType: context,
            contextId: postId,
            contextLabel: title,
            deferPush: true,
          });
          if (action === "confirm")
            db.prepare(
              "INSERT OR REPLACE INTO pickup_notices(board,interest_id,body,message_id) VALUES (?,?,'',?)",
            ).run(context, interestId, sent.id);
          return sent;
        })
        .immediate();
      store.scheduleMessagePush(message);
      res.json({ ok: true });
    } catch (error) {
      if (error instanceof Rejected) return res.status(error.status).json({ error: error.message });
      throw error;
    }
  });
}
