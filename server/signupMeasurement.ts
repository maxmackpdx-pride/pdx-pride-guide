import type Database from "better-sqlite3";
import { DEMO_USERNAMES } from "@shared/demo";
import { isGuideSystemUsername } from "@shared/peopleHub";

const windowMs = 90 * 86_400_000;

export function isQaIdentity(username: string, email: string) {
  const handle = username.toLowerCase();
  const mailbox = email.toLowerCase();
  return mailbox.includes("testmail.local") || mailbox.includes("+qa") ||
    handle.startsWith("qa_") || handle.endsWith("_qa");
}

type Account = { username: string; email: string; createdAt: string };

export function signupMeasurement(db: Database.Database, isSystem: (account: Account) => boolean) {
  db.exec(`CREATE TABLE IF NOT EXISTS signup_measurement (version INTEGER PRIMARY KEY, started_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS signup_events (created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS signup_events_time ON signup_events(created_at)`);
  const insert = db.prepare("INSERT INTO signup_events(created_at) VALUES(?)");
  function record(account: Account) {
    if (isSystem(account) || isGuideSystemUsername(account.username) || DEMO_USERNAMES.has(account.username.toLowerCase()) ||
        isQaIdentity(account.username, account.email)) return;
    const time = Date.parse(account.createdAt);
    if (Number.isFinite(time)) insert.run(time);
  }
  // Backfill once. Store only timestamps so account deletion retains the aggregate.
  db.transaction(() => {
    if (!db.prepare("INSERT OR IGNORE INTO signup_measurement VALUES(1,?)").run(Date.now()).changes) return;
    const accounts = db.prepare(`SELECT username,email,
      strftime('%Y-%m-%dT%H:%M:%fZ',created_at) AS createdAt FROM users`).all() as Account[];
    for (const account of accounts) record(account);
  }).immediate();
  const { started_at: trackingSince } = db.prepare("SELECT started_at FROM signup_measurement WHERE version=1").get() as {started_at:number};
  const count = db.prepare("SELECT COUNT(*) AS count FROM signup_events WHERE created_at > ? AND created_at <= ?");
  return {
    register<T extends Account>(create: () => T): T {
      return db.transaction(() => {
        const user = create();
        record(user);
        return user;
      })();
    },
    window(end: number) {
      const start = end - windowMs;
      return {
        startExclusive: new Date(start).toISOString(), endInclusive: new Date(end).toISOString(),
        count: (count.get(start, end) as { count: number }).count,
        recordedFrom: new Date(trackingSince).toISOString(), includesAccountBackfill: start < trackingSince,
      };
    },
  };
}
