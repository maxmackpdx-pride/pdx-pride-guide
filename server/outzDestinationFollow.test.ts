import assert from "node:assert/strict";
import { after, test } from "node:test";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";

mkdirSync(".local", { recursive: true });
const directory = mkdtempSync(path.resolve(".local/outz-follows-"));
process.env.DATABASE_PATH = path.join(directory, "data.db");
copyFileSync("data.db", process.env.DATABASE_PATH);
const { sqlite, storage } = await import("./storage");
const { createOutzWallPost, followOutzDestination, isFollowingOutzDestination, unfollowOutzDestination,
  getOutzBoardCounts, getOutzBoardPosts, getOutzWallPosts, updateOutzWallPost } = await import("./outzSocial");
// Storage starts this seed import during boot; finish it before closing the fixture DB.
await import("./qsearch/seedMissingYearround");
after(() => { sqlite.close(); rmSync(directory, { recursive: true, force: true }); });

const user = (name: string) => Number(sqlite.prepare("INSERT INTO users(username,email,password_hash) VALUES(?,?,?)")
  .run(`follow_${name}`, `${name}@outz-follow.test`, "test-only").lastInsertRowid);
const viewer = user("viewer"), stranger = user("stranger"), author = user("author");

test("destination save totals count each member once and expose only numbers", () => {
  const place = "save-count-test";
  followOutzDestination(viewer, place, "Test");
  followOutzDestination(viewer, place, "Test again");
  followOutzDestination(stranger, place, "Test");
  assert.equal(getOutzBoardCounts().saved[place], 2);
  assert.equal(getOutzBoardCounts(author).saved[place], 2);
  unfollowOutzDestination(stranger, place);
  assert.equal(getOutzBoardCounts().saved[place], 1);
  unfollowOutzDestination(viewer, place);
  assert.equal(getOutzBoardCounts().saved[place] ?? 0, 0);
});

test("Buddy choices persist, filter before pagination and respect blocks and ownership", () => {
  const placeId = "buddy-test";
  const base = { placeId, userId: author, body: "Hiking Saturday", tripDate: null, postKind: "LOOKING_FOR_COMPANY" };
  const first = createOutzWallPost({ ...base, buddyPreference: "Nude-friendly" });
  createOutzWallPost({ ...base, postKind: "HIKE_BUDDY", buddyPreference: "Either way" });
  createOutzWallPost({ ...base, postKind: "CAMP_BUDDY", buddyPreference: "Keep it clothed" });
  const old = createOutzWallPost(base);
  const other = createOutzWallPost({ ...base, postKind: "CARPOOL" });
  assert.equal(getOutzWallPosts(placeId, viewer).find(p => p.id === old.id)?.buddyPreference, null);
  assert.deepEqual(getOutzBoardCounts(viewer).items.find(r => r.placeId === placeId)?.preferences,
    { "Nude-friendly": 1, "Either way": 1, "Keep it clothed": 1 });
  assert.equal(getOutzBoardPosts(viewer, false, first.id)[0].buddyPreference, "Nude-friendly");
  assert.throws(() => createOutzWallPost({ ...base, postKind: "TRIP_NOTE", buddyPreference: "Either way" }));
  assert.throws(() => createOutzWallPost({ ...base, buddyPreference: "other" as never }));
  assert.equal(updateOutzWallPost(other.id, author, "Ride", "Either way"), false);
  assert.equal(updateOutzWallPost(first.id, viewer, "Change", "Either way"), false);
  assert.equal(updateOutzWallPost(first.id, author, "A new plan"), true);
  for (let i = 0; i < 85; i++) createOutzWallPost({ ...base, postKind: "TRIP_NOTE" });
  const matched = () => getOutzWallPosts(placeId, viewer, undefined, "Nude-friendly");
  assert.deepEqual(matched().map(p => p.id), [first.id]);
  storage.blockMember(viewer, author);
  assert.deepEqual(matched(), []);
  assert.equal(getOutzBoardCounts(viewer).items.some(r => r.placeId === placeId), false);
  storage.unblockMember(viewer, author);
  assert.equal(updateOutzWallPost(first.id, author, "Changed", "Either way"), true);
  assert.deepEqual(matched(), []);
  assert.equal(getOutzBoardCounts().items.find(r => r.placeId === placeId)?.preferences?.["Either way"], 2);
  assert.equal(updateOutzWallPost(first.id, author, "Changed", null), true);
  assert.equal(getOutzBoardPosts(author, true, first.id)[0].buddyPreference, null);
});

test("destination follows place public wall posts in the member Hub, then stops on unfollow", () => {
  createOutzWallPost({ placeId: "rooster-rock", userId: author, postKind: "TRIP_NOTE", body: "Trail is muddy today", tripDate: null });
  assert.equal(storage.getHubFeed({ viewerUserId: viewer, tab: "posts" }).items.some(item => item.kind === "outz"), false);
  followOutzDestination(viewer, "rooster-rock", "Rooster Rock");
  assert.equal(isFollowingOutzDestination(viewer, "rooster-rock"), true);
  const items = storage.getHubFeed({ viewerUserId: viewer, tab: "posts" }).items;
  const post = items.find(item => item.kind === "outz" && item.text === "Trail is muddy today");
  assert.equal(post?.action, "Posted at Rooster Rock");
  assert.equal(post?.link, "/outzide?place=rooster-rock&wall=1");
  assert.equal(storage.getHubFeed({ viewerUserId: stranger, tab: "posts" }).items.some(item => item.id === post?.id), false);
  assert.equal(storage.getHubFeed({ tab: "posts" }).items.some(item => item.kind === "outz"), false);
  storage.blockMember(viewer, author);
  assert.equal(storage.getHubFeed({ viewerUserId: viewer, tab: "posts" }).items.some(item => item.id === post?.id), false);
  storage.unblockMember(viewer, author);
  unfollowOutzDestination(viewer, "rooster-rock");
  assert.equal(isFollowingOutzDestination(viewer, "rooster-rock"), false);
  assert.equal(storage.getHubFeed({ viewerUserId: viewer, tab: "posts" }).items.some(item => item.id === post?.id), false);
});

test("Trail Mate goals belong only to the Buddy post and cannot be changed by other people", () => {
  const placeId="trail-goals-test";
  const base={placeId, userId:author, postKind:"HIKE_BUDDY", tripDate:null, body:"Friday by the lake"};
  const buddyPlan={whoFor:"First timers",goals:["Easy pace","3–6 mi","Social"]};
  const post=createOutzWallPost({...base,buddyPlan});
  const read=()=>getOutzWallPosts(placeId,viewer)[0].buddyPlan;
  assert.deepEqual(read(),buddyPlan);
  assert.deepEqual(getOutzBoardPosts(viewer,false,post.id)[0].buddyPlan,buddyPlan);
  assert.equal(updateOutzWallPost(post.id,viewer,"Fake",null,null),false);
  assert.equal(updateOutzWallPost(post.id,author,"Friday noon"),true);
  assert.deepEqual(read(),buddyPlan);
  assert.throws(()=>createOutzWallPost({...base,postKind:"CARPOOL",buddyPlan}));
  assert.throws(()=>createOutzWallPost({...base,buddyPlan:{...buddyPlan,goals:["Social","Quiet"]}}));
  assert.throws(()=>createOutzWallPost({...base,buddyPlan:{...buddyPlan,goals:["unrecognized"]}}));
  assert.throws(()=>createOutzWallPost({...base,buddyPlan:{...buddyPlan,whoFor:"a".repeat(101)}}));
  assert.equal(updateOutzWallPost(post.id,author,"Saturday",null,{whoFor:"Friends",goals:["Quiet"]}),true);
  assert.deepEqual(read(),{whoFor:"Friends",goals:["Quiet"]});
  assert.equal(updateOutzWallPost(post.id,author,"Saturday",undefined,null),true);
  assert.equal(read(),null);
});
