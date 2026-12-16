import assert from "node:assert/strict";
import test from "node:test";
import type { Business, Event } from "@shared/schema";
import { buildRidezWaypoints } from "./ridezWaypoints";

test("Ridez landmarks derive from trusted public venues without exposing member or event coordinates", () => {
  const now = Date.parse("2099-08-10T14:00:00.000Z");
  const venue = { id: 21, name: "Fixture Outdoor Venue", address: "1 Fixture St", type: "venue", active: true, status: "OPEN", lat: 45.52, lng: -122.67 } as Business;
  const upcoming = {
    id: 1, title: "Public fixture event", status: "LIVE", isPublic: true, isPrivate: false,
    dateStart: "2099-08-11T18:00:00.000Z", dateEnd: "2099-08-11T20:00:00.000Z",
    venueName: venue.name, address: venue.address, lat: 45.512345, lng: -122.612345,
  } as Event;
  const events = [
    upcoming,
    { ...upcoming, id: 2, isHouseParty: true },
    { ...upcoming, id: 3, isPrivate: true },
    { ...upcoming, id: 4, address: "5 Spoofed Fixture St" },
    { ...upcoming, id: 5, address: "Register for address" },
    { ...upcoming, id: 6, dateStart: "2099-08-07T18:00:00.000Z", dateEnd: "2099-08-07T20:00:00.000Z" },
  ];
  const waypoints = buildRidezWaypoints(events, [venue], now);
  assert.deepEqual(waypoints.map(point => point.eventId), [1]);
  assert.equal(waypoints[0].lat, venue.lat);
  assert.equal(waypoints[0].lng, venue.lng);
  assert.equal(waypoints[0].locationDisclosure, "public-exact");
  assert.doesNotMatch(JSON.stringify(waypoints), /Fixture St|45\.512345|122\.612345|userId|remaining|member/);
  assert.deepEqual(buildRidezWaypoints(events, [{ ...venue, status: "CLOSED" }], now), []);
});
