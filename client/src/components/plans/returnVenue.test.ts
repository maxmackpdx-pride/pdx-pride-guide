import test from "node:test";
import assert from "node:assert/strict";
import type { Business } from "@/pages/Directory";
import { publishedPlanVenue, showingPlanVenue } from "./returnVenue";

const hall = {
  id: 6, name: "Alder Hall", type: "venue", status: "OPEN", description: "", address: "1 Test Ave",
  neighborhood: null, website: null, instagram: null, donateUrl: null, hours: null, phone: null,
  queerOwned: false, queerFriendly: true, imageUrl: null, lat: null, lng: null, isNew: false, createdAt: "",
} as Business;

test("W048 resolves the public venue for the chosen performance, including the structured room label", () => {
  const venue = { id: 6, name: "Alder Hall", href: "/directory/6/alder-hall" };
  assert.deepEqual(publishedPlanVenue("Alder Hall", [hall]), venue);
  assert.deepEqual(publishedPlanVenue(" ALDER HALL · Main Room", [hall]), venue);
  assert.equal(publishedPlanVenue("Alder", [hall]), null);
  assert.equal(publishedPlanVenue("Alder Hall Portland", [hall]), null);
  assert.equal(publishedPlanVenue("Private venue", [{ ...hall, name: "Private venue" }]), null);
});

test("W048 refuses conflicting names, ambiguous branches, removed places and unpublished substitutes", () => {
  const inactive = { ...hall, active: false };
  for (const rows of [
    [], [inactive], [{ ...hall, status: "CLOSED" }], [{ ...hall, type: "group" }],
    [hall, { ...hall, id: 7, name: "ALDER   HALL" }],
    [hall, { ...hall, id: 8, name: "Alder Hall · Main Room" }],
    [{ ...hall, locations: [{ label: "West", address: "1 Test Ave" }, { label: "East", address: "2 Test Ave" }] }],
  ]) assert.equal(publishedPlanVenue("Alder Hall · Main Room", rows), null);
});

test("W048 recognizes only the active Placez record and leaves angles, filters and other parameters intact", () => {
  for (const path of [
    "/directory/6/alder-hall", "/directory?place=6", "/b?drawer=placez&place=6&type=venue",
    "/placez/map?mode=mapz&mapRoom=placez&item=venue-6&zoom=13&lat=45.52&lng=-122.65&pitch=42&bearing=34&places.q=alder",
    "/placez/map?mode=mapz&place=6&layer=places",
  ]) {
    const url = new URL(path, "https://local.invalid");
    const before = url.href;
    assert.equal(showingPlanVenue(url.pathname, url.searchParams, 6), true);
    assert.equal(showingPlanVenue(url.pathname, url.searchParams, 7), false);
    assert.equal(url.href, before);
  }
  for (const path of [
    "/b?drawer=hub&place=6", "/placez/map?mode=afterz&place=6", "/placez/map?mode=mapz&event=12&place=6",
    "/placez/map?mode=mapz&item=venue-7&place=6", "/placez/map?mode=mapz&lat=45.52&lng=-122.65",
    "/placez/map?mapRoom=eventz&item=venue-6",
  ]) {
    const url = new URL(path, "https://local.invalid");
    assert.equal(showingPlanVenue(url.pathname, url.searchParams, 6), false);
  }
});
