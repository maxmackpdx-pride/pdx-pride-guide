import test from "node:test";
import assert from "node:assert/strict";
import { decisionHref, decisionThreadId, isDecisionContext, parseDecisionThread } from "@shared/decisionInbox";
import { pushCategoryForContext } from "@shared/pushCategories";
import { createDecisionNotifier } from "./decisionInbox";

test("decision threads open the exact room, night or ride, and nothing else", () => {
  const room = "3f1c2a9e-1111-4222-8333-944445555666";
  assert.equal(decisionHref(decisionThreadId("afterz", room, 7)), "/map?mode=afterz&gathering=" + room);
  assert.equal(decisionHref(decisionThreadId("zaydark", room, 7)), "/b?drawer=zaydark&night=" + room);
  assert.equal(decisionHref(decisionThreadId("afterzdark", room, 7)), "/b?drawer=zaydark");
  assert.equal(decisionHref(decisionThreadId("ride", "42:2026-12-19", 9)), "/events/42?date=2026-12-19&night=rides");
  assert.deepEqual(parseDecisionThread(decisionThreadId("afterz", room, 12)), { kind: "afterz", roomId: room });
  // Different recipients never share a thread.
  assert.notEqual(decisionThreadId("afterz", room, 1), decisionThreadId("afterz", room, 2));
  assert.equal(decisionHref("thread_123_1_2"), null);
  assert.equal(decisionHref(decisionThreadId("ride", "nope", 1)), null);
  // Ids can't smuggle a path into the link.
  assert.equal(decisionHref(decisionThreadId("afterz", "../../admin?x=1", 3)), "/map?mode=afterz&gathering=adminx1");
});

test("decision contexts push as My events and come from the shared sender", () => {
  for (const ctx of ["AFTERZ_REQUEST", "ZAYDARK_INVITE", "RIDE_SEAT_REQUEST"]) {
    assert.ok(isDecisionContext(ctx));
    assert.equal(pushCategoryForContext(ctx), "my_events");
  }
  assert.equal(isDecisionContext("THREAD"), false);
  const sent: Array<[number, number, string]> = [];
  const notify = createDecisionNotifier({
    resolveGuideAdminUser: () => ({ id: 1 }) as never,
    sendMessage: ((from: number, to: number, subject: string) => { sent.push([from, to, subject]); return {} as never; }) as never,
  });
  notify({ to: 5, subject: "New Afterz request", body: "x", context: "AFTERZ_REQUEST", thread: "decision-afterz-a-u5" });
  notify({ to: 1, subject: "self", body: "x", context: "AFTERZ_REQUEST", thread: "decision-afterz-a-u1" });
  assert.deepEqual(sent, [[1, 5, "New Afterz request"]]);
});
