import type { Database } from "better-sqlite3";

const DAY = 86_400_000;
export const VACANCY_WINDOW = 7 * DAY;
const HIDE_AFTER = VACANCY_WINDOW + DAY;

export function vacancySchedule(start: number, now = Date.now()) {
  const stage = now >= start + VACANCY_WINDOW ? "grace" : now >= start + 3 * DAY ? "reminder" : "current";
  return {
    start,
    stage,
    reminder: new Date(start + 3 * DAY).toISOString(),
    due: new Date(start + VACANCY_WINDOW).toISOString(),
    hide: new Date(start + HIDE_AFTER).toISOString(),
  };
}

// The map and saved feed can be read before anyone opens Haüz. Reuse the same
// indexed deadline check on every read path, including after a server restart.
const checks = new WeakMap<Database, () => void>();
export function expireManagedVacancies(db: Database) {
  checks.get(db)?.();
}

export function installVacancyClock(db: Database, expire: (postId: number) => void) {
  db.transaction(() => {
    const column = db.prepare("SELECT 1 FROM pragma_table_info('housing_pm_units') WHERE name=?");
    if (!column.get("vacancy_expired"))
      db.exec("ALTER TABLE housing_pm_units ADD COLUMN vacancy_expired INTEGER NOT NULL DEFAULT 0");
    if (!column.get("vacancy_started_ms")) {
      db.exec("ALTER TABLE housing_pm_units ADD COLUMN vacancy_started_ms INTEGER");
      // A rent edit or website observation is never a new confirmation.
      const rows = db
        .prepare(
          `
        SELECT u.post_id, u.vacancy_until, COALESCE((
          SELECT h.at FROM housing_pm_history h WHERE h.kind='unit' AND h.item_id=u.post_id
          AND h.action IN ('publish','confirm','relist') ORDER BY h.id DESC LIMIT 1
        ),p.created_at) AS started
        FROM housing_pm_units u JOIN housing_posts p ON p.id=u.post_id
        WHERE p.type='MANAGED' AND p.status='ACTIVE'`,
        )
        .all() as { post_id: number; vacancy_until: string | null; started: string }[];
      const backfill = db.prepare(
        "UPDATE housing_pm_units SET vacancy_started_ms=?,vacancy_until=? WHERE post_id=?",
      );
      for (const row of rows) {
        const parsed = Date.parse(row.started);
        const start = Number.isFinite(parsed) ? Math.min(Date.now(), parsed) : Date.now();
        const prior = Date.parse(row.vacancy_until ?? "");
        const until = Number.isFinite(prior)
          ? new Date(Math.min(prior, start + VACANCY_WINDOW)).toISOString()
          : null;
        backfill.run(start, until, row.post_id);
      }
    }
    db.exec(
      "CREATE INDEX IF NOT EXISTS housing_pm_expiry ON housing_pm_units(vacancy_started_ms) WHERE vacancy_started_ms IS NOT NULL",
    );
  }).immediate();
  const due = db.prepare("SELECT post_id FROM housing_pm_units WHERE vacancy_started_ms <= ?");
  const pauseDue = db.transaction((cutoff: number) => {
    for (const { post_id } of due.all(cutoff) as { post_id: number }[]) expire(post_id);
  });
  checks.set(db, () => {
    const cutoff = Date.now() - HIDE_AFTER;
    if (due.get(cutoff)) pauseDue.immediate(cutoff);
  });
  expireManagedVacancies(db);
}
