/**
 * Five Map Drawers — launch configuration.
 *
 * This module is the single switchboard Astra flips at install time.
 * Nothing in the drawer system reads environment variables or storage;
 * every launch-state decision lives here so the install is one file.
 */

export type MapDrawerRoomId = "placez" | "needz" | "outzide" | "afterz" | "zaydark";

/**
 * Master switch. While false, UnifiedMap keeps serving the legacy
 * per-mode drawers (PlacezMapDrawer / OutzideDrawer / AfterzMapDrawer and
 * the ZayDark CUMING SOON overlay) and none of this system mounts.
 * Astra: set to true to install the Five Map Drawers.
 */
export const MAP_DRAWERS_V2_ENABLED = true;

/**
 * COMING SOON veil on the map strip, per room. Launch state per Tucker's
 * ruling (Nov 27, 2026): Afterz and ZayDark maps carry the veil over the
 * MAP STRIP ONLY — the drawer below stays fully visible and interactive.
 * This is a launch-state flag, not a design constant: set a room to false
 * to lift its veil when that room's map opens for real.
 */
export const MAP_STRIP_VEIL: Record<MapDrawerRoomId, boolean> = {
  placez: false,
  needz: false,
  outzide: false,
  afterz: true,
  zaydark: true,
};

export type MapDrawerRoom = {
  id: MapDrawerRoomId;
  /** Map mode in UnifiedMap that owns this drawer. */
  mode: "mapz" | "outzide" | "afterz" | "zaydark";
  name: string;
  /** CSS var holding the room's token colour. Never a raw hex. */
  accentVar: string;
  /** Page-two bulletin board. ZayDark has NO board by law. */
  hasBoard: boolean;
};

export const MAP_DRAWER_ROOMS: Record<MapDrawerRoomId, MapDrawerRoom> = {
  placez: {
    id: "placez",
    mode: "mapz",
    name: "PLACEZ",
    accentVar: "var(--neon-cyan)",
    hasBoard: true,
  },
  needz: {
    id: "needz",
    mode: "mapz",
    name: "NEEDZ",
    accentVar: "var(--green-acid)",
    hasBoard: false,
  },
  outzide: {
    id: "outzide",
    mode: "outzide",
    name: "OUTZIDE",
    accentVar: "var(--neon-orange)",
    hasBoard: true,
  },
  afterz: {
    id: "afterz",
    mode: "afterz",
    name: "AFTERZ",
    accentVar: "var(--day-wed)",
    hasBoard: true,
  },
  zaydark: {
    id: "zaydark",
    mode: "zaydark",
    name: "ZAYDARK",
    accentVar: "var(--room-zaydark)",
    hasBoard: false,
  },
};

export const ROOM_BY_MODE: Record<string, MapDrawerRoomId> = {
  mapz: "placez",
  outzide: "outzide",
  afterz: "afterz",
  zaydark: "zaydark",
};
