import test from "node:test";
import assert from "node:assert/strict";
import { filterWorldRows, locateWorldRow } from "./mapWorlds";

test("map search and distance inputs contain projected locations only", () => {
  const privatePoint = { lat: 45.5123456, lng: -122.6178542 };
  const raw = { id: 8, mapPoint: privatePoint, eventLat: privatePoint.lat, eventLng: privatePoint.lng, ...privatePoint };
  const withheld = locateWorldRow(raw, "giftz");
  assert.equal(withheld.lat, null);
  assert.equal(withheld.lng, null);
  assert.equal(withheld.locationLabel, "Location withheld");
  assert.equal(Object.hasOwn(withheld, "mapPoint"), false);
  assert.equal(Object.hasOwn(withheld, "eventLat"), false);
  const area = locateWorldRow({ id: 9, neighborhood: "Pearl District", mapPoint: {
    ...privatePoint, disclosure: "area-only", areaId: "pearl",
  }}, "giftz");
  assert.equal(area.lat, 45.531);
  assert.equal(area.lng, -122.684);
  assert.equal(area.approximate, true);
  for (const query of ["45.5123", "-122.6178", "5123456", "6178542"]) {
    assert.deepEqual(filterWorldRows([withheld, area], "giftz", new URLSearchParams({ "giftz.q": query })), []);
  }
  assert.deepEqual(filterWorldRows([withheld, area], "giftz", new URLSearchParams({ "giftz.area": "Pearl" })), [area]);
});

test("venue-like names and untrusted pickups cannot manufacture a public point", () => {
  const spoof = locateWorldRow({ id: 3, venueHint: "Test Hall", eventLat: 45.51, eventLng: -122.67 }, "mizzed");
  assert.equal(spoof.lat, null);
  const mapPoint = { lat: 45.52, lng: -122.67, venueId: 1, disclosure: "public-exact", label: "Test Hall" };
  const gig = locateWorldRow({ id: 9, businessId: 1, mapPoint }, "gigz");
  assert.equal(gig.lat, 45.52);
  assert.equal(gig.approximate, false);
  const remote = locateWorldRow({ id: 10, businessId: 1, isRemote: true, mapPoint }, "gigz");
  assert.equal(remote.lat, null);
  assert.equal(remote.locationLabel, "Remote");
  assert.equal(locateWorldRow({ id: 2, mapPoint }, "sellz").lat, null);
});
