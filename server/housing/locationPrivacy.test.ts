import test from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express from "express";
import { registerHousingRoutes } from "./routes";
import { createHousingPost } from "./store";
import { housingManagement } from "./management";
import { initializeBoardMapPlacement, savePlacement, validatePlacement } from "../boardMapPlacement";
import { publicBoardMapLocations } from "../boardMapLocations";

test("housing public list and detail disclose listed areas without stored coordinates", async t => {
  process.env.DATABASE_PATH = ":memory:";
  process.env.NODE_ENV = "test";
  const { storage, sqlite } = await import("../storage");
  const owner = storage.createUser({ username: "housing-location-owner", email: "housing-owner@example.invalid", passwordHash: "fixture" });
  const member = storage.createUser({ username: "housing-location-member", email: "housing-member@example.invalid", passwordHash: "fixture" });

  const app = express();
  app.use(express.json(), (req, _res, next) => {
    req.session = { userId: Number(req.get("viewer")) || undefined } as typeof req.session;
    next();
  });
  initializeBoardMapPlacement(sqlite);
  registerHousingRoutes(app, {
    db: sqlite,
    boardPlacement: {
      validate: (input, venue) => typeof venue === "object" && venue
        ? validatePlacement(input, [{ ...venue, kind: "venue" }], venue.venueId)
        : validatePlacement(input),
      save: (board, postId, placement) => savePlacement(sqlite, board, postId, placement),
    },
    requireAuth: (_req, _res, next) => next(),
    requireAdmin: (_req, _res, next) => next(),
    isPrimaryOwner: () => false,
    getUserById: id => storage.getUserById(id),
    uploadPhotos: (_req, _res, next) => next(),
    sendMessage: () => ({ threadId: "fixture" }),
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    sqlite.close();
  });

  const coords = { lat: 45.512345, lng: -122.612345 };
  const id = createHousingPost(sqlite, { ...coords, userId: owner.id, type: "FORMING", headline: "Synthetic nearby listing", areas: ["Division"] });
  const unknown = createHousingPost(sqlite, { ...coords, userId: owner.id, type: "OFFERING", headline: "Synthetic private listing" });
  sqlite.prepare("UPDATE housing_posts SET areas = ? WHERE id = ?").run('["Unknown fixture location"]', unknown);
  const archived = createHousingPost(sqlite, { ...coords, userId: owner.id, type: "FORMING", headline: "Synthetic archived listing" });
  sqlite.prepare("UPDATE housing_posts SET status = 'ARCHIVED' WHERE id = ?").run(archived);

  const call = async (path: string, viewer?: number, init?: RequestInit) => {
    const response = await fetch("http://127.0.0.1:" + (server.address() as AddressInfo).port + path, {
      ...init,
      headers: { viewer: String(viewer ?? ""), "Content-Type": "application/json" },
    });
    const body = await response.text();
    assert.doesNotMatch(body, /45\.512345|-122\.612345|"(?:lat|lng|latitude|longitude)"\s*:/);
    assert.match(response.headers.get("Cache-Control") ?? "", /private, no-store/);
    assert.match(response.headers.get("Vary") ?? "", /Cookie/i);
    return { status: response.status, data: JSON.parse(body) };
  };

  for (const viewer of [undefined, member.id, owner.id, member.id]) {
    const { data } = await call("/api/housing", viewer);
    const rows = data.posts as { id: number; areas: string[]; locationDisclosure: string }[];
    assert.equal(rows.find(post => post.id === id)?.locationDisclosure, "area-only");
    assert.equal(rows.some(post => post.id === archived), false);
    const detail = (await call("/api/housing/" + id, viewer)).data;
    assert.deepEqual(detail.areas, ["Division"]);
    const withheld = (await call("/api/housing/" + unknown, viewer)).data;
    assert.deepEqual(withheld.areas, []);
    assert.equal(withheld.locationDisclosure, "withheld");
    assert.equal((await call("/api/housing/" + archived, viewer)).status, viewer === owner.id ? 200 : 404);
  }
  const published = await call("/api/housing", owner.id, {
    method: "POST",
    body: JSON.stringify({ type: "FORMING", headline: "Synthetic new listing", ...coords }),
  });
  assert.equal(published.status, 200);
  assert.equal(published.data.locationDisclosure, "withheld");
  assert.deepEqual(sqlite.prepare("SELECT lat, lng FROM housing_posts WHERE id = ?").get(published.data.id), { lat: null, lng: null });

  const publicPoint = { lat: 45.514, lng: -122.613 };
  const venue = storage.createBusiness({
    name: "Fixture Public Building", address: "1 Fixture Public St", type: "realestate", description: "Synthetic public management office.", ...publicPoint,
  });
  sqlite.prepare(`INSERT INTO property_managers (user_id, business_id, name, email, verified_at)
    VALUES (?, ?, 'Fixture manager', 'fixture-manager@example.invalid', '2026-12-16')`).run(owner.id, venue.id);
  const management=housingManagement(sqlite);
  const grant=management.request(owner.id,{building:venue.name,proof:"Synthetic fixture"});
  management.decide(member.id,grant.id,{action:"approve",verified:true,version:1});
  const managedBody = { type: "MANAGED", name: venue.name, headline: "Synthetic managed listing" };
  const unplaced = await call("/api/housing", owner.id, { method: "POST", body: JSON.stringify(managedBody) });
  assert.equal(unplaced.data.locationDisclosure, "withheld");
  const forged = await call("/api/housing", owner.id, {
    method: "POST",
    body: JSON.stringify({ ...managedBody, name: "A different building", mapLocation: { venueId: venue.id } }),
  });
  assert.equal(forged.status, 403);
  const other=management.request(owner.id,{building:"A different building",proof:"Synthetic fixture"});
  management.decide(member.id,other.id,{action:"approve",verified:true,version:1});
  const wrongVenue = await call("/api/housing", owner.id, {
    method: "POST",
    body: JSON.stringify({ ...managedBody, name: "A different building", mapLocation: { venueId: venue.id } }),
  });
  assert.equal(wrongVenue.status,400);
  const placed = await call("/api/housing", owner.id, {
    method: "POST",
    body: JSON.stringify({ ...managedBody, mapLocation: { venueId: venue.id } }),
  });
  assert.equal(placed.status, 200);
  assert.equal(placed.data.locationDisclosure, "public-exact");
  const pins = () => publicBoardMapLocations(sqlite).filter(pin => pin.board === "houz");
  assert.equal(pins().find(pin => pin.postId === placed.data.id)?.lat, publicPoint.lat);
  assert.equal(pins().some(pin => pin.postId === unplaced.data.id), false);
  sqlite.prepare("UPDATE property_managers SET status='suspended' WHERE user_id=?").run(owner.id);
  assert.equal(pins().some(pin => pin.postId === placed.data.id), false);
  sqlite.prepare("UPDATE property_managers SET status='active' WHERE user_id=?").run(owner.id);
  assert.ok(pins().some(pin => pin.postId === placed.data.id));
  // A direct map read after the grace period cannot surface a stale vacancy.
  sqlite.prepare("UPDATE housing_pm_units SET vacancy_started_ms=? WHERE post_id=?")
    .run(Date.now() - 8 * 86_400_000, placed.data.id);
  assert.equal(pins().some(pin => pin.postId === placed.data.id), false);
  assert.equal(sqlite.prepare("SELECT status FROM housing_posts WHERE id=?").pluck().get(placed.data.id), "PAUSED");
});
