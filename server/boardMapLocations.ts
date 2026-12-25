import { expireManagedVacancies } from "./housing/vacancy";
import { isBoardArchived, type ArchiveBoard } from "./boardArchive";
import { boardPlacementArea, projectBoardPlacement, type Board, type StoredPlacement, type VenuePoint } from "./boardLocationPolicy";
import { getAuthorizedManagedPublicVenue } from "./housing/publicVenue";
import type Database from "better-sqlite3";

export type BoardLocationAssociation = {
  businessId?: number | null;
  placeId?: number | null;
  eventId?: number | null;
};
type BoardLocationRow = StoredPlacement & BoardLocationAssociation & {
  board: Board;
  postId: number;
  userId: number | null;
  areaLabels: string | null;
  housingType: string | null;
  housingName: string | null;
  propertyManagerId: number | null;
};
type Options = {
  now?: Date;
  resolveVenue?: (association: BoardLocationAssociation, placement: StoredPlacement) => VenuePoint | null;
  isBlocked?: (userId: number) => boolean;
  isPublicEvent?: (id: number) => boolean;
};

/** Public markers inherit the post lifetime. Only catalog projections enter the response. */
export function publicBoardMapLocations(db: Database.Database, { now = new Date(), resolveVenue, isBlocked, isPublicEvent }: Options = {}) {
  expireManagedVacancies(db);
  const rows = db.prepare(`
    SELECT m.board, m.post_id AS postId, m.lat, m.lng, m.first_placed_at AS firstPlacedAt,
      m.expires_at AS expiresAt, m.venue_id AS venueId, m.area_id AS areaId,
      g.business_id AS businessId, mc.place_id AS placeId, mc.event_id AS eventId,
      h.type AS housingType, h.name AS housingName, h.property_manager_id AS propertyManagerId,
      COALESCE(g.user_id, gf.user_id, s.user_id, mc.user_id, h.user_id) AS userId,
      COALESCE(g.location, gf.neighborhood, s.neighborhood, mc.venue_hint, h.areas) AS areaLabels
    FROM board_map_locations m
    LEFT JOIN gig_posts g ON m.board = 'gigz' AND g.id = m.post_id AND g.status = 'LIVE' AND COALESCE(g.is_remote, 0) = 0
    LEFT JOIN gifting_posts gf ON m.board = 'giftz' AND gf.id = m.post_id
      AND gf.status IN ('OPEN','THREE_INTERESTED','POSTER_CHOOSING','PICKUP_PENDING','REOPENED','LOOKING','OFFER_PENDING')
      AND (gf.status = 'PICKUP_PENDING' OR gf.expires_at IS NULL OR datetime(gf.expires_at) > datetime(@now))
    LEFT JOIN sellz_posts s ON m.board = 'sellz' AND s.id = m.post_id AND s.status IN ('ACTIVE','RESERVED')
      AND (s.status = 'RESERVED' OR s.expires_at IS NULL OR datetime(s.expires_at) > datetime(@now))
    LEFT JOIN missed_connections mc ON m.board = 'mizzed' AND mc.id = m.post_id AND mc.status = 'ACTIVE'
      AND (mc.closes_at IS NULL OR datetime(mc.closes_at) > datetime(@now))
    LEFT JOIN housing_posts h ON m.board = 'houz' AND h.id = m.post_id
      AND h.status IN ('ACTIVE','FILLED') AND h.hidden = 0 AND h.gone = 0
    WHERE datetime(m.expires_at) > datetime(@now)
      AND COALESCE(g.id, gf.id, s.id, mc.id, h.id) IS NOT NULL
  `).all({ now: now.toISOString() }) as BoardLocationRow[];

  return rows.flatMap(row => {
    const archiveBoard: ArchiveBoard = row.board === "houz" ? "housing" : row.board;
    if (isBoardArchived(db, archiveBoard, row.postId) || (row.userId != null && isBlocked?.(row.userId))) return [];
    if (row.eventId != null && !isPublicEvent?.(row.eventId)) return [];
    let venue: VenuePoint | null = null;
    if (row.areaId == null) {
      if (row.board === "houz" && row.venueId != null && row.housingType && row.housingName) {
        const managed = getAuthorizedManagedPublicVenue(db, {
          type: row.housingType, name: row.housingName, userId: row.userId, propertyManagerId: row.propertyManagerId,
        });
        if (managed?.venueId === row.venueId) {
          venue = { name: managed.name, venueId: managed.venueId, lat: managed.latitude, lng: managed.longitude };
        }
      } else if (row.board !== "houz") {
        venue = resolveVenue?.(row, row) ?? null;
      }
    }
    const placement = projectBoardPlacement(row, boardPlacementArea(row.board, row.areaLabels), venue);
    return placement ? [{ board: row.board, postId: row.postId, ...placement }] : [];
  });
}
