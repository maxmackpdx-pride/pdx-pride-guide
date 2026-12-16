import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import type { AddressInfo } from "node:net";
import { listNeedzMapWaypoints, needzWaypoints } from "./needzMap";
import { RESOURCE_MAP_ENTRIES, type ResourceMapEntry } from "../client/src/lib/resourceMap";
import { buildWaypoints } from "./boardMapPlacement";

test("Needz directory keeps withheld information discoverable without assigning a point", () => {
  const confidential = {
    org: {
      name: "Synthetic confidential shelter",
      scope: "Portland",
      desc: "Call for help.",
      locationDisclosure: "withheld",
      lat: 45.51234,
      lng: -122.63456,
    },
    categories: [{ id: "safety" }],
    locations: [{ name: "Synthetic confidential shelter", address: "Synthetic address", lat: 45.51234, lng: -122.63456 }],
  } as unknown as ResourceMapEntry;
  const publicIntake = {
    ...confidential,
    org: { ...confidential.org, name: "Synthetic public intake office", locationDisclosure: undefined, lat: 45.50876, lng: -122.69876 },
  };
  const pins = needzWaypoints([confidential, publicIntake]);
  assert.deepEqual(pins.map(pin => [pin.resource, ...pin.coordinates]), [["Synthetic public intake office", -122.69876, 45.50876]]);
  assert.doesNotMatch(JSON.stringify(pins), /confidential|45\.51234|-122\.63456|Synthetic address/);
  assert.deepEqual(buildWaypoints({ resources: [confidential], businesses: [], events: [] }), []);
});

test("Needz public endpoint returns only vetted public coordinates and disallows caching", async () => {
  const app = express();
  app.get("/api/needz/map-waypoints", listNeedzMapWaypoints);
  const listener = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => listener.once("listening", resolve).once("error", reject));
  try {
    const url = `http://127.0.0.1:${(listener.address() as AddressInfo).port}/api/needz/map-waypoints`;
    const withheld = RESOURCE_MAP_ENTRIES.filter(entry => entry.org.locationDisclosure === "withheld");
    assert.ok(withheld.length);
    const expected = needzWaypoints();
    assert.ok(expected.length);
    for (const query of ["", "?q=shelter&lat=45.51234&lng=-122.63456", "?category=safety&zoom=18"]) {
      const response = await fetch(url + query);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.deepEqual(await response.json(), expected);
    }
    for (const { org, locations } of withheld) {
      assert.equal(locations.length, 0);
      assert.equal(org.lat, undefined);
      assert.equal(org.lng, undefined);
      assert.equal(org.addr, undefined);
      assert.ok(!expected.some(pin => pin.resource === org.name));
    }
  } finally {
    listener.close();
  }
});
