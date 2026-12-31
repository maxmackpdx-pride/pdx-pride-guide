/**
 * Five Map Drawers — entry point. Mounted by UnifiedMap for every map
 * mode (the old launch flag is gone); maps each map mode to its room and
 * lays the COMING SOON veil over the map strip for rooms in launch state
 * (the drawer below stays fully visible and interactive — the veil is a
 * flag in config.ts, not a hard-coded cover).
 */
import { MAP_DRAWER_ROOMS, MAP_STRIP_VEIL, ROOM_BY_MODE, type MapDrawerRoomId } from "./config";
import { MapDrawerShell, MapDrawerState, MapStripVeil } from "./MapDrawerShell";
import PlacezRoom from "./PlacezRoom";
import DiscoverWorld from "../demo-b/DiscoverWorld";
import { adjacentMapHref } from "../demo-b/fullMap";
import { Link } from "wouter";
import OutzideRoom from "./OutzideRoom";
import AfterzRoom from "./AfterzRoom";
import ZayDarkRoom from "./ZayDarkRoom";
import "./map-drawers.css";

import type { OpenDestination } from "@/components/outz/MapDestinationCommunity";

export default function MapDrawers({ mode, needz, onOpenDestination, open, onOpenChange }: { mode: string; needz: boolean; open:boolean; onOpenChange:(open:boolean)=>void; onOpenDestination: OpenDestination }) {
  const roomId: MapDrawerRoomId | undefined = needz ? "needz" : ROOM_BY_MODE[mode];
  if (!roomId) return null;
  return (
    <MapDrawerState.Provider value={{open,onOpenChange}}>
      {MAP_STRIP_VEIL[roomId] && <MapStripVeil room={MAP_DRAWER_ROOMS[roomId]} />}
      {roomId === "placez" && <PlacezRoom />}
      {roomId === "needz" && <MapDrawerShell room={MAP_DRAWER_ROOMS.needz} sub={null} onCloseSub={()=>{}} pages={[{
        id: "needz", label: "Needz", node: <><Link className="md-action" href={adjacentMapHref("placez").replace("&mapRoom=placez","")}>Placez map</Link><DiscoverWorld world="needz"/></>,
      }]}/>}
      {roomId === "outzide" && <OutzideRoom onOpen={onOpenDestination}/>}
      {roomId === "afterz" && <AfterzRoom />}
      {roomId === "zaydark" && <ZayDarkRoom />}
    </MapDrawerState.Provider>
  );
}
