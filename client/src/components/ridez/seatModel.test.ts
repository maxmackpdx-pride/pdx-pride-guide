import test from "node:test";
import assert from "node:assert/strict";
import type { RidePickup } from "@shared/ridePickups";
import {
  confirmedPickup,
  pickupInput,
  rideAction,
  rideTime,
  routeLabels,
  type RideContext,
  type SeatOffer,
} from "./seatModel";

const event: RideContext = {
  eventId: 821,
  date: "2026-12-26",
  venue: "Alder Hall",
  destination: "Downtown",
  title: "Phase",
  open: true,
};
const ride: SeatOffer = {
  id: 301,
  ticket: "current",
  driver: "Sam",
  area: "Central Eastside",
  myRequest: 1,
  remaining: 1,
  mine: false,
  requests: [],
  faces: [],
  plan: null,
};
const at = Date.parse("2026-12-27T04:20:00Z");
const seat: RidePickup = {
  id: "seat",
  version: 0,
  offerId: 301,
  eventId: 821,
  ticket: "current",
  day: event.date,
  title: event.title,
  peer: "Sam",
  driver: false,
  pickupAt: at,
  reminderAt: at - 600000,
  proposedAt: null,
  decision: null,
};

test("U16 and U56 cannot inherit another accepted seat, a stale response or an earlier occurrence", () => {
  assert.equal(confirmedPickup([seat], event, ride), seat);
  for (const invalid of [
    { myRequest: 0 as const },
    { myRequest: null },
    { id: 302 },
    { driver: "River" },
    { ticket: "replaced" },
    { declined: true },
    { mine: true },
  ])
    assert.equal(confirmedPickup([seat], event, { ...ride, ...invalid }), undefined);
  for (const next of [{ date: "2027-01-02" }, { eventId: 888 }])
    assert.equal(confirmedPickup([seat], { ...event, ...next }, ride), undefined);
});

test("RD2 only targets the accepted rider and active ticket within this driver's offer", () => {
  const request = { id: 2, username: "Jordan", accepted: 1, ticket: "current" };
  const mine = { ...ride, mine: true, myRequest: null, ticket: "driver", requests: [request] };
  const row = { ...seat, driver: true, peer: "Jordan" };
  assert.equal(confirmedPickup([row], event, mine, request), row);
  for (const change of [{ accepted: 0 }, { username: "Lee" }, { ticket: "replaced" }])
    assert.equal(confirmedPickup([row], event, mine, { ...request, ...change }), undefined);
  assert.equal(rideAction("/requests/2", "seat/a b"), "/requests/2?ticket=seat%2Fa%20b");
});

test("Pickup inputs use Portland time across devices, including next-day and midnight reminders", () => {
  assert.equal(pickupInput(at + 300000), "2026-12-26T20:25");
  assert.equal(rideTime(at - 300000, event.date), "8:15 PM");
  assert.equal(rideTime(Date.parse("2026-12-27T08:15:00Z"), event.date), "Dec 27 · 12:15 AM");
});

test("The pending route uses broad areas and keeps the private destination withheld", () => {
  const plan = {
    meeting: "Bay B",
    publicLandmark: "Private detail",
    leaveBy: at,
    oneWay: true,
    departed: false,
  };
  assert.deepEqual(routeLabels(event, { ...ride, plan: { ...plan, kind: "carpool" } }), {
    from: "Central Eastside",
    to: "Downtown",
  });
  assert.deepEqual(routeLabels(event, { ...ride, plan: { ...plan, kind: "afterz" } }), {
    from: "Central Eastside",
    to: "Private stop",
  });
  assert.deepEqual(routeLabels(event, { ...ride, plan: { ...plan, kind: "home" } }), {
    from: "Downtown",
    to: "Central Eastside",
  });
});

test("New planning evidence immediately revokes a cached meeting point", () => {
  const point = { ...seat, meeting: "Bay B" };
  const plan = { kind: "carpool" as const, leaveBy: at, oneWay: true,
    meeting: "Bay B", meetingDisclosure: "authorized-exact" as const, departed: false };
  assert.equal(confirmedPickup([point], event, { ...ride, plan }), point);
  for (const stale of [null, { ...plan, departed: true }, { ...plan, meeting: "Bay C" },
    { ...plan, meetingDisclosure: "withheld" as const }]) {
    assert.equal(confirmedPickup([point], event, { ...ride, plan: stale }), undefined);
  }
});
