import { LEGACY_DRAWER_SEAT_REQUEST_PREFIX } from "@shared/ridezPrivacy";

// Same fingerprint for cached clients and old rows. All public queries alias the post as p.
export const PUBLIC_OUTZ_WALL_POST =
  `NOT (p.post_kind = 'CARPOOL_REQUEST' AND substr(trim(p.body), 1, ${LEGACY_DRAWER_SEAT_REQUEST_PREFIX.length}) = '${LEGACY_DRAWER_SEAT_REQUEST_PREFIX}')`;
