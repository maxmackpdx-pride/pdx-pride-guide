import type { RequestHandler } from "express";
import { needzAccent } from "../client/src/lib/needzAccent";
import { RESOURCE_MAP_ENTRIES, resourceMapKey, resourceMapLocations, type ResourceMapEntry } from "../client/src/lib/resourceMap";
import { serviceWaypointLogo } from "../shared/serviceIdentity";
import type { NeedzWaypoint } from "../shared/needzMap";
import { projectLocation } from "./locationProjection";

export function needzWaypoints(entries: ResourceMapEntry[] = RESOURCE_MAP_ENTRIES): NeedzWaypoint[] {
  return entries.flatMap(({ org, categories }) => {
    const category = categories[0]?.id || "community";
    return resourceMapLocations(org).flatMap((point, index) => {
      const location = projectLocation({
        kind: "public-exact",
        point: { latitude: point.lat, longitude: point.lng },
      });
      if (location.kind !== "public-exact") return [];
      return [{
        id: resourceMapKey(org.name, index),
        resource: org.name,
        name: point.name,
        coordinates: [location.longitude, location.latitude],
        category,
        accent: needzAccent(category) || "var(--room-needz)",
        logo: serviceWaypointLogo(org, org.logo),
      }];
    });
  });
}

export const listNeedzMapWaypoints: RequestHandler = (_req, res) => {
  res.set("Cache-Control", "no-store").json(needzWaypoints());
};
