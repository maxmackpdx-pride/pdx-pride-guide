import { expireManagedVacancies, installVacancyClock, VACANCY_WINDOW, vacancySchedule } from "./vacancy";
import type { Database } from "better-sqlite3";
import { managedPropertyNameKey } from "../../shared/housing";
import { updateHousingPost } from "./store";

type Body = Record<string, unknown>;
type Manager = {
  id: number;
  user_id: number;
  company: string;
  site_domain: string;
  membership_status: string;
};
type Grant = {
  id: number;
  manager_id: number;
  building: string;
  building_key: string;
  company_key: string;
  status: string;
  version: number;
};
type Scope = Pick<Grant, "building_key" | "company_key">;
type Unit = Scope & {
  id: number;
  version: number;
  status: string;
  hidden: number;
  gone: number;
  updated_at: string;
  rent: string | null;
  deposit: string | null;
  fees: string | null;
  vacancy_until: string | null;
  vacancy_started_ms: number | null;
  vacancy_expired: number;
};
export class ManagementError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const now = () => new Date().toISOString();
const unavailable = () => new ManagementError(403, "This item is unavailable.");
const stale = () => new ManagementError(409, "This item has changed. Refresh and review it again.");
function required(value: unknown, max: number, message: string): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max)
    throw new ManagementError(400, message);
  return value.trim();
}
function amount(value: unknown): string | null {
  return value == null || value === "" ? null : required(value, 80, "Check the amount.");
}
function companyKey(pm: Manager) {
  // A matching company label on another website is not a shared staff identity.
  return JSON.stringify([managedPropertyNameKey(pm.company || ""), pm.site_domain?.toLowerCase() || ""]);
}
function webUrl(value: unknown, allowedDomain?: string) {
  const raw = required(value, 500, "Include a full website link.");
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^www\./, "");
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (allowedDomain === undefined ||
        (allowedDomain && (host === allowedDomain || host.endsWith("." + allowedDomain))))
    )
      return url.href;
  } catch {
    /* Invalid input */
  }
  throw new ManagementError(400, "Check the website link and use https.");
}

/**
 * The original housing post remains the single public record. These tables attach
 * authority and history to it. Legacy posts are not auto-assigned to a building.
 * Operations are synchronous inside the route's IMMEDIATE transaction.
 */
export function housingManagement(db: Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS housing_pm_grants (
      id INTEGER PRIMARY KEY, manager_id INTEGER NOT NULL, building TEXT NOT NULL,
      building_key TEXT NOT NULL, company_key TEXT NOT NULL, proof TEXT NOT NULL, feedback TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING', version INTEGER NOT NULL DEFAULT 1,
      reviewed_by INTEGER, updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS housing_pm_open_grant
      ON housing_pm_grants(manager_id, building_key) WHERE status NOT IN ('DECLINED','REVOKED');
    CREATE INDEX IF NOT EXISTS housing_pm_scope ON housing_pm_grants(building_key,company_key,status);
    CREATE TABLE IF NOT EXISTS housing_pm_units (
      post_id INTEGER PRIMARY KEY, building_key TEXT NOT NULL, company_key TEXT NOT NULL,
      fees TEXT, vacancy_until TEXT, vacancy_started_ms INTEGER, vacancy_expired INTEGER NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS housing_pm_inventory ON housing_pm_units(building_key,company_key);
    CREATE TABLE IF NOT EXISTS housing_pm_sources (
      id INTEGER PRIMARY KEY, building_key TEXT NOT NULL, company_key TEXT NOT NULL,
      url TEXT NOT NULL, approved_by INTEGER NOT NULL, approved_at TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1
    );
    CREATE UNIQUE INDEX IF NOT EXISTS housing_pm_live_source
      ON housing_pm_sources(building_key,company_key) WHERE active=1;
    CREATE TABLE IF NOT EXISTS housing_pm_observations (
      id INTEGER PRIMARY KEY, source_id INTEGER NOT NULL, post_id INTEGER NOT NULL,
      version INTEGER NOT NULL, field TEXT NOT NULL, previous TEXT, value TEXT NOT NULL,
      observed_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PENDING',
      UNIQUE(source_id,post_id,field,observed_at)
    );
    CREATE INDEX IF NOT EXISTS housing_pm_pending ON housing_pm_observations(post_id,status);
    CREATE TABLE IF NOT EXISTS housing_pm_receipts (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, kind TEXT NOT NULL, item_id INTEGER NOT NULL,
      version INTEGER NOT NULL, status TEXT NOT NULL, at TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0,
      UNIQUE(user_id,kind,item_id,version)
    );
    CREATE TABLE IF NOT EXISTS housing_pm_history (
      id INTEGER PRIMARY KEY, actor INTEGER NOT NULL, kind TEXT NOT NULL, item_id INTEGER NOT NULL,
      action TEXT NOT NULL, at TEXT NOT NULL, details TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS housing_pm_history_item ON housing_pm_history(kind,item_id,id);
  `);

  function receipt(userId: number, kind: "grant" | "application", id: number, status: string, version = 1) {
    db.prepare(
      `INSERT OR IGNORE INTO housing_pm_receipts(user_id,kind,item_id,version,status,at)
      VALUES (?,?,?,?,?,?)`,
    ).run(userId, kind, id, version, status, now());
  }
  function receipts(userId: number) {
    const rows = db
      .prepare(
        `SELECT id,kind,item_id AS itemId,status,at,seen FROM housing_pm_receipts
      WHERE user_id=? ORDER BY id DESC`,
      )
      .all(userId) as { seen: number }[];
    return rows.map(({ seen, ...row }) => ({ ...row, read: !!seen }));
  }
  function read(userId: number, id: number) {
    if (!db.prepare("UPDATE housing_pm_receipts SET seen=1 WHERE id=? AND user_id=?").run(id, userId).changes)
      throw unavailable();
    return { id, read: true };
  }
  function resolveDesk(kind: "grant" | "application", id: number) {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='owner_desk_items'").get()) return;
    db.prepare(
      `UPDATE owner_desk_items SET status='RESOLVED',resolved_at=?
      WHERE kind=? AND status='OPEN' AND json_valid(meta_json) AND json_extract(meta_json,?)=?`,
    ).run(now(), "property_manager_" + kind, "$." + kind + "Id", id);
  }
  function log(actor: number, kind: string, id: number, action: string, details: object = {}) {
    db.prepare("INSERT INTO housing_pm_history(actor,kind,item_id,action,at,details) VALUES(?,?,?,?,?,?)").run(
      actor,
      kind,
      id,
      action,
      now(),
      JSON.stringify(details),
    );
  }
  function manager(userId: number) {
    const pm = db
      .prepare(
        `SELECT * FROM property_managers WHERE user_id=? AND status='active'
      AND NULLIF(trim(verified_at),'') IS NOT NULL`,
      )
      .get(userId) as Manager | undefined;
    if (!pm) throw unavailable();
    return pm;
  }
  function grant(id: number) {
    const g = db.prepare("SELECT * FROM housing_pm_grants WHERE id=?").get(id) as Grant | undefined;
    if (!g) throw unavailable();
    return g;
  }
  function canAccess(userId: number, scope: Scope, publish = false) {
    const pm = manager(userId);
    if (
      companyKey(pm) !== scope.company_key ||
      (publish && pm.membership_status === "lapsed") ||
      !db
        .prepare(
          `SELECT 1 FROM housing_pm_grants WHERE manager_id=? AND building_key=?
          AND company_key=? AND status='APPROVED'`,
        )
        .get(pm.id, scope.building_key, scope.company_key)
    )
      throw unavailable();
    return pm;
  }

  function request(userId: number, body: Body) {
    const pm = manager(userId);
    const building = required(body.building, 120, "Enter the building name.");
    const key = managedPropertyNameKey(building);
    const proof = required(body.proof, 2000, "Include proof of your authority for this building.");
    const exists = db
      .prepare(
        `SELECT id FROM housing_pm_grants WHERE manager_id=? AND building_key=?
      AND status NOT IN ('DECLINED','REVOKED')`,
      )
      .get(pm.id, key) as { id: number } | undefined;
    if (exists) return { id: exists.id, alreadyRequested: true };
    const id = Number(
      db
        .prepare(
          `INSERT INTO housing_pm_grants(manager_id, building, building_key, company_key, proof, updated_at)
      VALUES (?,?,?,?,?,?)`,
        )
        .run(pm.id, building, key, companyKey(pm), proof, now()).lastInsertRowid,
    );
    log(userId, "grant", id, "request");
    return { id };
  }
  function returnProof(userId: number, id: number, body: Body) {
    const g = grant(id);
    if (g.manager_id !== manager(userId).id) throw unavailable();
    if (g.status !== "PROOF" || g.version !== body.version) throw stale();
    const proof = required(body.proof, 2000, "Include the requested proof.");
    db.prepare(
      `UPDATE housing_pm_grants SET status='PENDING', proof=?, version=version+1,
      updated_at=? WHERE id=?`,
    ).run(proof, now(), id);
    log(userId, "grant", id, "proof");
    return { id, version: g.version + 1 };
  }
  function stopSource(scope: Scope) {
    db.prepare(
      `UPDATE housing_pm_observations SET status='STALE' WHERE status='PENDING' AND source_id IN
      (SELECT id FROM housing_pm_sources WHERE building_key=? AND company_key=?)`,
    ).run(scope.building_key, scope.company_key);
    db.prepare("UPDATE housing_pm_sources SET active=0 WHERE building_key=? AND company_key=?").run(
      scope.building_key,
      scope.company_key,
    );
  }
  // Staff may leave independently. Only loss of the last eligible person pauses the building.
  function pauseIfNeeded(scope: Scope, actor: number) {
    if (
      db
        .prepare(
          `SELECT 1 FROM housing_pm_grants g JOIN property_managers m ON g.manager_id=m.id
        WHERE g.building_key=? AND g.company_key=? AND g.status='APPROVED' AND m.status='active'
        AND m.membership_status!='lapsed' AND NULLIF(trim(m.verified_at),'') IS NOT NULL`,
        )
        .get(scope.building_key, scope.company_key)
    )
      return;
    stopSource(scope);
    const ids = db
      .prepare(`SELECT post_id FROM housing_pm_units WHERE building_key=? AND company_key=?`)
      .all(scope.building_key, scope.company_key) as { post_id: number }[];
    for (const { post_id } of ids) {
      db.prepare("UPDATE housing_posts SET status='PAUSED', updated_at=? WHERE id=? AND status='ACTIVE'").run(
        now(),
        post_id,
      );
      db.prepare(
        "UPDATE housing_pm_units SET vacancy_until=NULL, vacancy_started_ms=NULL, version=version+1 WHERE post_id=?",
      ).run(post_id);
      log(actor, "unit", post_id, "authority-paused");
    }
  }
  function accountChanged(actor: number, pmId: number, revoked: boolean) {
    const scopes = db
      .prepare(
        `SELECT * FROM housing_pm_grants WHERE manager_id=?
      AND status NOT IN ('DECLINED','REVOKED')`,
      )
      .all(pmId) as Grant[];
    if (revoked)
      db.prepare(
        `UPDATE housing_pm_grants SET status='REVOKED',version=version+1,updated_at=?,reviewed_by=?
      WHERE manager_id=? AND status NOT IN ('DECLINED','REVOKED')`,
      ).run(now(), actor, pmId);
    for (const scope of scopes) {
      if (revoked) {
        log(actor, "grant", scope.id, "account-revoked");
        const pm = db.prepare("SELECT user_id FROM property_managers WHERE id=?").get(pmId) as {
          user_id: number;
        };
        receipt(pm.user_id, "grant", scope.id, "REVOKED", scope.version + 1);
        resolveDesk("grant", scope.id);
      }
      if (scope.status === "APPROVED") pauseIfNeeded(scope, actor);
    }
  }

  function decide(owner: number, id: number, body: Body) {
    const g = grant(id);
    if (g.version !== body.version) throw stale();
    const action = String(body.action);
    const transitions: Record<string, [string[], string]> = {
      approve: [["PENDING"], "APPROVED"],
      "request-proof": [["PENDING"], "PROOF"],
      decline: [["PENDING", "PROOF"], "DECLINED"],
      suspend: [["APPROVED"], "SUSPENDED"],
      revoke: [["APPROVED", "SUSPENDED"], "REVOKED"],
      restore: [["SUSPENDED"], "APPROVED"],
      "set-source": [["APPROVED"], "APPROVED"],
      "pause-source": [["APPROVED"], "APPROVED"],
    };
    if (!Object.hasOwn(transitions, action)) throw new ManagementError(400, "Unknown action.");
    const [from, status] = transitions[action];
    if (!from.includes(g.status)) throw stale();
    const feedback =
      body.feedback || action === "request-proof"
        ? required(body.feedback, 500, "Say what proof is still needed.")
        : null;
    if (status === "APPROVED") {
      const pm = db
        .prepare(
          `SELECT * FROM property_managers WHERE id=? AND status='active'
        AND NULLIF(trim(verified_at),'') IS NOT NULL`,
        )
        .get(g.manager_id) as Manager | undefined;
      if (!pm || companyKey(pm) !== g.company_key) throw unavailable();
      if (action === "approve" || action === "restore") {
        if (body.verified !== true)
          throw new ManagementError(400, "Check the person, company and building first.");
        if (
          db
            .prepare(
              `SELECT 1 FROM housing_pm_grants WHERE building_key=? AND company_key!=? AND status='APPROVED'`,
            )
            .get(g.building_key, g.company_key)
        )
          throw new ManagementError(409, "Another company manages this building.");
      }
      if (action === "set-source" || action === "pause-source" || body.sourceUrl) {
        stopSource(g);
        if (action !== "pause-source") {
          const url = webUrl(body.sourceUrl);
          db.prepare(
            `INSERT INTO housing_pm_sources(building_key,company_key,url,approved_by,approved_at)
            VALUES(?,?,?,?,?)`,
          ).run(g.building_key, g.company_key, url, owner, now());
        }
      }
    }
    db.prepare(
      `UPDATE housing_pm_grants SET status=?, version=version+1, reviewed_by=?, feedback=?, updated_at=?
      WHERE id=?`,
    ).run(status, owner, feedback, now(), id);
    if (g.status === "APPROVED" && status !== "APPROVED") pauseIfNeeded(g, owner);
    log(owner, "grant", id, action, { status, verified: body.verified === true });
    resolveDesk("grant", id);
    if (status !== g.status) {
      const recipient = db.prepare("SELECT user_id FROM property_managers WHERE id=?").get(g.manager_id) as {
        user_id: number;
      };
      receipt(recipient.user_id, "grant", id, status, g.version + 1);
    }
    return { id, status, version: g.version + 1 };
  }

  function scopeForCreate(userId: number, body: Body) {
    const pm = manager(userId);
    const key = managedPropertyNameKey(typeof body.name === "string" ? body.name : "");
    // The existing composer explicitly publishes by building name. New Hub drafts carry a grant ID.
    if (body.grantId != null && (!Number.isSafeInteger(body.grantId) || Number(body.grantId) <= 0))
      throw unavailable();
    const g =
      body.grantId == null
        ? (db
            .prepare(
              `SELECT * FROM housing_pm_grants WHERE manager_id=? AND building_key=? AND status='APPROVED'`,
            )
            .get(pm.id, key) as Grant | undefined)
        : grant(Number(body.grantId));
    if (!g || g.manager_id !== pm.id || g.status !== "APPROVED" || (key && key !== g.building_key))
      throw new ManagementError(403, "Request access to this building in Hub → Manage.");
    canAccess(userId, g, true);
    const sourceUrl = body.sourceUrl ? webUrl(body.sourceUrl, pm.site_domain || "") : null;
    return { g, sourceUrl, draft: body.grantId != null };
  }
  function attach(userId: number, postId: number, body: Body) {
    // Repeat the authorization under the same write lock as the new post.
    const { g, draft } = scopeForCreate(userId, body);
    if (draft) db.prepare("UPDATE housing_posts SET status='DRAFT' WHERE id=?").run(postId);
    db.prepare(
      `INSERT INTO housing_pm_units(post_id,building_key,company_key,fees,vacancy_started_ms) VALUES(?,?,?,?,?)`,
    ).run(postId, g.building_key, g.company_key, amount(body.fees), draft ? null : Date.now());
    log(userId, "unit", postId, draft ? "draft" : "publish", { grantId: g.id, version: 1 });
  }
  const unitsSql = `SELECT u.*,p.id,p.status,p.hidden,p.gone,p.updated_at,p.rent,p.deposit,p.headline,p.name
    FROM housing_pm_units u JOIN housing_posts p ON p.id=u.post_id
    WHERE p.type='MANAGED' AND p.status NOT IN ('REMOVED','ARCHIVED')`;
  installVacancyClock(db, (id) => {
    const u = db.prepare(unitsSql + " AND p.id=?").get(id) as Unit | undefined;
    db.prepare(
      "UPDATE housing_pm_units SET vacancy_until=NULL,vacancy_started_ms=NULL,vacancy_expired=? WHERE post_id=?",
    ).run(u?.status === "ACTIVE" ? 1 : 0, id);
    if (u?.status !== "ACTIVE") return;
    db.prepare(
      `UPDATE housing_posts SET status='PAUSED',updated_at=?,last_change_label='Confirmation expired' WHERE id=?`,
    ).run(now(), id);
    // Actor zero identifies a system pause. Never clear an independent moderation hold.
    advance(0, u, "vacancy-expired");
  });
  function isScoped(id: number) {
    return !!db.prepare("SELECT 1 FROM housing_pm_units WHERE post_id=?").get(id);
  }
  function unit(userId: number, id: number, version?: unknown) {
    expireManagedVacancies(db);
    const u = db.prepare(unitsSql + " AND p.id=?").get(id) as Unit | undefined;
    if (!u) throw unavailable();
    canAccess(userId, u, true);
    if (version !== undefined && u.version !== version) throw stale();
    return u;
  }
  function mayManage(userId: number, id: number) {
    try {
      unit(userId, id);
      return true;
    } catch (e) {
      if (e instanceof ManagementError) return false;
      throw e;
    }
  }
  function advance(userId: number, u: Unit, action: string, changes: object = {}) {
    db.prepare("UPDATE housing_pm_units SET version=version+1 WHERE post_id=?").run(u.id);
    db.prepare("UPDATE housing_pm_observations SET status='STALE' WHERE post_id=? AND status='PENDING'").run(
      u.id,
    );
    log(userId, "unit", u.id, action, {
      version: u.version + 1,
      prior: { rent: u.rent, deposit: u.deposit, fees: u.fees, status: u.status },
      changes,
    });
    return { id: u.id, version: u.version + 1 };
  }
  function edit(userId: number, id: number, body: Body, patch: Body) {
    const u = unit(userId, id);
    if (u.version !== body.version) throw stale();
    if ("status" in body || "isFull" in body || "name" in body || "grantId" in body)
      throw new ManagementError(400, "Use the unit controls to change availability.");
    if ("fees" in body)
      db.prepare("UPDATE housing_pm_units SET fees=? WHERE post_id=?").run(amount(body.fees), id);
    for (const key of ["rent", "deposit"]) if (key in body) patch[key] = amount(body[key]);
    if ("sourceUrl" in body)
      patch.sourceUrl = body.sourceUrl ? webUrl(body.sourceUrl, manager(userId).site_domain || "") : null;
    if ("headline" in body) patch.headline = required(body.headline, 240, "Include a headline.");
    if (u.status === "ACTIVE" && u.hidden) throw unavailable();
    advance(userId, u, "edit");
  }
  function changeUnit(userId: number, id: number, body: Body) {
    const u = unit(userId, id);
    if (u.version !== body.version) throw stale();
    const action = String(body.action);
    if (action === "confirm") {
      const start = Date.now();
      const deadline = start + VACANCY_WINDOW;
      // Older clients may request a shorter public badge but cannot extend the listing.
      const until =
        body.until === undefined ? deadline : typeof body.until === "string" ? Date.parse(body.until) : NaN;
      if (
        !Number.isFinite(until) ||
        until <= start ||
        until > deadline ||
        u.status !== "ACTIVE" ||
        u.hidden ||
        u.gone
      )
        throw new ManagementError(400, "Confirm a live unit for up to 7 days.");
      db.prepare("UPDATE housing_pm_units SET vacancy_until=?, vacancy_started_ms=? WHERE post_id=?").run(
        new Date(until).toISOString(),
        start,
        id,
      );
    } else {
      const status =
        action === "publish" && u.status === "DRAFT"
          ? "ACTIVE"
          : action === "relist" && ["FILLED", "PAUSED"].includes(u.status)
            ? "ACTIVE"
            : action === "pause" && u.status === "ACTIVE"
              ? "PAUSED"
              : action === "fill" && ["ACTIVE", "PAUSED"].includes(u.status)
                ? "FILLED"
                : null;
      if (!status || (status === "ACTIVE" && u.hidden)) throw stale();
      // Keep filled listings off the public board without detaching independent households.
      db.prepare(
        "UPDATE housing_pm_units SET vacancy_until=NULL,vacancy_started_ms=?,vacancy_expired=0 WHERE post_id=?",
      ).run(status === "ACTIVE" ? Date.now() : null, id);
      db.prepare("UPDATE housing_posts SET status=?,gone=?,updated_at=?,last_change_label=? WHERE id=?").run(
        status,
        status === "FILLED" ? 1 : 0,
        now(),
        status === "ACTIVE" ? "Available" : "Unavailable",
        id,
      );
    }
    return advance(userId, u, action);
  }

  // No crawler credentials or outbound network access. Trusted owner input or a future
  // worker can propose a difference, never write public fields or confirm a vacancy.
  function observe(owner: number, sourceId: number, body: Body) {
    const source = db.prepare("SELECT * FROM housing_pm_sources WHERE id=? AND active=1").get(sourceId) as
      (Scope & { approved_at: string }) | undefined;
    const u = db.prepare(unitsSql + " AND p.id=?").get(Number(body.unitId)) as Unit | undefined;
    if (!source || !u || u.building_key !== source.building_key || u.company_key !== source.company_key)
      throw unavailable();
    const t = typeof body.observedAt === "string" ? Date.parse(body.observedAt) : NaN;
    if (
      !Number.isFinite(t) ||
      t > Date.now() ||
      t < Date.parse(source.approved_at) ||
      t < Date.parse(u.updated_at) ||
      u.version !== body.version ||
      u.status !== "ACTIVE" ||
      u.hidden ||
      u.gone
    )
      throw stale();
    const field = body.field;
    if (field !== "rent" && field !== "deposit") throw new ManagementError(400, "Choose rent or deposit.");
    const value = required(body.value, field === "rent" ? 32 : 80, "Include the observed amount.");
    const observedAt = new Date(t).toISOString();
    const last = db
      .prepare(
        `SELECT * FROM housing_pm_observations WHERE source_id=? AND post_id=? AND field=?
      ORDER BY observed_at DESC LIMIT 1`,
      )
      .get(sourceId, u.id, field) as
      { id: number; value: string; status: string; observed_at: string } | undefined;
    if (last && (observedAt < last.observed_at || (observedAt === last.observed_at && value !== last.value)))
      throw stale();
    if (last && last.value === value && (last.status === "PENDING" || observedAt === last.observed_at))
      return { id: last.id, duplicate: true };
    if (last?.status === "PENDING") {
      db.prepare("UPDATE housing_pm_observations SET status='CONFLICT' WHERE id=?").run(last.id);
      log(owner, "unit", u.id, "conflict", { field, observedAt });
      return { conflict: true };
    }
    if (u[field] === value) return { unchanged: true };
    const id = Number(
      db
        .prepare(
          `INSERT INTO housing_pm_observations(source_id,post_id,version,field,previous,value,observed_at)
      VALUES (?,?,?,?,?,?,?)`,
        )
        .run(sourceId, u.id, u.version, field, u[field], value, observedAt).lastInsertRowid,
    );
    log(owner, "observation", id, "propose", { unitId: u.id, field });
    return { id };
  }
  function review(userId: number, id: number, body: Body) {
    const o = db
      .prepare(
        `SELECT o.*,s.building_key,s.company_key FROM housing_pm_observations o
      JOIN housing_pm_sources s ON s.id=o.source_id WHERE o.id=? AND s.active=1 AND o.status='PENDING'`,
      )
      .get(id) as
      | (Scope & {
          post_id: number;
          version: number;
          field: "rent" | "deposit";
          value: string;
          previous: string | null;
        })
      | undefined;
    if (!o) throw unavailable();
    const u = unit(userId, o.post_id, o.version);
    if (
      o.version !== body.version ||
      o.building_key !== u.building_key ||
      o.company_key !== u.company_key ||
      u[o.field] !== o.previous ||
      u.status !== "ACTIVE" ||
      u.gone ||
      u.hidden
    )
      throw stale();
    if (body.action !== "publish" && body.action !== "dismiss")
      throw new ManagementError(400, "Choose publish or dismiss.");
    db.prepare("UPDATE housing_pm_observations SET status=? WHERE id=?").run(
      body.action === "publish" ? "PUBLISHED" : "DISMISSED",
      id,
    );
    log(userId, "observation", id, body.action, { unitId: o.post_id });
    if (body.action === "publish") {
      updateHousingPost(
        db,
        u.id,
        { [o.field]: o.value },
        o.field === "rent" ? "Rent updated" : "Deposit updated",
      );
      advance(userId, u, "reviewed-change", { observationId: id, field: o.field, value: o.value });
    }
    return { id, unitId: o.post_id };
  }

  function grants(managerId?: number) {
    const rows = db
      .prepare(
        `SELECT g.id, g.building,m.company,g.status,g.version,g.feedback,g.updated_at AS updatedAt,
      s.id AS sourceId,s.url AS sourceUrl ${managerId == null ? ",g.proof,m.name,m.id AS managerId,g.company_key,g.building_key" : ""}
      FROM housing_pm_grants g JOIN property_managers m ON g.manager_id=m.id
      LEFT JOIN housing_pm_sources s ON s.building_key=g.building_key AND s.company_key=g.company_key
        AND s.active=1 AND g.status='APPROVED'
      WHERE (? IS NULL OR g.manager_id=?) ORDER BY g.updated_at DESC,g.id DESC`,
      )
      .all(managerId ?? null, managerId ?? null) as (Scope & {
      id: number;
      status: string;
      updatedAt: string;
      version: number;
    })[];
    if (managerId != null) return rows;
    const peers =
      db.prepare(`SELECT COUNT(*) AS n FROM housing_pm_grants g JOIN property_managers m ON m.id=g.manager_id
      WHERE g.status='APPROVED' AND g.id!=? AND g.building_key=? AND g.company_key=? AND m.status='active'
      AND m.membership_status!='lapsed' AND NULLIF(trim(m.verified_at),'') IS NOT NULL`);
    const active =
      db.prepare(`SELECT COUNT(*) AS n FROM housing_pm_units u JOIN housing_posts p ON p.id=u.post_id
      WHERE u.building_key=? AND u.company_key=? AND p.status='ACTIVE' AND p.hidden=0 AND p.gone=0`);
    const events = db.prepare(
      "SELECT action,at FROM housing_pm_history WHERE kind='grant' AND item_id=? ORDER BY id DESC",
    );
    return rows.map(({ company_key, building_key, ...r }) => {
      const remainingManagers = (peers.get(r.id, building_key, company_key) as { n: number }).n;
      const pausedCount =
        remainingManagers || r.status !== "APPROVED"
          ? 0
          : (active.get(building_key, company_key) as { n: number }).n;
      return { ...r, remainingManagers, pausedCount, history: events.all(r.id) };
    });
  }
  function dashboard(userId: number) {
    expireManagedVacancies(db);
    const pm = manager(userId);
    const approved = `SELECT building_key FROM housing_pm_grants
      WHERE manager_id=? AND company_key=? AND status='APPROVED'`;
    const rows = db
      .prepare(unitsSql + " AND u.company_key=? AND u.building_key IN (" + approved + ") ORDER BY p.id DESC")
      .all(companyKey(pm), pm.id, companyKey(pm)) as (Unit & { name: string; headline: string })[];
    const authority = new Map(
      (
        db
          .prepare(
            `SELECT id, building_key FROM housing_pm_grants
      WHERE manager_id=? AND company_key=? AND status='APPROVED'`,
          )
          .all(pm.id, companyKey(pm)) as { id: number; building_key: string }[]
      ).map((g) => [g.building_key, g.id]),
    );
    const units = rows.map((u) => ({
      id: u.id,
      grantId: authority.get(u.building_key),
      building: u.name,
      name: u.name,
      headline: u.headline,
      rent: u.rent,
      deposit: u.deposit,
      fees: u.fees,
      status: u.status,
      version: u.version,
      hidden: !!u.hidden,
      vacancyExpired: u.status === "PAUSED" && !!u.vacancy_expired,
      vacancy:
        u.status === "ACTIVE" &&
        !u.gone &&
        !u.hidden &&
        pm.membership_status !== "lapsed" &&
        u.vacancy_started_ms !== null
          ? vacancySchedule(u.vacancy_started_ms)
          : null,
      vacancyConfirmedUntil:
        u.vacancy_until && Date.parse(u.vacancy_until) > Date.now() ? u.vacancy_until : null,
    }));
    const observations =
      pm.membership_status === "lapsed"
        ? []
        : db
            .prepare(
              `
      SELECT o.id,o.post_id AS unitId,o.version,o.field,o.previous,o.value,o.observed_at AS observedAt,
        s.url AS sourceUrl FROM housing_pm_observations o
      JOIN housing_pm_sources s ON s.id=o.source_id AND s.active=1
      JOIN housing_pm_units u ON u.post_id=o.post_id AND u.version=o.version
      JOIN housing_posts p ON p.id=o.post_id AND p.hidden=0 AND p.gone=0 AND p.status='ACTIVE'
      WHERE o.status='PENDING' AND s.company_key=? AND s.building_key IN (${approved})
      ORDER BY o.id DESC`,
            )
            .all(companyKey(pm), pm.id, companyKey(pm));
    return { grants: grants(pm.id), units, observations };
  }

  return {
    receipt,
    receipts,
    read,
    resolveDesk,
    request,
    returnProof,
    decide,
    grants,
    dashboard,
    scopeForCreate,
    attach,
    edit,
    unit,
    mayManage,
    isScoped,
    changeUnit,
    observe,
    review,
    accountChanged,
    advance,
  };
}
