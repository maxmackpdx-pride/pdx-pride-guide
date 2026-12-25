import assert from "node:assert/strict";
import test from "node:test";
import type { FriendPlan } from "@shared/friendPlans";
import { parsePacificDateTime } from "@shared/missedConnections";
import type { RidePickup } from "@shared/ridePickups";
import { scheduleRows, shiftDay } from "./scheduleRows";

const sat = "2027-03-13";
const sun = "2027-03-14";
const at = (time: string, day = sat) => parsePacificDateTime(day + "T" + time)!;
const show = { id: 12, title: "Phase", venue: "Alder Hall", day: "SAT", startsAt: at("21:00"), poster: null };
const event = {
  id: 12,
  title: "Phase",
  venueName: "Alder Hall",
  dateStart: sat + "T21:00",
  dayOfWeek: "SAT",
};
const plan: FriendPlan = {
  id: "s",
  name: "Saturday night",
  invited: false,
  city: "Portland",
  creator: { id: 1, name: "Lee" },
  members: [],
  startsAt: at("18:30"),
  privateStops: [{ at: at("23:45"), label: "Private stop" }],
  poll: {
    closesAt: at("16:00"),
    closed: true,
    revision: 1,
    myVote: 12,
    pick: 12,
    confirmedBy: 1,
    needsAnswer: false,
    choices: [{ eventId: 12, show, votes: 1 }],
  },
};
const seat: RidePickup = {
  id: "b",
  version: 1,
  offerId: 31,
  eventId: 12,
  day: sat,
  title: "Phase",
  peer: "Sam",
  driver: false,
  pickupAt: at("20:20"),
  reminderAt: at("20:10"),
  proposedAt: at("20:25"),
  decision: null,
};

test("U37 chronological personal schedule deduplicates repeated event links, keeps private time only", () => {
  const stop = {
    ...plan.privateStops[0],
    room: "secret",
    id: "private-id",
    address: "11 Alder",
    href: "/secret",
  };
  const result = scheduleRows(sat, [{ ...plan, privateStops: [stop, stop] }], [seat], [{ event }]);
  assert.deepEqual(result.openPlans, [{ id: "s", name: "Saturday night" }]);
  assert.deepEqual(result.rows, [
    { at: at("18:30"), label: "Saturday night" },
    { at: at("20:10"), ride: "reminder", label: "Pickup reminder" },
    { at: at("20:20"), ride: "pickup", label: "Pickup with Sam" },
    {
      at: at("21:00"),
      label: "Phase at Alder Hall",
      flyer: { src: null, day: "SAT" },
      href: "/events/12/phase?day=SAT&date=" + sat,
    },
    { at: at("23:45"), label: "Private stop" },
  ]);
  assert.deepEqual(scheduleRows(sat, [{ ...plan, invited: true }], [], []), { rows: [], openPlans: [] });
});

test("XKEEPCAL keeps the committed pickup and reminder until acceptance and omits reminders for drivers", () => {
  for (const pickup of [seat, { ...seat, proposedAt: null, decision: "kept" as const }]) {
    assert.deepEqual(
      scheduleRows(sat, [], [pickup], []).rows.map((r) => r.at),
      [at("20:10"), at("20:20")],
    );
  }
  const accepted = {
    ...seat,
    decision: "accepted" as const,
    proposedAt: null,
    pickupAt: at("20:25"),
    reminderAt: at("20:15"),
  };
  assert.deepEqual(
    scheduleRows(sat, [], [accepted], []).rows.map((r) => r.at),
    [at("20:15"), at("20:25")],
  );
  assert.deepEqual(scheduleRows(sat, [], [{ ...accepted, driver: true }], []).rows, [
    { at: at("20:25"), ride: "pickup", label: "Pick up Sam" },
  ]);
});

test("XSUN date selection follows Pacific days across DST and handles separate reminder days", () => {
  assert.equal(shiftDay(sat, 1), sun);
  assert.equal(shiftDay(sun, 1), "2027-03-15");
  assert.equal(shiftDay("2027-01-01", -1), "2026-12-31");
  const late = { ...seat, pickupAt: at("00:05", sun), reminderAt: at("23:55") };
  const walk = {
    ...plan,
    id: "w",
    name: "The walk",
    startsAt: at("12:00", sun),
    poll: null,
    privateStops: [],
  };
  const result = scheduleRows(
    sun,
    [plan, walk],
    [late],
    [{ event }],
    [{ at: at("13:00", sun), label: "Beach day" }],
  );
  assert.deepEqual(result.openPlans, [{ id: "w", name: "The walk" }]);
  assert.deepEqual(
    result.rows.map((row) => row.label),
    ["Pickup with Sam", "The walk", "Beach day"],
  );
  assert.deepEqual(scheduleRows(sat, [], [late], []).rows, [
    { at: at("23:55"), ride: "reminder", label: "Pickup reminder" },
  ]);
  const repeat = shiftDay(sat, 7);
  assert.equal(
    scheduleRows(repeat, [], [], [{ event, occurrenceDate: repeat }]).rows[0].at,
    at("21:00", repeat),
  );
});

test("A removed group pick cannot return to the schedule unless independently saved", () => {
  const removed = { ...plan, poll: { ...plan.poll!, pick: null, previousPick: 12 } };
  assert.equal(
    scheduleRows(sat, [removed], [], []).rows.some((r) => r.href),
    false,
  );
  assert.equal(
    scheduleRows(sat, [removed], [], [{ event }]).rows.some((r) => r.href),
    true,
  );
});

test("W048 and W053 keep only the chosen dinner alongside the original pickup and private time", () => {
  const dinner = { placeId: 9, name: "Sidecar", partySize: 3, startsAt: at("18:30"), revision: 1, notifyFailed: true };
  const current = { ...plan, dinner };
  const rows = scheduleRows(sat, [current], [seat], []).rows;
  assert.deepEqual(rows.map(row => row.label),
    ["Dinner at Sidecar", "Pickup reminder", "Pickup with Sam", "Phase at Alder Hall", "Private stop"]);
  assert.deepEqual(rows[0], { at: at("18:30"), label: "Dinner at Sidecar" });
  const revised = { ...plan, dinner: { ...dinner, name: "Juniper", placeId: 23, revision: 2 } };
  assert.deepEqual(scheduleRows(sat, [revised], [seat], []).rows,
    [{ at: at("18:30"), label: "Dinner at Juniper" }, ...rows.slice(1)]);
  assert.deepEqual(scheduleRows(sat, [{ ...current, invited: true }], [], []).rows, []);
  assert.deepEqual(scheduleRows(sun, [current], [], []).rows, []);
});
