import { lazy } from "react";
import type { DiscoveryRoom } from "@shared/discoveryRooms";

const Market = lazy(() => import("./MarketWorld"));
const Discover = lazy(() => import("./DiscoverWorld"));
const Night = lazy(() => import("./NightWorld"));

type Room = Exclude<DiscoveryRoom, "hub" | "placez" | "eventz">;

export default function WorldBody({ room, collapsed }: { room: Room; collapsed: boolean }) {
  switch (room) {
    case "boardz": case "gigz": case "houz": case "mizzed":
      return <Market world={room} />;
    case "scenez": case "needz": case "outzide":
      return <Discover world={room} />;
    case "afterz": case "zaydark": case "ridez":
      return <Night world={room} collapsed={collapsed} />;
  }
}
