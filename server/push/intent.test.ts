import assert from "node:assert/strict";
import test from "node:test";
import type { Message } from "@shared/schema";
import { appDestination } from "@shared/appDestination";
import { messageNotificationIntent } from "./intent";
import { buildPushPayloadForMessage } from "./templates";

test("message intent gives web and a future app the same destination", () => {
  const message = {
    id: 42, threadId: "room & hall", contextType: "GIG", body: "Hello", toUserId: 3, fromUserId: 2,
  } as Message;
  const intent = messageNotificationIntent(message, 3);
  const web = buildPushPayloadForMessage(message, 3);
  assert.equal(intent.destination, "/inbox?thread=room%20%26%20hall");
  assert.equal(web.notification.navigate, `https://www.zaylist.com${intent.destination}`);
  assert.equal(web.notification.title, intent.title);
  assert.equal(web.notification.app_badge, "3");
});

test("admin and promoter messages retain their existing destinations", () => {
  const message = { id: 8, threadId: "one", contextType: "ADMIN_ALERT", subject: "Alert" } as Message;
  assert.equal(messageNotificationIntent(message, 1).destination, "/dashboard");
  assert.equal(messageNotificationIntent({ ...message, contextType: "PROMOTER" }, 1).destination, "/submit");
});

test("app destinations remain on the Zaylist site", () => {
  assert.equal(appDestination("/events/2?ref=push#details"), "/events/2?ref=push#details");
  assert.throws(() => appDestination("//another.example/path"));
  assert.throws(() => appDestination("https://another.example/path"));
});


test("pickup and private decision notifications use deep links without private instructions", () => {
  const body = "Synthetic private pickup at 90 Fake Avenue, side door code 00321";
  for (const [contextType, threadId, destination] of [
    ["GIFTING", "gift-pickup", "/inbox?thread=gift-pickup"],
    ["SELLZ", "sell-pickup", "/inbox?thread=sell-pickup"],
    ["AFTERZ_STATUS", "decision-afterz-301-u3", "/map?mode=afterz&gathering=301"],
    ["ZAYDARK_INVITE", "decision-zaydark-42-u3", "/b?drawer=zaydark&night=42"],
    ["RIDE_SEAT_STATUS", "decision-ride-9:2026-12-17-u3", "/events/9?date=2026-12-17&night=rides"],
  ]) {
    const message = { id: 50, threadId, contextType, body, subject: "Authorized handoff", fromUserId: 2, toUserId: 3 } as Message;
    const web = buildPushPayloadForMessage(message, 1);
    assert.equal(web.notification.navigate, `https://www.zaylist.com${destination}`);
    assert.equal(JSON.stringify(web).includes("Fake Avenue"), false);
    assert.equal(message.body, body);
  }
});

test("Mizzed notifications open the private thread without the place or reply on screen", () => {
  const message = {
    id: 88, contextType: "MISSED_CONNECTION", threadId: "mc_a6ce50e6-f310-41be-8303-239f53bd139a",
    subject: "Near Holocene", contextLabel: "Near Holocene", body: "Silver stars on my jacket",
    fromUserId: 1, toUserId: 2,
  } as Message;
  const intent = messageNotificationIntent(message, 1);
  assert.equal(intent.body, undefined);
  assert.equal(intent.destination, "/inbox?thread=" + message.threadId);
  const web = buildPushPayloadForMessage(message, 1);
  assert.doesNotMatch(JSON.stringify([web, intent]), /Holocene|Silver stars/);
  assert.equal(web.notification.title, "Missed connection reply");
  assert.equal(web.notification.navigate, "https://www.zaylist.com" + intent.destination);
});
