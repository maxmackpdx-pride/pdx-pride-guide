import { test } from "node:test";
import assert from "node:assert/strict";
import DB from "better-sqlite3";
import { claimPlatformBroadcast, mayReceiveBroadcast, platformDestination } from "./platformBroadcast";

test("Owner announcements are at least one hour apart, including with an unset or shorter override", () => {
  for (const setting of [undefined, "", "  ", "60", "3600"]) {
    const db = new DB(":memory:");
    assert.ok(claimPlatformBroadcast(db, setting, 1000).ok);
    assert.deepEqual(claimPlatformBroadcast(db, setting, 1001), { ok: false, reason: "cooldown", retryIn: 3600 });
    assert.deepEqual(claimPlatformBroadcast(db, setting, 3600999), { ok: false, reason: "cooldown", retryIn: 1 });
    assert.ok(claimPlatformBroadcast(db, setting, 3601000).ok);
    db.close();
  }
});
test("Invalid overrides fail closed and an existing longer deadline survives a setting change", () => {
  const db = new DB(":memory:");
  for (const invalid of ["-1", "0", "abc", "Infinity", "1.5"])
    assert.equal(claimPlatformBroadcast(db, invalid, 1).ok, false);
  assert.ok(claimPlatformBroadcast(db, "7200", 1000).ok);
  assert.deepEqual(claimPlatformBroadcast(db, undefined, 3601000), { ok: false, reason: "cooldown", retryIn: 3600 });
  assert.ok(claimPlatformBroadcast(db, undefined, 7201000).ok);
  db.close();
});
test("Only active consenting members and local announcement destinations qualify", () => {
  assert.ok(mayReceiveBroadcast({ status: "active" }, true));
  assert.ok(!mayReceiveBroadcast({ status: "suspended" }, true));
  assert.ok(!mayReceiveBroadcast({ status: "active", calmMode: true }, true));
  assert.ok(!mayReceiveBroadcast({ status: "active" }, false));
  assert.ok(!mayReceiveBroadcast(undefined, true));
  assert.equal(platformDestination("/b?drawer=hub&tab=manage"), "/b?drawer=hub&tab=manage");
  for (const url of [
    "https://example.invalid",
    "//example.invalid",
    "/\\example.invalid",
    "/x/..//example.invalid",
    "/\n/example.invalid",
  ])
    assert.equal(platformDestination(url), null);
});
