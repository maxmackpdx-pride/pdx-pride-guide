import { createContext, useContext, type ReactNode } from "react";
import { Link } from "wouter";
import { fullMapHref, type MainMapRoom } from "./fullMap";

export const MainMap = createContext<MainMapRoom | undefined>(undefined);

// Only generic shortcuts are redundant. Record-specific links keep their
// destination, camera and bookmark behavior.
export function MapShortcut({room, children, className}: {
  room: MainMapRoom; children: ReactNode; className?: string;
}) {
  if (useContext(MainMap) === room) return null;
  return <Link className={className} href={fullMapHref(room)} state={room === "placez" ? {fromDrawer:true} : undefined}>{children}</Link>;
}

export type WorldMapPhase = "opening" | "slow" | "failed" | "ready" | "unsupported";

// UnifiedMap owns the only renderer. Keep the status inside the exposed
// strip, leaving the actual map and the drawer mounted during recovery.
export function WorldMapStatus({phase, retry}: {phase: WorldMapPhase; retry: () => void}) {
  if (phase === "ready") return null;
  const message = phase === "opening" ? "Opening map…"
    : phase === "slow" ? "Map is taking longer than usual."
    : phase === "unsupported" ? "This map needs WebGL 2. You can still browse below."
    : "Map couldn’t load. You can still browse below.";
  return <div className="world-map-status" role="status" data-phase={phase}>
    <span>{message}</span>
    {phase !== "opening" && <button type="button" onClick={retry}>Retry map</button>}
  </div>;
}
