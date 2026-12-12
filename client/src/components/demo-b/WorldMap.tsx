import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import PortlandPreview, { frame, initialCity } from "./PortlandPreview";
import { ArrowUpRight, Crosshair, Layers, Minus, Plus } from "lucide-react";
import { mapBrowseHref } from "@/lib/mapBrowseHref";
import { visiblePlace } from "../placez/discoveryListing";
import { Link } from "wouter";
import { acquirePinnedMapModule } from "@/lib/pinnedMapModule";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/context/AuthContext";
import type { Business } from "@/pages/Directory";
import type { DiscoveryRoom } from "@shared/discoveryRooms";

type World = Exclude<DiscoveryRoom, "hub">;
type Pin = { name: string; lat: number; lng: number };
type Handle = ReturnType<Awaited<ReturnType<typeof acquirePinnedMapModule>>["module"]["mountMapPicker"]>;
const destinations: Record<World, string> = {
  afterz: "/map?mode=afterz", zaydark: "/map?mode=zaydark", outzide: "/outzide",
  ridez: "/placez/map?mode=mapz&drawer=ridez", boardz: "/map?mode=boardz",
  gigz: "/map?mode=boardz&layer=gigz", houz: "/map?mode=boardz&layer=housing",
  mizzed: "/map?mode=boardz&layer=mizzed", scenez: "/placez/map?mode=mapz",
  eventz: "/placez/map?mode=mapz&layer=events", placez: mapBrowseHref("places"), needz: mapBrowseHref("rezources"),
};

function camera(world: World) {
  const outdoor = world === "outzide";
  const flat = world === "houz" || world === "zaydark";
  return {
    center: outdoor ? [45.54, -122.42] : [45.5241, -122.6757],
    zoom: outdoor ? 9 : flat ? 11 : 13.4, pitch: outdoor ? 35 : flat ? 0 : 45, bearing: flat ? 0 : -12,
  };
}

function locations(rows: Business[], world: World): Pin[] {
  return rows.flatMap(place => {
    if (world === "outzide" ? place?.type !== "outzide" || place.status === "CLOSED" : !visiblePlace(place)) return [];
    const points = place.locations?.length ? place.locations : [place];
    return points.flatMap(({ lat, lng }) =>
      typeof lat === "number" && typeof lng === "number" ? [{ name: place.name, lat, lng }] : []);
  });
}

let webGL: boolean | undefined;
function supportsWebGL() {
  if (webGL !== undefined) return webGL;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return webGL = !!gl;
  } catch { return webGL = false; }
}

// Use the public waypoint surface from the same pinned release as Mapz.
// No device location, private gathering coordinates or member pins are requested.
export default function WorldMap({ world }: { world: World }) {
  const { user } = useAuth();
  const node = useRef<HTMLDivElement>(null);
  const handle = useRef<Handle | null>(null);
  const [failed, setFailed] = useState(false);
  const [pins, setPins] = useState(true);
  const [ready, setReady] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [city, setCity] = useState(initialCity);
  const flat = failed || unavailable;
  function zoom(delta: number) {
    if (flat) setCity(view => frame({...view, zoom:view.zoom * 1.45 ** delta}));
    else handle.current?.send("zoom", { delta });
  }
  const publicVenues = world === "placez" || world === "eventz" || world === "outzide" || world === "scenez";
  const directory = useQuery<Business[]>({
    queryKey: ["/api/directory", world === "outzide" ? "outdoor-map" : "browse", user?.id],
    queryFn: async () => {
      const rows = await (await apiRequest("GET", "/api/directory")).json();
      if (!Array.isArray(rows)) throw new Error("Directory unavailable");
      return world === "outzide" ? rows : rows.filter(visiblePlace);
    },
    enabled: publicVenues,
    staleTime: 60_000,
  });
  useEffect(() => {
    if (flat) return;
    if (!supportsWebGL()) {
      setUnavailable(true);
      return;
    }
    let disposed = false;
    let release: (() => void) | undefined;
    const fail = () => { if (!disposed) setFailed(true); };
    const slow = window.setTimeout(fail, 20000);
    void acquirePinnedMapModule().then(acquired => {
      if (disposed || !node.current) { acquired.release(); return; }
      release = acquired.release;
      handle.current = acquired.module.mountMapPicker(node.current, {
        initialView: camera(world),
        waypoints: [],
        accent: getComputedStyle(node.current).getPropertyValue("--world-ink").trim(),
        onReady: () => {
          if (disposed) return;
          window.clearTimeout(slow);
          setFailed(false);
          setReady(true);
        },
        onError: fail,
      });
    }).catch(fail);
    return () => {
      disposed = true;
      window.clearTimeout(slow);
      const map = handle.current;
      handle.current = null;
      // The renderer owns a separate React root. Dispose after this commit.
      queueMicrotask(() => { map?.unmount(); release?.(); });
    };
  }, [world, flat]);
  useEffect(() => {
    if (ready && publicVenues) handle.current?.updateWaypoints(pins && directory.data ? locations(directory.data, world) : []);
  }, [ready, pins, publicVenues, directory.data, world]);
  return <div className="b-map" role="region" aria-label="Map preview">
    {flat ? <PortlandPreview view={city} move={setCity}
      points={publicVenues && pins && directory.data ? locations(directory.data, world) : []} />
      : <div className="b-map__surface" ref={node} style={{visibility:ready ? "visible" : "hidden"}} />}
    {failed ? <button className="b-map__retry" onClick={() => {
      setReady(false); setFailed(false);
    }}>Retry 3D</button> : !flat && !ready && <span role="status">Opening map…</span>}
    {(ready || flat) && <div className="b-map__controls" role="group" aria-label="Map controls">
      <button type="button" aria-label="Zoom the map in" onClick={() => zoom(1)}><Plus /></button>
      <button type="button" aria-label="Zoom the map out" onClick={() => zoom(-1)}><Minus /></button>
      <button type="button" aria-label="Recenter map" onClick={() => flat ? setCity(initialCity) : handle.current?.send("view", camera(world))}><Crosshair /></button>
      {publicVenues && <button type="button" aria-label="Show public places" aria-pressed={pins}
        onClick={() => setPins(value => !value)}><Layers /></button>}
    </div>}
    <Link className="b-map__open" href={destinations[world]}>Open map <ArrowUpRight aria-hidden size={17} /></Link>
  </div>;
}
