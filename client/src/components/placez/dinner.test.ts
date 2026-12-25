import assert from "node:assert/strict";
import test from "node:test";
import type {Business} from "@/pages/Directory";
import {defaultDinner, dinnerAnchor, dinnerDistance, dinnerInstant, dinnerSummary, filterDinner, type Dinner} from "./dinner";
import {discoveryListing} from "./discoveryListing";

const point = {lat:45.52, lng:-122.67};
const dinner: Dinner = {when:"2030-05-18T18:30", anchorId:1, radius:1, party:3};
function listing(id: number, props: Partial<Business> = {}) {
  const place: Business = {
    ...point, id, name:"Restaurant " + id, type:"restaurant", description:"Dinner and drinks",
    address:"1 Broadway", neighborhood:"Portland", phone:null, website:null, instagram:null,
    donateUrl:null, hours:"Sat 5pm-11pm", queerOwned:false, queerFriendly:true, imageUrl:null,
    isNew:false, ...props,
  };
  // Simulate opening the drawer on a day when the restaurant is closed.
  return discoveryListing(place, {day:1, minute:600});
}
const anchor = listing(1,{name:"Alder Hall", type:"venue", hours:null});
const nearby = listing(2,{name:"Sidecar", lat:45.524});
const farther = listing(3,{name:"Juniper", lat:45.54});
const all = [anchor, nearby, farther];

test("U3 counts only the base candidates, respecting Pacific posted hours and radius", () => {
  assert.equal(nearby.open, false);
  assert.equal(filterDinner(all, all, null), all);
  assert.deepEqual(filterDinner(all, all, dinner), [nearby]);
  assert.deepEqual(filterDinner([farther], all, dinner), []);
  assert.deepEqual(filterDinner([farther, nearby], all, {...dinner, radius:2}), [farther, nearby]);
  assert.equal(dinnerDistance(nearby, all, dinner), "0.3 mi");
  assert.equal(dinnerDistance(farther, all, dinner), "");
  assert.equal(dinnerSummary(dinner, all), "Sat 6:30 PM · Table for 3 · Near Alder Hall");
  assert.equal(dinnerSummary({...dinner, party:5}, all), "Sat 6:30 PM · Table for 5+ · Near Alder Hall");
  assert.deepEqual(filterDinner(all, all, {...dinner, party:5}), [nearby]);
});

test("U70 defaults to the next local evening and rejects invalid Pacific wall times", () => {
  assert.equal(defaultDinner(Date.parse("2030-05-19T01:00:00Z")).when, "2030-05-18T18:30");
  assert.equal(defaultDinner(Date.parse("2030-05-19T02:00:00Z")).when, "2030-05-19T18:30");
  assert.equal(dinnerInstant(dinner.when), Date.parse("2030-05-19T01:30:00Z"));
  assert.equal(dinnerInstant("2026-03-08T02:30"), null);
  assert.equal(dinnerInstant("2026-02-29T18:30"), null);
  for (const when of ["", "2030-05-18", "2030-05-18T18:30Z", "2026-03-08T02:30"]) {
    assert.deepEqual(filterDinner(all, all, {...dinner, when}), []);
  }
});

test("Only known hours count, including overnight hours and 24-hour stores", () => {
  const noHours = listing(4,{hours:null});
  const ambiguous = listing(5,{hours:"By appointment"});
  const closed = listing(6,{hours:"24 hours daily", status:"CLOSED"});
  const late = listing(7,{hours:"Sat 10pm to 2am"});
  const always = listing(8,{hours:"24/7"});
  const food = [noHours, ambiguous, closed, late, always];
  assert.deepEqual(filterDinner(food, all, dinner), [always]);
  assert.deepEqual(filterDinner(food, all, {...dinner, when:"2030-05-19T01:55"}), [late, always]);
  assert.deepEqual(filterDinner(food, all, {...dinner, when:"2030-05-19T02:00"}), [always]);
});

test("A missing anchor cannot broaden a search and no distance is inferred from missing coordinates", () => {
  const missing = listing(9,{lat:null,lng:null});
  const current = {...dinner, anchorId:null};
  assert.deepEqual(filterDinner([nearby], [nearby], dinner), []);
  assert.deepEqual(filterDinner([missing], all, dinner), []);
  assert.deepEqual(filterDinner([missing], all, current), [missing]);
  assert.equal(dinnerDistance(missing, all, current), "");
  assert.equal(dinnerAnchor(missing), null);
  assert.equal(dinnerAnchor(listing(10, {lat:NaN})), null);
});

test("Hours and distance must match at the same storefront", () => {
  const chain = listing(11,{locations:[
    {label:"Downtown", address:"A", ...point, hours:"Sat 8am-2pm"},
    {label:"North", address:"B", ...point, lat:45.54, hours:"Sat 5pm-11pm"},
  ]});
  assert.equal(dinnerAnchor(chain), null);
  assert.deepEqual(filterDinner([chain], all, dinner), []);
  assert.deepEqual(filterDinner([chain], all, {...dinner, radius:2}), [chain]);
  assert.equal(dinnerDistance(chain, all, {...dinner, radius:2}), "1.4 mi");
});
