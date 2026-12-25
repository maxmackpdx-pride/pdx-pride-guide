import { test } from "node:test";
import assert from "node:assert/strict";
import { searchBuildings, matchSearchBuckets, type DirectoryResult } from "./searchBuildings";

const address = "311 SE Fourth St, Portland, OR";
const main = {type: "place", id:"place:1", name:"Alder Hall", address};
const east = {type: "place", id:"place:2", name:"East Studio", address:"311 SE Fourth St. Portland OR"};
const show = {type:"event", id:"event:10", name:"Phase", venueName:main.name};
const job = {type:"gig", id:"gig:11", name:"Opening DJ", location:east.name};
const items: DirectoryResult[] = [main, east, show, job];

test("U83 and HP3 preserve the room, show and job destinations regardless of entry point", () => {
  for (const q of ["Alder Hall", "phase", "311 se fourth", "opening dj", "East Studio"]) {
    const hits = matchSearchBuckets<DirectoryResult>([[main,east],[show],[job]],q).flat();
    assert.equal(new Set(hits).size,4);
    const [building] = searchBuildings(hits);
    assert.equal(building.rooms.length,2);
    assert.deepEqual(building.related,[show,job]);
  }
});
test("No private stop, city, ambiguous venue, or free-text gig address creates a room link", () => {
  assert.deepEqual(searchBuildings(items.map(item=>({...item,address:"Portland, OR"}))),[]);
  assert.deepEqual(searchBuildings<DirectoryResult>([main,{...job,location:address},{...show,address}]),[]);
  assert.deepEqual(searchBuildings([...items,{...main,id:"place:3",address:"978 NE Fifth St"}])[0].related,[job]);
  assert.deepEqual(matchSearchBuckets<DirectoryResult>([[{...show,address}],[job]],"311 SE"),[[],[]]);
});
