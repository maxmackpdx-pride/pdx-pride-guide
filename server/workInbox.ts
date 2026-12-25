import { z } from "zod";
import { deliveryModes, deliveryScopes } from "../shared/workInbox";
import { workDelivery, type WorkSender } from "./workDelivery";
import { gigWorkItems } from "./gigAgreements";
import type { Database } from "better-sqlite3";
import type { Express, Request, RequestHandler } from "express";
import { workHeadline, workPath, type WorkItem } from "../shared/workInbox";
import type { housingManagement } from "./housing/management";

type Management = ReturnType<typeof housingManagement>;
type Grant = { id: number; status: string; updatedAt: string; version: number };
type Receipt = { id: number; itemId: number; kind: string; status: string; at: string; read: boolean };
type Change = { id: number; unitId: number; observedAt: string };

// The task itself stays with its domain. This table only records a person's
// read position. Never infer permission, task state or recipient lists from it.
export function workInbox(db: Database, management: Management) {
  db.exec(`CREATE TABLE IF NOT EXISTS hub_work_seen (
    account INTEGER NOT NULL, item TEXT NOT NULL, opened_at INTEGER NOT NULL,
    PRIMARY KEY(account,item)
  )`);
  function visible(userId: number, owner: boolean) {
    const items = new Map<string, WorkItem>();
    const seen = new Set(
      (db.prepare("SELECT item FROM hub_work_seen WHERE account=?").all(userId) as { item: string }[]).map(
        (r) => r.item,
      ),
    );
    function add(item: Omit<WorkItem, "read">, read = false) {
      items.set(item.key, { ...item, read: read || seen.has(item.key) || item.lane === "asked" });
    }
    const pending = db
      .prepare(
        "SELECT id,user_id,created_at FROM property_manager_applications WHERE status='PENDING' AND (?=1 OR user_id=?)",
      )
      .all(+owner, userId) as { id: number; user_id: number; created_at: string }[];
    for (const a of pending) {
      if (owner)
        add({
          key: "application-" + a.id,
          title: "Review manager application",
          at: a.created_at,
          lane: "answer",
          target: "applications",
          focus: "application-" + a.id,
        });
      else
        add({
          key: "my-application-" + a.id,
          title: "Manager application sent",
          at: a.created_at,
          lane: "asked",
          target: "properties",
          focus: "application-" + a.id,
        });
    }
    if (owner) {
      const requests = db
        .prepare("SELECT id,version,updated_at AS updatedAt FROM housing_pm_grants WHERE status='PENDING'")
        .all() as Grant[];
      for (const g of requests)
        add({
          key: "grant-" + g.id + "-" + g.version,
          title: "Review building access",
          at: g.updatedAt,
          lane: "answer",
          target: "access",
          focus: "grant-" + g.id,
        });
    }
    const current = db
      .prepare(
        "SELECT id FROM property_managers WHERE user_id=? AND status='active' AND NULLIF(trim(verified_at),'') IS NOT NULL",
      )
      .get(userId);
    const proof = new Set<number>();
    if (current) {
      const data = management.dashboard(userId);
      for (const g of data.grants as Grant[]) {
        if (g.status === "PROOF") proof.add(g.id);
        if (g.status === "PENDING" || g.status === "PROOF")
          add({
            key: "my-grant-" + g.id + "-" + g.version,
            title: g.status === "PROOF" ? "Add proof of building access" : "Building access requested",
            at: g.updatedAt,
            lane: g.status === "PROOF" ? "answer" : "asked",
            target: "properties",
            focus: "grant-" + g.id,
          });
      }
      for (const u of data.units) {
        const v = u.vacancy;
        if (!v || v.stage === "current") continue;
        const final = v.stage === "grace";
        add({
          key: "vacancy-" + u.id + "-" + v.start + "-" + v.stage,
          title: final ? "Confirm before your unit is hidden" : "Check unit availability",
          at: final ? v.due : v.reminder,
          lane: "answer",
          target: "properties",
          focus: "unit-" + u.id,
          ...(final ? { urgency: "approval" as const } : {}),
        });
      }
      for (const o of data.observations as Change[])
        add({
          key: "change-" + o.id,
          title: "Review a listing change",
          at: o.observedAt,
          lane: "answer",
          target: "properties",
          focus: "change-" + o.id,
        });
    }
    for (const r of management.receipts(userId) as unknown as Receipt[]) {
      // The proof task already serves as the alert for this revision.
      if (r.status === "PROOF" || (r.kind === "grant" && proof.has(r.itemId) && !r.read)) continue;
      add(
        {
          key: "receipt-" + r.id,
          title:
            (r.kind === "grant" ? "Building access · " : "Manager application · ") + workHeadline(r.status),
          lane: "receipt",
          at: r.at,
          target: "properties",
          focus: r.kind + "-" + r.itemId,
          ...(r.status === "REVOKED" || r.status === "SUSPENDED" ? { urgency: "urgent-change" as const } : {}),
        },
        r.read,
      );
    }
    for (const item of gigWorkItems(db, userId)) add(item);
    return [...items.values()].sort(
      (a, b) => Date.parse(b.at) - Date.parse(a.at) || a.key.localeCompare(b.key),
    );
  }
  const open = db.transaction((user: number, owner: boolean, key: string) => {
    const item = visible(user, owner).find((row) => row.key === key);
    if (!item) return null;
    if (item.lane === "receipt" && item.key.startsWith("receipt-"))
      management.read(user, Number(item.key.slice(8)));
    else if (!item.read)
      db.prepare("INSERT OR IGNORE INTO hub_work_seen VALUES(?,?,?)").run(user, key, Date.now());
    return { ...item, read: true };
  });
  return { visible, open };
}

export function registerWorkInbox(
  app: Express,
  db: Database,
  auth: RequestHandler,
  owner: (req: Request) => boolean,
  management: Management,
  membership: (id: number) => { owner: boolean; active: boolean },
  send?: WorkSender,
) {
  const work = workInbox(db, management);
  const delivery = workDelivery(
    db,
    (id) => {
      const access = membership(id);
      return access.active ? work.visible(id, access.owner) : [];
    },
    send,
  );
  if (send) {
    const timer = setInterval(
      () => void delivery.flush().catch(() => console.warn("[hub] Delivery cycle failed")),
      30_000,
    );
    timer.unref();
  }
  app.use(workPath, (_req, res, next) => {
    res.set("Cache-Control", "private, no-store").vary("Cookie");
    next();
  });
  app.get(workPath + "/delivery", auth, (req, res) => {
    res.json(delivery.get(req.session.userId!));
  });
  app.patch(workPath + "/delivery", auth, (req, res) => {
    const input = z
      .object({ scope: z.enum(deliveryScopes), mode: z.enum(deliveryModes) })
      .strict()
      .safeParse(req.body);
    if (!input.success) return void res.status(400).json({ error: "Choose a delivery option." });
    if (input.data.scope === "administration" && !owner(req))
      return void res.status(403).json({ error: "Owner only" });
    res.json(delivery.update(req.session.userId!, input.data.scope, input.data.mode));
  });
  app.get(workPath, auth, (req, res) => {
    res.json({ items: work.visible(req.session.userId!, owner(req)) });
  });
  app.post(workPath + "/open", auth, (req, res) => {
    const item = work.open.immediate(req.session.userId!, owner(req), req.body?.key);
    if (!item) return void res.status(404).json({ error: "This request is no longer available." });
    res.json(item);
  });
}
