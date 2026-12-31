import assert from "node:assert/strict";
import test from "node:test";
import { discoveryRooms } from "@shared/discoveryRooms";
import { outzDestinationSelection, outzDestinationClosedUrl } from "@/lib/mapBookmarks";
import { directoryBrowseHref, directorySelection } from "@/components/placez/directoryEntry";
import { mainMapEntry, type MainMapRoom } from "./fullMap";
import { mainBoardPin } from "./sharedMapWorld";
import { fullMapHref, adjacentMapHref, mapContentQuery, resolveMapEntry, retainPublicMapCamera, sharedMapRoomHref } from "./fullMap";

const url = (path: string) => new URL(path, "https://www.zaylist.com");
function open(path: string) {
  const {pathname, searchParams} = url(path);
  return resolveMapEntry(pathname, searchParams);
}

test("all 2.0 map buttons and bare links select their own room", () => {
  for (const room of discoveryRooms) {
    if (room !== "hub") assert.equal(open(fullMapHref(room)).room, room);
  }
  for (const [path, room] of Object.entries({
    "/placez/map": "placez", "/mapz": "placez", "/map-demo?mapRoom=unknown": "placez",
    "/placez/map?drawer=ridez": "ridez", "/map?layer=events": "eventz",
    "/map?layer=rezources": "needz", "/map?layer=gigz": "gigz",
    "/map?board=giftz": "boardz", "/map?layer=housing": "houz",
    "/map?mode=boardz&layer=mizzed": "mizzed",
    "/outzide": "outzide", "/outzide/share/sauvie-island": "outzide",
    "/map?mode=outzide&mapRoom=eventz": "outzide",
    "/map?mode=zaydark&mapRoom=hub": "zaydark", "/map?gathering=id": "afterz",
  })) {
    const {room: selected, normalized} = open(path);
    assert.equal(selected, room, path);
    if (normalized) {
      const reload = open(url(path).pathname + "?" + normalized);
      assert.equal(reload.room, room);
      assert.equal(reload.normalized, null);
    }
  }
});

test("board links retain their source room even after the marker closes", () => {
  for (const [query, layer, expected] of [
    ["gig=42", "gigz", "gigz"], ["gift=42", "giftz", "boardz"], ["sell=42", "sellz", "boardz"],
    ["board=housing&post=42", "houz", "houz"], ["item=board-mizzed-42", "mizzed", "mizzed"],
  ]) {
    const {normalized, record, room} = open("/map?zoom=12&" + query);
    assert.equal(record.mode, "boardz");
    assert.equal(record.selectedId, "board-" + layer + "-42");
    assert.equal(room, expected);
    assert.ok(normalized);
    assert.equal(normalized.get("zoom"), "12");
    assert.equal(open("/map?" + normalized).normalized, null);
    normalized.delete("item");
    assert.equal(open("/map?" + normalized).room, expected);
  }
});

test("map details retain event IDs, wall selection and camera", () => {
  const ride = open("/placez/map?mode=mapz&item=event-7&mapRoom=ridez");
  assert.equal(ride.room, "ridez");
  assert.deepEqual(ride.record.native, {kind:"event",id:"7"});
  assert.equal(open("/map?item=event-7-20261213").record.selectedId, "event-7-20261213");
  const share = url("/outzide/share/sauvie-island?tab=Wall&wallPost=3&zoom=9");
  assert.equal(outzDestinationSelection(share.pathname, share.searchParams, "outzide"), "sauvie-island");
  assert.equal(outzDestinationClosedUrl(share), "/outzide?zoom=9");
  const camera = "&lat=45&lng=-122&zoom=9&pitch=20&bearing=180";
  assert.equal(mapContentQuery("type=bar&item=venue-3-1" + camera), "type=bar");
  assert.equal(adjacentMapHref("gigz", url("/map?gathering=abc&auth=login" + camera)),
    "/map?mode=boardz&layer=gigz&mapRoom=gigz" + camera);
});

test("Placez, Needz, Eventz, Glitz and Ridez keep a common canvas URL across room switches", () => {
  for (const path of ["/placez/map", "/map"]) {
    const source = url(path + "?mode=mapz&item=venue-42&q=coffee&lat=45.523&lng=-122.65&zoom=14.5&pitch=0&bearing=19");
    for (const room of ["placez","needz","eventz","boardz","ridez"] as const) {
      const next = url(sharedMapRoomHref(room, source));
      assert.equal(next.pathname, path);
      assert.equal(open(next.href).room, room);
      for (const key of ["lat","lng","zoom","pitch","bearing"]) assert.equal(next.searchParams.get(key),source.searchParams.get(key));
      assert.equal(next.searchParams.has("item"),false);
      assert.equal(next.searchParams.has("q"),false);
    }
  }
  assert.equal(open("/placez/map?mapRoom=glitz").room,"boardz");
});

test("standalone desktop switches retain only the public map camera", () => {
  const source = url("/outzide?item=trail&gathering=private&tab=Wall&lat=45.523&lng=-122.65&zoom=14.5&pitch=invalid&bearing=19");
  assert.equal(retainPublicMapCamera("/placez/map?mode=mapz",source),
    "/placez/map?mode=mapz&lat=45.523&lng=-122.65&zoom=14.5&bearing=19");
});

test("directory details respect canonical IDs, legacy links and map ownership", () => {
  const params = new URLSearchParams("place=42&q=coffee&type=cafe");
  assert.equal(directorySelection("/directory/8/kann", params), 8);
  assert.equal(directorySelection("/directory", params), 42);
  assert.equal(directorySelection("/placez/map", params), null);
  assert.deepEqual(open("/placez/map?" + params).record.native, {kind:"place",id:"42"});
  assert.equal(directoryBrowseHref(params), "/b?drawer=placez&type=cafe&q=coffee");
  params.set("drawer", "placez");
  assert.equal(directorySelection("/b/", params), 42);
  for (const value of ["-7", "1.5", "1e5", "0", "9/invalid", "996874957063192399"]) {
    params.set("place", value);
    assert.equal(directorySelection("/directory", params), null);
  }
});


test("the discontinued bare Board map enters Haüz while Glitz keeps its explicit drawer", () => {
  const entry = open("/map?mode=boardz&lat=45.52&lng=-122.65&zoom=13");
  assert.equal(entry.room, "houz");
  assert.equal(entry.normalized?.get("layer"), "housing");
  assert.equal(entry.normalized?.get("mapRoom"), "houz");
  assert.equal(entry.normalized?.get("zoom"), "13");
  assert.equal(open("/map?mode=boardz&mapRoom=glitz").room, "boardz");
});

test("the housing map is its own houz mode and old mode=boardz housing links redirect to it", () => {
  const legacy = open("/map?mode=boardz&layer=housing&mapRoom=houz");
  assert.equal(legacy.room, "houz");
  assert.equal(legacy.record.mode, "boardz");
  assert.equal(legacy.normalized?.get("mode"), "houz");
  const current = open("/map?mode=houz&layer=housing&mapRoom=houz");
  assert.equal(current.room, "houz");
  assert.equal(current.record.mode, "boardz");
  assert.equal(current.normalized, null);
  assert.equal(open("/map?mode=houz").room, "houz");
  assert.equal(fullMapHref("houz"), "/map?mode=houz&layer=housing&mapRoom=houz");
  assert.equal(open("/map?mode=boardz&mapRoom=glitz").normalized?.get("mode") ?? "boardz", "boardz");
});

test("a main world remains authoritative over the map's legacy mode and markers", () => {
  for (const [room,mode] of Object.entries({
    placez:"mapz", scenez:"mapz", eventz:"mapz", needz:"mapz", ridez:"mapz",
    houz:"boardz", gigz:"boardz", boardz:"boardz", afterz:"afterz", zaydark:"zaydark", outzide:"outzide",
  })) {
    const entry=mainMapEntry(room as MainMapRoom);
    assert.equal(entry.room,room);
    assert.equal(entry.record.mode,mode);
    assert.equal(entry.record.selectedId,undefined);
    assert.equal(entry.record.native,undefined);
    assert.equal(entry.normalized,null);
  }
});

test("only real server-placed board records in the matching family are eligible on a main map", () => {
  const gig={boardFamily:"gigz", synthetic:false, coordinates:[-122.67,45.52]};
  assert.equal(mainBoardPin("gigz", gig),true);
  assert.equal(mainBoardPin("houz", {...gig,boardFamily:"houz"}),true);
  for(const room of ["boardz","houz","zaydark","afterz","placez"] as const) assert.equal(mainBoardPin(room, gig),false);
  for(const bad of [{synthetic:true},{synthetic:undefined},{coordinates:null},{coordinates:[0,NaN]},{boardFamily:"giftz"}]) {
    assert.equal(mainBoardPin("gigz",{...gig,...bad}),false);
  }
});
