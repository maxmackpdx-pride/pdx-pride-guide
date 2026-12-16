import assert from "node:assert/strict";
import test from "node:test";
import { findLocationArea, getLocationArea, locationAreas } from "../shared/locationDisclosure";
import { projectLocation } from "./locationProjection";

const exact = { latitude: 45.516981, longitude: -122.652351, label: "Synthetic private address", privateNote: "Entry code" };

test("each area uses one fixed, public catalog point", () => {
  const ids = new Set(locationAreas.map(area => area.id));
  assert.equal(ids.size, locationAreas.length);
  const area = getLocationArea("buckman")!;
  assert.equal(findLocationArea("  BUCKMAN ")?.id, area.id);
  assert.equal(findLocationArea("Buckman, 123 Test St"), undefined);
  assert.deepEqual(projectLocation({ kind: "area-only", areaId: area.id }), {
    kind: "area-only", areaId: area.id, label: area.label, latitude: area.latitude, longitude: area.longitude,
  });
});

test("exact private location is permission-gated and uses the same public fallback for all other viewers", () => {
  const allowed = projectLocation({ kind: "authorized-exact", point: exact, allowed: true, areaId: "buckman" });
  assert.deepEqual(allowed, { kind: "authorized-exact", latitude: exact.latitude, longitude: exact.longitude, label: exact.label });
  for (const point of [exact, { ...exact, latitude: 45.518765 }]) {
    assert.deepEqual(
      projectLocation({ kind: "authorized-exact", point, allowed: false, areaId: "buckman" }),
      projectLocation({ kind: "area-only", areaId: "buckman" }),
    );
  }
});

test("missing areas, confidential locations and invalid public points fail closed", () => {
  const withheld = { kind: "withheld", latitude: null, longitude: null };
  assert.deepEqual(projectLocation({ kind: "withheld" }), withheld);
  assert.deepEqual(projectLocation({ kind: "area-only", areaId: "unknown-area" }), withheld);
  assert.deepEqual(projectLocation({ kind: "authorized-exact", point: exact, allowed: false }), withheld);
  assert.deepEqual(projectLocation({ kind: "public-exact", point: { latitude: 91, longitude: 0 } }), withheld);
  assert.deepEqual(projectLocation({ kind: "public-exact", point: null }), withheld);
});

test("verified public waypoints retain their exact coordinates", () => {
  const point = { latitude: 45.531234, longitude: -122.671234, label: "Synthetic venue" };
  assert.deepEqual(projectLocation({ kind: "public-exact", point }), { kind: "public-exact", ...point });
});
