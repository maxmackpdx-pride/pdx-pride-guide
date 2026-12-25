import type { Database } from "better-sqlite3";
import type { WorkItem, DeliveryScope, DeliveryMode } from "../shared/workInbox";
import { deliveryScopes } from "../shared/workInbox";

type Preference = { account: number; scope: DeliveryScope; mode: DeliveryMode; since: number; last: number };
export type WorkSender = (userId: number, scope: DeliveryScope, digest: boolean) => Promise<boolean>;
const day = 86_400_000;
export function scopeOf(item: WorkItem): DeliveryScope {
  if (item.target === "access" || item.target === "applications") return "administration";
  if (item.target === "gigz") return item.side === "hiring" ? "business" : "personal";
  return item.focus.startsWith("application-") ? "personal" : "business";
}

// Opt in separately for each context. Reading, resolving, or losing access removes
// an item from the candidate list, even when a digest has been waiting all day.
export function workDelivery(db: Database, visible: (id: number) => WorkItem[], send?: WorkSender) {
  db.exec(`CREATE TABLE IF NOT EXISTS hub_delivery(
    account INTEGER NOT NULL, scope TEXT NOT NULL, mode TEXT NOT NULL,
    since INTEGER NOT NULL,last INTEGER NOT NULL,PRIMARY KEY(account,scope));
    CREATE TABLE IF NOT EXISTS hub_delivery_log(
    account INTEGER NOT NULL, item TEXT NOT NULL, stamp INTEGER NOT NULL,
    PRIMARY KEY(account,item));`);
  function get(id: number) {
    const prefs: Record<DeliveryScope, DeliveryMode> = {
      personal: "regular",
      business: "regular",
      administration: "regular",
    };
    for (const row of db.prepare("SELECT scope,mode FROM hub_delivery WHERE account=?").all(id) as Preference[])
      prefs[row.scope] = row.mode;
    return prefs;
  }
  function update(id: number, scope: DeliveryScope, mode: DeliveryMode, now = Date.now()) {
    db.prepare(
      `INSERT INTO hub_delivery VALUES(?,?,?,?,?) ON CONFLICT(account,scope) DO UPDATE
      SET mode=excluded.mode,since=excluded.since,last=excluded.last WHERE mode!=excluded.mode`,
    ).run(id, scope, mode, now, now);
    return get(id);
  }
  const claim = db.transaction((id: number, scope: DeliveryScope, now: number) => {
    const pref = db.prepare("SELECT * FROM hub_delivery WHERE account=? AND scope=?").get(id, scope) as
      Preference | undefined;
    if (!pref || pref.mode === "regular") return;
    const eligible = visible(id).filter(
      (i) => scopeOf(i) === scope && !i.read && i.lane !== "asked" && Date.parse(i.at) >= pref.since,
    );
    // Time-sensitive actions bypass the digest clock, never a user's opt-out.
    const ready = pref.mode === "daily" && now - pref.last >= day;
    const recorded = db.prepare("SELECT 1 FROM hub_delivery_log WHERE account=? AND item=?");
    const priority = eligible.filter(i => i.urgency && !recorded.get(id, i.key));
    const digest = ready && !priority.length;
    const items = pref.mode==="immediate" || digest ? eligible : priority;
    const insert = db.prepare("INSERT OR IGNORE INTO hub_delivery_log VALUES(?,?,?)");
    const keys = items.filter((i) => insert.run(id, i.key, now).changes === 1).map((i) => i.key);
    if (keys.length) return { keys, digest };
  });
  let running = false;
  async function flush(now = Date.now()) {
    if (!send || running) return;
    running = true;
    try {
      const pending = db
        .prepare("SELECT account,scope FROM hub_delivery WHERE mode IN ('immediate','daily')")
        .all() as Preference[];
      for (const { account, scope } of pending) {
        if (!deliveryScopes.includes(scope)) continue;
        const batch = claim.immediate(account, scope, now);
        if (!batch) continue;
        const ok = await send(account, scope, batch.digest).catch(() => false);
        if (!ok) {
          const clear = db.prepare("DELETE FROM hub_delivery_log WHERE account=? AND item=? AND stamp=?");
          for (const k of batch.keys) clear.run(account, k, now);
        } else if (batch.digest) {
          db.prepare("UPDATE hub_delivery SET last=? WHERE account=? AND scope=? AND mode='daily'").run(
            now,
            account,
            scope,
          );
        }
      }
    } finally {
      running = false;
    }
  }
  return { get, update, flush };
}
