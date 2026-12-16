import type Database from "better-sqlite3";
import { projectLocation } from "../locationProjection";
import { managedPropertyNameKey } from "../../shared/housing";

type ManagedVenue = { venueId: number; name: string; latitude: number; longitude: number };

/** An owner's verified directory link, restricted to a published real-estate place. */
export function getManagerPublicVenue(db: Database.Database, userId: number, managerId: number): ManagedVenue | null {
  const venue = db.prepare(`
    SELECT b.id AS venueId, b.name, b.lat AS latitude, b.lng AS longitude
    FROM property_managers pm JOIN businesses b ON b.id = pm.business_id
    WHERE pm.id = ? AND pm.user_id = ? AND pm.status = 'active'
      AND NULLIF(TRIM(pm.verified_at), '') IS NOT NULL AND pm.membership_status != 'lapsed'
      AND b.active = 1 AND b.type = 'realestate' AND b.status = 'OPEN'
  `).get(managerId, userId) as ManagedVenue | undefined;
  return venue && projectLocation({ kind: "public-exact", point: venue }).kind === "public-exact" ? venue : null;
}

export function getAuthorizedManagedPublicVenue(db: Database.Database, post: {
  type: string; name: string; userId: number | null; propertyManagerId: number | null;
}): ManagedVenue | null {
  if (post.type !== "MANAGED" || !post.propertyManagerId || !post.userId) return null;
  const venue = getManagerPublicVenue(db, post.userId, post.propertyManagerId);
  return venue && managedPropertyNameKey(post.name) === managedPropertyNameKey(venue.name) ? venue : null;
}
