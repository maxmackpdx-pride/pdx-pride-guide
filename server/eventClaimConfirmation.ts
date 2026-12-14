import type { Business, Submission } from "@shared/schema";
import { canSharePublicEvent } from "@shared/publicEventVisibility";
import type { Express, Request, RequestHandler } from "express";
import { sqlite, storage } from "./storage";

const normalize = (value: string | null | undefined) =>
  (value ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function belongsToVenue(claim: Submission, venue: Business) {
  if (claim.type !== "CLAIM" || !claim.eventId || !venue.active || !venue.ownerId) return false;
  const event = storage.getEvent(claim.eventId);
  return !!event && canSharePublicEvent(event) && !!normalize(venue.address)
    && normalize(event.address) === normalize(venue.address)
    && normalize(event.venueName) === normalize(venue.name);
}

function readConfirmation(submissionId: number) {
  return sqlite.prepare(`SELECT venue_id AS venueId, owner_id AS ownerId, confirmed_at AS confirmedAt
    FROM event_claim_confirmations WHERE submission_id=?`).get(submissionId) as
    {venueId:number; ownerId:number; confirmedAt:string} | undefined;
}

export function registerEventClaimConfirmation(app: Express, auth: RequestHandler, admin: RequestHandler) {
  sqlite.exec(`CREATE TABLE IF NOT EXISTS event_claim_confirmations (
    submission_id INTEGER PRIMARY KEY, venue_id INTEGER NOT NULL, owner_id INTEGER NOT NULL,
    confirmed_at TEXT NOT NULL
  )`);

  const profile = (req: Request) => req.session.userId ? storage.getUserById(req.session.userId) : undefined;
  const ownedVenue = (id: string, userId: number) =>
    storage.getUserOwnedBusinesses(userId).find(venue => venue.id === Number(id));

  app.get("/api/directory/:id/event-claims", auth, (req, res) => {
    res.set("Cache-Control","private, no-store");
    const user = profile(req);
    const venue = user && ownedVenue(String(req.params.id), user.id);
    if (!venue || !user) return res.sendStatus(404);
    const claims = storage.getSubmissions("PENDING").filter(claim => belongsToVenue(claim,venue))
      .filter(claim=>claim.submitterEmail.toLowerCase() !== user.email.toLowerCase())
      .map(claim=>({id:claim.id,title:claim.title,dateStart:claim.dateStart,claimant:claim.submitterName,
        confirmed:readConfirmation(claim.id)?.ownerId === user.id}));
    return res.json(claims);
  });

  app.post("/api/directory/:id/event-claims/:claimId/confirmation", auth, (req, res) => {
    res.set("Cache-Control","private, no-store");
    if (!req.is("application/json") || req.body?.confirm !== true) return res.sendStatus(400);
    const user = profile(req);
    const venue = user && ownedVenue(String(req.params.id), user.id);
    const claim = storage.getSubmission(Number(req.params.claimId));
    if (!user || !venue || !claim || claim.status !== "PENDING" || !belongsToVenue(claim,venue)
        || claim.submitterEmail.toLowerCase() === user.email.toLowerCase()) return res.sendStatus(404);
    sqlite.prepare(`INSERT INTO event_claim_confirmations(submission_id,venue_id,owner_id,confirmed_at) VALUES(?,?,?,?)
      ON CONFLICT(submission_id) DO UPDATE SET venue_id=excluded.venue_id, owner_id=excluded.owner_id, confirmed_at=excluded.confirmed_at`)
      .run(claim.id,venue.id,user.id,new Date().toISOString());
    res.sendStatus(204);
  });

  app.get("/api/admin/submissions/:id/venue-confirmation", admin, (req, res) => {
    res.set("Cache-Control","private, no-store");
    const claim = storage.getSubmission(Number(req.params.id));
    const confirmation = claim?.type === "CLAIM" ? readConfirmation(claim.id) : undefined;
    const venue = confirmation && ownedVenue(String(confirmation.venueId),confirmation.ownerId);
    const owner = confirmation && storage.getUserById(confirmation.ownerId);
    if (!claim || !confirmation || !venue || !owner || owner.status !== "active" || !belongsToVenue(claim,venue)) return res.json(null);
    res.json({venue:venue.name, owner:owner.username, confirmedAt:confirmation.confirmedAt});
  });
}
