import test from "node:test";
import assert from "node:assert/strict";
import type { FriendPlan } from "@shared/friendPlans";
import type { RidePickup } from "@shared/ridePickups";
import {
  confirmedPickup,
  planRideRoute,
  matchesPlanRide,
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

const showAt = Date.parse("2026-12-27T05:00:00Z");
const dinnerAt = Date.parse("2026-12-27T02:30:00Z");
const target = Date.parse("2026-12-27T04:45:00Z");
const plan: FriendPlan = {
  id: "private-plan", name: "Saturday night", startsAt: dinnerAt, city: "Portland",
  creator: { id: 1, name: "Jordan" }, invited: false,
  members: [{ id: 1, name: "Jordan", status: "joined", attendance: "confirmed" }],
  privateStops: [{ at: showAt + 7200000, label: "Private stop" }],
  dinner: { placeId: 33, name: "Sidecar", partySize: 3, startsAt: dinnerAt, revision: 1, notifyFailed: false },
  poll: {
    closesAt: dinnerAt, closed: true, revision: 2, myVote: event.eventId, myArrival: "own",
    pick: event.eventId, confirmedBy: 1, needsAnswer: false,
    choices: [{ eventId: event.eventId, votes: 2, show: {
      id: event.eventId, startsAt: showAt, title: event.title, venue: event.venue, day: "SAT", poster: null,
    } }],
  },
};

test("W046/W209 carries only the public plan leg and the arrival goal, independent of driver information", () => {
  const route = planRideRoute(plan, at);
  assert.deepEqual(route, {
    origin: "Sidecar", destination: "Alder Hall", arriveBy: target, eventId: event.eventId, eventStartsAt: showAt,
  });
  assert.equal(rideTime(route!.arriveBy, event.date), "8:45 PM");
  assert.equal(planRideRoute({ ...plan, dinner: { ...plan.dinner!, name: "Juniper" } }, at)?.origin, "Juniper");
  const live = { ...event, eventStartsAt: showAt };
  assert.ok(matchesPlanRide(route!, live));
  assert.ok(matchesPlanRide({ ...route!, destination: "Alder Hall · Main Room" }, live));
  for (const change of [
    { open: false }, { venue: "Another venue" }, { destination: "Private venue" }, { date: "2026-12-27" },
    { eventStartsAt: null }, { eventStartsAt: showAt + 3600000 }, { eventId: 822 },
  ]) assert.equal(matchesPlanRide(route!, { ...live, ...change }), false);
  assert.deepEqual(routeLabels(live, ride), { from: ride.area, to: "Downtown" });
  assert.equal(confirmedPickup([seat], live, ride), seat);
});

test("W209 never infers a goal from a lone show, an unresolved vote or an existing ride", () => {
  const poll = plan.poll!;
  for (const change of [
    { dinner: null }, { invited: true }, { poll: null }, { poll: { ...poll, pick: null } },
    { poll: { ...poll, myArrival: "ride" as const } },
    { poll: { ...poll, choices: [{ eventId: event.eventId, show: null, votes: null }] } },
    { dinner: { ...plan.dinner!, startsAt: target } },
    { dinner: { ...plan.dinner!, startsAt: dinnerAt - 86400000 } },
  ]) assert.equal(planRideRoute({ ...plan, ...change }, at), undefined);
  assert.equal(planRideRoute(plan, target), undefined);
});
