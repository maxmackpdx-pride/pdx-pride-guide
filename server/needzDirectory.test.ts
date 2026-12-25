import test from "node:test";
import assert from "node:assert/strict";
import { RESOURCE_CATEGORIES, type ResourceOrg } from "../client/src/lib/resourcesData";

const orgs = RESOURCE_CATEGORIES.flatMap(category => category.orgs);
const providers = (categoryId: string) =>
  RESOURCE_CATEGORIES.find(category => category.id === categoryId)!.orgs;

test("U118, U119 and U121 offer published resources independently of food search", () => {
  const clinics = providers("health").filter(org => org.hours && org.url);
  assert.ok(clinics.length);
  assert.ok(orgs.some(org => org.serviceTags?.includes("Peer support") && org.url));
  assert.ok(providers("health").some(org =>
    org.name === "Oregon Health Plan (OHP)" && org.programs?.some(p => p.name === "Housing benefits" && p.url)));
  assert.ok(providers("safety").some(org =>
    org.programs?.some(p => p.name === "Eviction Defense Project" && p.url)));
  assert.equal(orgs.some(org => ["Eastbank Pantry", "Eastbank Clinic", "Rainbow Peer Support"].includes(org.name)), false);
});

test("U121 separates Oregon 211info from Washington 211 without inventing physical offices", () => {
  const housing = providers("safety");
  const oregon = housing.find(org => org.name === "211info")!;
  const washington = housing.find(org => org.name === "Washington 211")!;
  assert.equal(oregon.scope, "Oregon");
  assert.equal(oregon.url, "https://www.211info.org/");
  assert.match(washington.scope, /Vancouver, WA/);
  assert.equal(washington.url, "https://wa211.org/");
  assert.equal(washington.phone, "tel:211");
  for (const org of [oregon, washington]) {
    assert.equal(org.lat, undefined);
    assert.equal(org.lng, undefined);
    assert.equal(org.addr, undefined);
  }
});

test("ND1 keeps confidential providers and programs reachable without revealing a location", () => {
  function directory(org: ResourceOrg): ResourceOrg[] {
    return [org, ...(org.programs ?? []).flatMap(directory)];
  }
  const withheld = orgs.flatMap(directory).filter(org => org.locationDisclosure === "withheld");
  assert.ok(withheld.length);
  for (const org of withheld) {
    assert.ok(org.phone || org.url, org.name);
    for (const key of ["lat", "lng", "addr", "mailingAddress", "locations"]) {
      assert.equal(Object.hasOwn(org, key), false, org.name);
    }
  }
});
