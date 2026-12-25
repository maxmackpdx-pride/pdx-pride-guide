import assert from "node:assert/strict";
import test from "node:test";
import { drawerRoute, drawerFallback } from "./drawerRoutes";

function resolve(value: string) {
  const {pathname, searchParams} = new URL(value, "https://www.zaylist.com");
  const before = searchParams.toString();
  const route = drawerRoute(pathname, searchParams);
  assert.equal(searchParams.toString(), before);
  return route;
}

test("Needz aliases retain the support door and public resources on a cold link", () => {
  for (const path of ["/needz", "/resources", "/rezources"]) {
    for (const option of ["door=talk", "door=urgent", "resource=q-center", "door=find&cat=food"]) {
      assert.deepEqual(resolve(path + "?" + option), { room: "needz" });
    }
  }
  assert.equal(drawerFallback("/needz", "needz", new URLSearchParams("door=talk&cat=food")), "/needz?cat=food");
});

test("contextual forms keep their original route, simple submissions use the existing builder", () => {
  for (const url of ["/submit", "/submit?mode=apply", "/submit?mode=suggest", "/submit/claim/8", "/submit?mode=submit&place=9"])
    assert.deepEqual(resolve(url), {room:"eventz", embedded:true});
  assert.deepEqual(resolve("/submit?mode=submit"), {room:"eventz", builder:"eventz"});
  assert.deepEqual(resolve("/boardz?board=housing&compose=1&intent=forming"), {room:"houz", builder:"housing"});
  assert.deepEqual(resolve("/boardz?board=gigz&compose=1&event=589"), {room:"gigz", embedded:true});
});

test("a post ID selects its board and close preserves the list scope", () => {
  assert.deepEqual(resolve("/boardz?board=housing&mine=1"), {room:"houz"});
  assert.deepEqual(resolve("/boardz?board=mizzed&compose=1&place=52"), {room:"mizzed", builder:"mizzed"});
  assert.deepEqual(resolve("/boardz?board=mizzed&compose=1&place=52&event=88"), {room:"mizzed", embedded:true});
  assert.deepEqual(resolve("/boardz?board=mizzed&post=99"), {room:"mizzed"});
  assert.deepEqual(resolve("/boardz?board=giftz&post=outz%3A823"), {room:"outzide"});
  const source = new URLSearchParams("post=gigz%3A52&saved=1&intent=hiring&listing=1");
  assert.equal(drawerFallback("/boardz", "gigz", source), "/boardz?saved=1&intent=hiring&board=gigz");
});

test("venue, scene, wall and shared event routes stay distinct", () => {
  assert.deepEqual(resolve("/directory/42/venue?type=bar&q=test"), {room:"placez"});
  assert.deepEqual(resolve("/directory?place=617&type=outzide"), {room:"placez"});
  assert.deepEqual(resolve("/directory?type=outzide&sub=beach"), {room:"outzide"});
  assert.deepEqual(resolve("/scenez?tab=news"), {room:"scenez"});
  assert.deepEqual(resolve("/z/running-group"), {room:"scenez", embedded:true});
  assert.deepEqual(resolve("/events/10/listing?date=2027-04-22"), {room:"eventz"});
  assert.equal(resolve("/flyer-wall"), null);
});
