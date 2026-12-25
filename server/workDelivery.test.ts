import { test } from "node:test";
import assert from "node:assert/strict";
import DB from "better-sqlite3";
import { workDelivery } from "./workDelivery";
import type { WorkItem } from "../shared/workInbox";

const now = Date.parse("2026-12-24T20:00:00Z");
const item: WorkItem = {
  key: "grant-1",
  focus: "grant-1",
  title: "Proof",
  target: "properties",
  at: new Date(now).toISOString(),
  lane: "answer",
  read: false,
};
test("Independent context settings, recipient changes, date cutoff and coalescing", async () => {
  const db = new DB(":memory:");
  let items: WorkItem[] = [
    item,
    { ...item, key: "2" },
    { ...item, key: "3", lane: "asked" },
    { ...item, key: "4", read: true },
    { ...item, key: "5", at: new Date(now - 1).toISOString() },
    { ...item, key: "6", target: "access" },
    { ...item, key: "7", target: "gigz", side: "talent" },
  ];
  const received: unknown[] = [];
  const wire = workDelivery(
    db,
    () => items,
    async (...args) => {
      received.push(args);
      return true;
    },
  );
  await wire.flush(now);
  assert.equal(received.length, 0);
  wire.update(1, "business", "immediate", now);
  wire.update(1, "administration", "daily", now);
  wire.update(1, "personal", "daily", now);
  assert.equal(wire.get(2).business, "regular");
  assert.equal(wire.get(1).business, "immediate");
  await Promise.all([wire.flush(now), wire.flush(now)]);
  await wire.flush(now + 1);
  assert.deepEqual(received, [[1, "business", false]]);
  assert.deepEqual(db.prepare("SELECT item FROM hub_delivery_log ORDER BY item").all(), [
    { item: "2" },
    { item: "grant-1" },
  ]);
  items = items.filter((i) => i.target !== "access");
  await wire.flush(now + 86400000);
  assert.deepEqual(received, [
    [1, "business", false],
    [1, "personal", true],
  ]);
  items.push({ ...item, key: "new" });
  wire.update(1, "business", "regular", now + 86400001);
  await wire.flush(now + 86400002);
  assert.equal(received.length, 2);
  db.close();
});
test("Failed push releases the claim and retries only while still eligible", async () => {
  const db = new DB(":memory:");
  let active = true,
    attempts = 0;
  const wire = workDelivery(
    db,
    () => (active ? [item] : []),
    async () => ++attempts > 1,
  );
  wire.update(5, "business", "immediate", now);
  await wire.flush(now);
  active = false;
  await wire.flush(now + 1);
  assert.equal(attempts, 1);
  active = true;
  await wire.flush(now + 2);
  await wire.flush(now + 3);
  assert.equal(attempts, 2);
  db.close();
});
test("Critical work bypasses a summary, never opt-outs, and keeps the ordinary digest due",async()=>{
 const db=new DB(":memory:");
 const seen:boolean[]=[];
 let items:WorkItem[]=[item,{...item,key:"closed",urgency:"cancellation",read:true}];
 const wire=workDelivery(db,()=>items,async(id,scope,digest)=>{seen.push(digest);return true});
 wire.update(1,"business","daily",now);
 await wire.flush(now);
 assert.deepEqual(seen,[]);
 for(const urgency of ["safety","cancellation","urgent-change","approval","ride-change","check-in"] as const){
   items.push({...item,key:urgency,urgency});
   await wire.flush(now+50);
   await wire.flush(now+150);
 }
 assert.deepEqual(seen,Array(6).fill(false));
 await wire.flush(now+86400000);
 assert.equal(seen.length,7);
 assert.equal(seen.at(-1),true);
 wire.update(1,"business","regular",now+86400001);
 items.push({...item,key:"disabled",urgency:"safety",at:new Date(now+86400001).toISOString()});
 await wire.flush(now+86400004);
 assert.equal(seen.length,7);
 db.close();
});
