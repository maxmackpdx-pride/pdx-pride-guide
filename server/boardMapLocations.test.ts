import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import express from "express";
import type { AddressInfo } from "node:net";
import { initializeBoardMapPlacement, registerBoardPlacement, readPlacement } from "./boardMapPlacement";
import { publicBoardMapLocations } from "./boardMapLocations";
import { canonicalBoardArea, canonicalPickupPreference, publicGigLocation } from "./boardLocationPolicy";
import { getLocationArea } from "../shared/locationDisclosure";

const start = new Date("2026-09-28T00:00:00Z");
const now = new Date("2026-09-28T12:00:00Z");
const privateLat = 45.5123456;
const privateLng = -122.6178542;

function syntheticDb() {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE board_map_locations(board TEXT,post_id INTEGER,lat REAL,lng REAL, PRIMARY KEY(board,post_id));
    CREATE TABLE gig_posts(id INTEGER,user_id INTEGER,status TEXT,is_remote INTEGER,business_id INTEGER,location TEXT);
    CREATE TABLE gifting_posts(id INTEGER,user_id INTEGER,status TEXT,expires_at TEXT,neighborhood TEXT);
    CREATE TABLE sellz_posts(id INTEGER,user_id INTEGER,status TEXT,expires_at TEXT,neighborhood TEXT);
    CREATE TABLE missed_connections(id INTEGER,user_id INTEGER,status TEXT,closes_at TEXT,place_id INTEGER,event_id INTEGER,venue_hint TEXT,created_at TEXT);
    CREATE TABLE housing_posts(id INTEGER,user_id INTEGER,status TEXT,hidden INTEGER,gone INTEGER,areas TEXT,type TEXT,name TEXT,property_manager_id INTEGER);
    CREATE TABLE board_post_archives(board TEXT,post_id INTEGER);
    INSERT INTO gig_posts VALUES (1,101,'LIVE',0,NULL,'Hollywood'),(2,101,'CLOSED',0,NULL,'Hollywood'),(3,101,'LIVE',1,NULL,'Hollywood');
    INSERT INTO gifting_posts VALUES (1,101,'OPEN','2026-10-01','Pearl District'),(2,101,'PENDING',NULL,'Pearl District'),(3,101,'OPEN','2026-09-27','Pearl District'),(4,101,'OPEN',NULL,'Private apartment 123'),(5,101,'OPEN',NULL,'Pearl District');
    INSERT INTO sellz_posts VALUES (1,101,'ACTIVE','2026-10-01','Sellwood'),(2,101,'SOLD',NULL,'Sellwood'),(3,101,'ACTIVE','2026-09-27','Sellwood');
    INSERT INTO missed_connections VALUES (1,101,'ACTIVE',NULL,NULL,NULL,'Buckman',NULL),(2,101,'ARCHIVED',NULL,NULL,NULL,'Buckman',NULL),(3,101,'ACTIVE','2026-09-27',NULL,NULL,'Buckman',NULL),
      (4,101,'ACTIVE',NULL,NULL,100,'Buckman',NULL);
    INSERT INTO housing_posts(id,user_id,status,hidden,gone,areas) VALUES (1,101,'ACTIVE',0,0,'["St. Johns"]'),(2,101,'ACTIVE',1,0,'["St. Johns"]'),(3,101,'ACTIVE',0,1,'["St. Johns"]'),(4,101,'REMOVED',0,0,'["St. Johns"]'),
      (5,101,'ACTIVE',0,0,'["Kenton","St. Johns"]');
    INSERT INTO board_post_archives VALUES ('giftz',5);`);
  const insert = db.prepare("INSERT INTO board_map_locations VALUES (?,?,?,?)");
  for (const board of ["gigz", "giftz", "sellz", "mizzed", "houz"]) {
    for (let id = 1; id <= 5; id++) insert.run(board, id, privateLat, privateLng);
  }
  initializeBoardMapPlacement(db, start);
  return db;
}

test("board map returns catalog points, fails closed on unknown and mixed areas, and observes every post lifetime", () => {
  const db = syntheticDb();
  try {
    const rows = publicBoardMapLocations(db, { now });
    assert.deepEqual(rows.map(row => `${row.board}:${row.postId}`).sort(), ["giftz:1", "gigz:1", "houz:1", "mizzed:1", "sellz:1"]);
    for (const row of rows) {
      const area = getLocationArea(row.areaId)!;
      assert.equal(row.disclosure, "area-only");
      assert.equal(row.lat, area.latitude);
      assert.equal(row.lng, area.longitude);
      assert.equal(row.label, area.label);
      assert.equal(row.venueId, null);
      assert.notEqual(row.lat, privateLat);
      assert.notEqual(row.lng, privateLng);
      assert.equal("userId" in row, false);
    }
    assert.equal(publicBoardMapLocations(db, { now, isBlocked: id => id === 101 }).length, 0);
    assert.equal(publicBoardMapLocations(db, { now: new Date("2026-10-13T00:00:00Z") }).length, 0);
    db.exec("DELETE FROM housing_posts WHERE id=1");
    assert.equal(publicBoardMapLocations(db, { now }).some(row => row.board === "houz"), false);
    assert.equal(readPlacement(db, "giftz", 4)?.lat, privateLat, "preserve legacy data and the existing post");
  } finally { db.close(); }
});

test("changing raw coordinates cannot change an area point, response order, or response equality", () => {
  const db = syntheticDb();
  try {
    const baseline = publicBoardMapLocations(db, { now });
    const update = db.prepare("UPDATE board_map_locations SET lat=?,lng=? WHERE board='giftz'");
    for (const probe of [45.11, 45.22, 45.333, 45.4444, 45.55555]) {
      update.run(probe, -122.21);
      assert.deepEqual(publicBoardMapLocations(db, { now }), baseline);
    }
    db.exec("UPDATE board_map_locations SET area_id='unknown' WHERE board='giftz' AND post_id=1");
    assert.equal(publicBoardMapLocations(db, { now }).some(row => row.board === "giftz"), false);
  } finally { db.close(); }
});

test("only canonical public venue points survive a matching recorded association", () => {
  const db = syntheticDb();
  try {
    const venue = { id: 20, name: "Test Hall", active: true, address: "100 Test Hall Plaza", lat: 45.5, lng: -122.6 };
    const app = { get() {}, put() {} };
    const storage = {
      getBusinesses: () => [venue],
      getEvent: (id: number) => id === 100 ? { id, status: "LIVE", venueName: venue.name, isPublic: true, isPrivate: false, isHouseParty: true } : null,
    };
    const placement = registerBoardPlacement(app as any, db, (() => {}) as any, storage);
    db.prepare("UPDATE gig_posts SET business_id=20 WHERE id=1").run();
    db.prepare("UPDATE board_map_locations SET lat=?,lng=?,venue_id=20 WHERE board='gigz' AND post_id=1").run(45.500004, -122.600006);
    db.prepare("UPDATE board_map_locations SET lat=?,lng=?,venue_id=20 WHERE board='giftz' AND post_id=1").run(45.500004, -122.600006);
    const options = { now, resolveVenue: placement.publicVenueResolver(), isPublicEvent: () => false };
    const rows = publicBoardMapLocations(db, options);
    assert.deepEqual(rows.find(row => row.board === "gigz"), {
      board: "gigz", postId: 1, lat: venue.lat, lng: venue.lng, venueId: venue.id, areaId: null,
      disclosure: "public-exact", label: venue.name, firstPlacedAt: start.toISOString(), expiresAt: "2026-10-12T00:00:00.000Z",
    });
    assert.equal(rows.find(row => row.board === "giftz")?.disclosure, "area-only");
    assert.equal(rows.some(row => row.board === "mizzed" && row.postId === 4), false);
    db.prepare("UPDATE board_map_locations SET venue_id=999 WHERE board='gigz' AND post_id=1").run();
    assert.equal(publicBoardMapLocations(db, options).find(row => row.board === "gigz")?.disclosure, "area-only");
    venue.active = false;
    assert.equal(publicBoardMapLocations(db, { ...options, resolveVenue: placement.publicVenueResolver() }).find(row => row.board === "gigz")?.disclosure, "area-only");
  } finally { db.close(); }
});

test("managed housing exact coordinates require current verification and explicit venue selection", () => {
  const db = syntheticDb();
  try {
    db.exec(`
      CREATE TABLE businesses(id INTEGER PRIMARY KEY,name TEXT,lat REAL,lng REAL,active INTEGER,type TEXT,status TEXT);
      CREATE TABLE property_managers(id INTEGER PRIMARY KEY,user_id INTEGER,business_id INTEGER,status TEXT,verified_at TEXT,membership_status TEXT);
      INSERT INTO businesses VALUES (21,'Test Housing Plaza',45.5101,-122.6101,1,'realestate','OPEN');
      INSERT INTO property_managers VALUES (7,101,21,'active','2026-09-01','active');
      UPDATE housing_posts SET type='MANAGED',name='Test Housing Plaza',property_manager_id=7 WHERE id=1;
    `);
    const housingPin = () => publicBoardMapLocations(db, { now }).find(row => row.board === "houz" && row.postId === 1);
    assert.equal(housingPin()?.disclosure, "area-only", "manager verification alone never republishes a legacy home pin");
    db.exec("UPDATE board_map_locations SET venue_id=21 WHERE board='houz' AND post_id=1");
    assert.equal(housingPin()?.disclosure, "public-exact");
    assert.equal(housingPin()?.lat, 45.5101);
    assert.equal(housingPin()?.lng, -122.6101);
    db.exec("UPDATE property_managers SET membership_status='lapsed' WHERE id=7");
    assert.equal(housingPin()?.disclosure, "area-only");
    db.exec("UPDATE property_managers SET membership_status='active',user_id=102 WHERE id=7");
    assert.equal(housingPin()?.disclosure, "area-only", "spoofed manager ownership cannot publish a building location");
    db.exec("UPDATE property_managers SET user_id=101 WHERE id=7; UPDATE housing_posts SET name='Unrelated private unit' WHERE id=1");
    assert.equal(housingPin()?.disclosure, "area-only");
  } finally { db.close(); }
});

test("private structured listing text cannot become public location metadata", () => {
  assert.equal(canonicalBoardArea("Pearl"), "Pearl District");
  assert.equal(canonicalBoardArea("  PEarl  DISTRICT "), "Pearl District");
  assert.equal(canonicalBoardArea("Pearl District, apartment 121"), null);
  assert.equal(canonicalPickupPreference("porch pickup at 10 Example Street"), "Message to coordinate");
  assert.equal(canonicalPickupPreference("constructor"), "Message to coordinate");
  assert.equal(canonicalPickupPreference("Flexible pickup"), "Flexible pickup");
  assert.equal(publicGigLocation("45.5123456,-122.6178542", false), null);
});


test("public HTTP responses remain projected across search, private links, and account changes", async t => {
  const db = syntheticDb();
  const expiry = new Date(Date.now() + 86_400_000).toISOString();
  db.prepare("UPDATE board_map_locations SET expires_at=? WHERE board='giftz' AND post_id IN (1,4)").run(expiry);
  db.prepare("UPDATE gifting_posts SET expires_at=? WHERE id IN (1,4)").run(expiry);
  const app = express();
  app.use((req, _res, next) => {
    const userId = Number(req.get("fixture-viewer")) || undefined;
    req.session = { userId } as typeof req.session;
    next();
  });
  registerBoardPlacement(app, db,
    (req, res, next) => { if (!req.session?.userId) res.sendStatus(401); else next(); },
    { getBusinesses: () => [], getEvents: () => [], isMemberInteractionBlocked: (viewer: number, author: number) => viewer === 103 && author === 101 },
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  t.after(async () => {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    db.close();
  });
  const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const publicPath = base + "/api/board-map-locations";
  for (const viewer of [0, 101, 102, 103, 102]) {
    const response = await fetch(publicPath + "?q=test&lat=45.5123&lng=-122.6178", { headers: { "fixture-viewer": String(viewer) } });
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("vary"), "Cookie");
    const results = await response.json();
    if (viewer === 103) {
      assert.deepEqual(results, []);
    } else {
      assert.equal(results.length, 1);
      assert.equal(results[0].lat, getLocationArea("pearl")!.latitude);
      assert.equal(results[0].lng, getLocationArea("pearl")!.longitude);
      assert.equal(JSON.stringify(results).includes(String(privateLat)), false);
    }
  }
  const ownerPath = base + "/api/boards/giftz/posts/1/map-location";
  const signedOut = await fetch(ownerPath);
  assert.equal(signedOut.status, 401);
  const owner = await fetch(ownerPath, { headers: { "fixture-viewer": "101" } });
  assert.equal(owner.status, 200);
  assert.equal(owner.headers.get("cache-control"), "private, no-store");
  const other = await fetch(ownerPath, { headers: { "fixture-viewer": "102", "If-None-Match": owner.headers.get("etag") ?? "" } });
  assert.equal(other.status, 404);
  assert.equal(other.headers.get("cache-control"), "private, no-store");
  assert.equal((await other.json()).placement, undefined);
});
