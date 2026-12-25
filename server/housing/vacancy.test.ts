import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { housingManagement } from "./management";
import { expireManagedVacancies } from "./vacancy";

test("upgrading a live inventory honors its confirmation history and caps old manual overrides", (t) => {
  const db = new Database(":memory:");
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE housing_posts(id INTEGER PRIMARY KEY, type TEXT DEFAULT 'MANAGED', status TEXT DEFAULT 'ACTIVE',
      created_at TEXT, updated_at TEXT, last_change_label TEXT, hidden INTEGER DEFAULT 0, gone INTEGER DEFAULT 0,
      rent TEXT, deposit TEXT, headline TEXT, name TEXT);
    CREATE TABLE housing_pm_units(post_id INTEGER PRIMARY KEY, building_key TEXT, company_key TEXT, fees TEXT,
      vacancy_until TEXT, version INTEGER DEFAULT 1);
    CREATE TABLE housing_pm_history(id INTEGER PRIMARY KEY, actor INTEGER, kind TEXT,
      item_id INTEGER, action TEXT, at TEXT, details TEXT);
    INSERT INTO housing_posts(id,created_at,hidden) VALUES
      (1,'2026-12-01T00:00:00Z',1),(2,'2026-12-01T00:00:00Z',0),(3,'2026-12-01T00:00:00Z',0);
    INSERT INTO housing_pm_units(post_id,vacancy_until) VALUES (1,'2030-01-01'),(2,'2030-01-01');
    INSERT INTO housing_pm_history(kind,item_id,action,at) VALUES
      ('unit',1,'publish','2026-12-02T00:00:00Z'),('unit',1,'edit','2026-12-11T00:00:00Z'),
      ('unit',2,'confirm','2026-12-09T00:00:00Z'),('unit',2,'edit','2026-12-11T00:00:00Z');
  `);
  let now = Date.parse("2026-12-12T00:00:00Z");
  t.mock.method(Date, "now", () => now);
  housingManagement(db);
  const posts = db.prepare("SELECT status,hidden FROM housing_posts ORDER BY id");
  assert.deepEqual(posts.all(), [
    { status: "PAUSED", hidden: 1 },
    { status: "ACTIVE", hidden: 0 },
    { status: "ACTIVE", hidden: 0 },
  ]);
  const badges = db.prepare("SELECT vacancy_until FROM housing_pm_units ORDER BY post_id").pluck();
  assert.deepEqual(badges.all(), [null, "2026-12-16T00:00:00.000Z"]);
  // A restart must never reset the clock or double-record the expiry.
  housingManagement(db);
  now = Date.parse("2026-12-17T00:00:00Z");
  expireManagedVacancies(db);
  expireManagedVacancies(db);
  assert.deepEqual(badges.all(), [null, null]);
  assert.deepEqual(posts.all(), [
    { status: "PAUSED", hidden: 1 },
    { status: "PAUSED", hidden: 0 },
    { status: "ACTIVE", hidden: 0 },
  ]);
  const expired = db.prepare("SELECT item_id FROM housing_pm_history WHERE action='vacancy-expired' ORDER BY id");
  assert.deepEqual(expired.pluck().all(), [1, 2]);
});
