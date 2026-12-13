import outzMapCatalog from '@shared/outzMapCatalog';
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { majorOutzAlerts } from "./outzFeedWeather";
import { beachCheckinDateOptions } from "@shared/riverBrats";
import type { OutzSnapshot } from "@shared/outz";
mkdirSync(".local", { recursive: true });
const dir = mkdtempSync(path.resolve(".local/outz-feed-test-"));
process.env.DATABASE_PATH = path.join(dir, "data.db");
copyFileSync("data.db", process.env.DATABASE_PATH);
const { sqlite, storage } = await import("./storage");
const { getOutzCommunityFeed } = await import("./outzFeed");
after(() => { sqlite.close(); rmSync(dir, { recursive: true, force: true }); });
const now = Date.now(), created = new Date(now).toISOString(), expires = new Date(now + 86400_000).toISOString();
const date = beachCheckinDateOptions(now)[1];
const user = (n: string) => Number(sqlite.prepare("INSERT INTO users(username,email,password_hash) VALUES(?,?,?)").run(`feed_${n}`,`feed_${n}@example.test`,"test-only").lastInsertRowid);
const viewer = user("viewer"), author = user("author"), hidden = user("hidden");
const snapshot = { destinations: [], catalog: [{ id: "feed-trail", name: "Feed trail", kind: "trailhead", lat: 45, lng: -122 }], communityStays: [], sources: [], fetchedAt: created } as unknown as OutzSnapshot;
test("major alerts exclude expired, test, cancelled and minor notices, and deduplicate", () => {
  const p = { id: "alert-id", headline: "High Wind Warning", event: "High Wind Warning", severity: "Severe", status: "Actual", expires, sent: created };
  const result = majorOutzAlerts([{ properties:p },{ properties:p },{properties:{...p,id:"expired",expires:created}},
    {properties:{...p,id:"test",status:"Test"}},{properties:{...p,id:"cancel",messageType:"Cancel"}},
    {properties:{...p,id:"minor",event:"Wind Advisory",severity:"Minor"}},{properties:{...p,id:"unknown-expiry",expires:"invalid"}}],now);
  assert.equal(result.length,1); assert.equal(result[0].kind,"weather"); assert.match(result[0].href,/alerts.weather.gov/);
});
test("feed respects blocks, aggregates check-ins without identities, and excludes old rides", () => {
  storage.blockMember(viewer,hidden);
  const post=sqlite.prepare("INSERT INTO outz_wall_posts(place_id,user_id,post_kind,body,trip_date,created_at) VALUES(?,?,?,?,?,?)");
  post.run("feed-trail",author,"TRIP_NOTE","Useful public note",null,created);
  post.run("feed-trail",hidden,"TRIP_NOTE","Blocked post",null,created);
  post.run("feed-trail",author,"CARPOOL","Past ride","2000-01-01",created);
  post.run("unknown-place",author,"TRIP_NOTE","Unknown destination",null,created);
  const checkin=sqlite.prepare("INSERT INTO outz_checkins(user_id,place_id,arrival_hour,depart_hour,note,calendar_date,is_anonymous,is_active,expires_at,created_at) VALUES(?,'feed-trail',10,13,'PRIVATE NOTE',?,1,1,?,?)");
  checkin.run(author,date,expires,created);checkin.run(hidden,date,expires,created);
  const ride=sqlite.prepare("INSERT INTO beach_carpool_posts(user_id,beach_id,post_type,departure_area,trip_date,leave_hour,note,status,expires_at,created_at) VALUES(?,'rooster-rock','OFFERING_RIDE','Portland',?,10,'Ride note','OPEN',?,?)");
  ride.run(author,date,expires,created);
  ride.run(hidden,date,expires,created);
  sqlite.prepare("UPDATE users SET photo_url=? WHERE id=?").run("https://example.com/author.jpg",author);
  const result=getOutzCommunityFeed(snapshot,viewer,now);
  assert.equal(result.find(i=>i.kind==='post')?.href, '/outzide?place=feed-trail#outz-wall-heading');
  assert.equal(result.find(i=>i.kind==='carpool')?.href, '/outzide/rooster-rock');
  assert.equal(result.find(i=>i.kind==='post')?.authorAvatarUrl,"https://example.com/author.jpg");
  assert.equal(result.find(i=>i.kind==='carpool')?.authorAvatarUrl,"https://example.com/author.jpg");
  assert.ok(result.filter(i=>i.kind==='checkin').every(i=>!i.authorAvatarUrl));
  assert.equal(result.filter(i=>i.kind==='post').length,1);
  const visits=result.filter(i=>i.kind==='checkin');assert.equal(visits.length,1);assert.match(visits[0].title,/^1 person/);
  assert.ok(!JSON.stringify(visits).includes('PRIVATE NOTE'));assert.ok(!JSON.stringify(visits).includes('user_id'));assert.equal(visits[0].author,undefined);
  assert.equal(result.filter(i=>i.kind==='carpool').length,1);assert.equal(result.find(i=>i.kind==='carpool')?.title,'Offering a ride');
  assert.ok(!JSON.stringify(result).includes('Blocked post'));assert.ok(!JSON.stringify(result).includes('Past ride'));
});

test("field-map destinations and destination-free buddy posts retain their kinds and replies", () => {
  const insert = sqlite.prepare("INSERT INTO outz_wall_posts(place_id,user_id,post_kind,body,trip_date,created_at) VALUES(?,?,?,?,?,?)");
  const buddy = insert.run("__openplans", author, "HIKE_BUDDY", "Choose a hike together", null, created);
  const catalog = outzMapCatalog[2];
  insert.run(catalog.id, author, "CARPOOL_OFFER", "Two seats available", date, created);
  sqlite.prepare("INSERT INTO outz_wall_comments(post_id,user_id,body,created_at) VALUES(?,?,?,?)").run(buddy.lastInsertRowid, author, "Flexible this weekend", created);
  const result = getOutzCommunityFeed(snapshot, viewer, now);
  const open = result.find(item=>item.placeId === "__openplans");
  assert.equal(open?.postKind, "HIKE_BUDDY");
  assert.equal(open?.tripDate, undefined);
  assert.equal(open?.comments?.[0].body, "Flexible this weekend");
  assert.ok(result.some(item=>item.placeId === catalog.id && item.postKind === "CARPOOL_OFFER"));
});

test("cached drawer cannot publish a seat request; earlier copies stay out of public discovery", async () => {
  const { createOutzWallPost, createOutzWallComment, getOutzWallPosts, getOutzBoardPosts,
    getActiveOutzBoardMetadata, updateOutzWallPost, followOutzDestination } = await import("./outzSocial");
  const placeId = "feed-trail";
  const body = "Seat request for: Example ride";
  assert.throws(() => createOutzWallPost({ placeId, userId: author, postKind: "CARPOOL_REQUEST",
    body, tripDate: date }), /Nothing was posted/);
  const legacy = Number(sqlite.prepare(
    "INSERT INTO outz_wall_posts(place_id,user_id,post_kind,body,trip_date,created_at) VALUES(?,?,?,?,?,?)"
  ).run(placeId, author, "CARPOOL_REQUEST", body, date, created).lastInsertRowid);
  const intentional = createOutzWallPost({ placeId, userId: author, postKind: "CARPOOL_REQUEST",
    body: "Looking for a ride from SE Portland", tripDate: date }).id;
  for (const who of [undefined, viewer, author]) {
    const ids = (rows: Array<{ id: number }>) => rows.map(row => row.id);
    for (const rows of [getOutzWallPosts(placeId, who), getOutzBoardPosts(who), getActiveOutzBoardMetadata(who)]) {
      assert.ok(!ids(rows).includes(legacy));
      assert.ok(ids(rows).includes(intentional));
    }
    const feedIds = getOutzCommunityFeed(snapshot, who, now).map(row => row.id);
    assert.ok(!feedIds.includes(`post:${legacy}`));
    assert.ok(feedIds.includes(`post:${intentional}`));
  }
  followOutzDestination(viewer, placeId, "Feed trail");
  const hub = storage.getHubFeed({ viewerUserId: viewer, limit: 100 });
  assert.ok(!hub.items.some(item => item.id === `outz-post-${legacy}`));
  assert.ok(hub.items.some(item => item.id === `outz-post-${intentional}`));
  assert.equal(updateOutzWallPost(legacy, author, "Edited"), false);
  assert.throws(() => createOutzWallComment({ postId: legacy, userId: viewer, body: "Reply" }), /Post not found/);
  assert.equal(sqlite.prepare("SELECT body FROM outz_wall_posts WHERE id=?").get(legacy)?.body, body);
});

test("beach seat request stays with the selected offer owner and out of the public feed", () => {
  const post = sqlite.prepare(
    "INSERT INTO beach_carpool_posts(user_id,beach_id,post_type,departure_area,trip_date,leave_hour,note,status,expires_at,created_at) VALUES(?,'rooster-rock','OFFERING_RIDE','Portland',?,10,'Public offer','OPEN',?,?)"
  ).run(author, date, expires, created);
  const offerId = Number(post.lastInsertRowid);
  storage.requestBeachCarpool(offerId, viewer, "PRIVATE SEAT NOTE");
  assert.equal(storage.getBeachCarpoolRequests(offerId, author)[0]?.note, "PRIVATE SEAT NOTE");
  assert.throws(() => storage.getBeachCarpoolRequests(offerId, hidden), /Not your post/);
  assert.ok(!JSON.stringify(getOutzCommunityFeed(snapshot, undefined, now)).includes("PRIVATE SEAT NOTE"));
});

test("direct Outzide board and wall lookups keep exact older active posts and enforce visibility", async () => {
  const {getOutzBoardPosts, getOutzWallPosts} = await import("./outzSocial");
  const insert = sqlite.prepare("INSERT INTO outz_wall_posts(place_id,user_id,post_kind,body,trip_date,created_at) VALUES(?,?,?,?,?,?)");
  const dayAgo = new Date(now - 86400_000).toISOString();
  const id = Number(insert.run("linked-trail", author, "MISSED_CONNECTION", "A particular post", null, dayAgo).lastInsertRowid);
  const expired = Number(insert.run("linked-trail", author, "CARPOOL", "Ended", "2000-01-01", dayAgo).lastInsertRowid);
  const blocked = Number(insert.run("linked-trail", hidden, "HIKE_BUDDY", "Hidden", null, dayAgo).lastInsertRowid);
  storage.blockMember(viewer, hidden);
  for (let i=0; i<121; i++) insert.run("linked-trail", author, "HIKE_BUDDY", "New post " + i, null, created);
  assert.ok(!getOutzBoardPosts(viewer).some(row => row.id === id));
  const exact = getOutzBoardPosts(viewer, false, id);
  assert.deepEqual(exact.map(row => row.id), [id]);
  assert.equal(exact[0].displayName, "Anonymous");
  assert.equal(getOutzWallPosts("linked-trail", viewer, id)[0].id, id);
  assert.deepEqual(getOutzBoardPosts(viewer, false, expired), []);
  assert.deepEqual(getOutzBoardPosts(viewer, false, blocked), []);
  assert.deepEqual(getOutzBoardPosts(viewer, true, id), []);
  assert.ok(!getOutzWallPosts("linked-trail", viewer, blocked).some(row => row.id === blocked));
});
