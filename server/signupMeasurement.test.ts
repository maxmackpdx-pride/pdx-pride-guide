import assert from "node:assert/strict";
import { test } from "node:test";
import Database from "better-sqlite3";
import { signupMeasurement } from "./signupMeasurement";

test("registration counts survive deletion and restart and respect rolling-window boundaries", () => {
  const db = new Database(":memory:");
  const end = Date.UTC(2026,10,28);
  const start = end - 90 * 86400000;
  db.exec("CREATE TABLE users(username TEXT,email TEXT,created_at TEXT)");
  const add = (username: string, time: number) => {
    const user = {username,email:username+"@example.org",createdAt:new Date(time).toISOString()};
    db.prepare("INSERT INTO users VALUES(?,?,?)").run(user.username,user.email,user.createdAt);
    return user;
  };
  add("earlier", start);
  add("first", start + 1);
  add("qa_check", end);
  add("hausing_demo", end);
  const measurement = signupMeasurement(db, () => false);
  measurement.register(() => add("new", end));
  measurement.register(() => add("later", end + 1));
  assert.throws(() => measurement.register(() => {add("rollback",end); throw Error("failed");}));
  db.exec("DELETE FROM users");
  const again = signupMeasurement(db, () => false);
  assert.equal(again.window(end).count, 2);
  assert.equal(again.window(end+1).count, 2);
  assert.equal(again.window(start).count, 1);
  db.close();
});
