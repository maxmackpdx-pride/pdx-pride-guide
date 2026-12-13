import { lazy } from "react";
import { useSearch } from "wouter";
import { boardRoom, selectedBoardPost } from "@/lib/boardRoom";
import type { DiscoveryRoom } from "@shared/discoveryRooms";

const BoardPost = lazy(() => import("./BoardDrawerPost"));
const Market = lazy(() => import("./MarketWorld"));
const Discover = lazy(() => import("./DiscoverWorld"));
const Night = lazy(() => import("./NightWorld"));

type Room = Exclude<DiscoveryRoom, "hub" | "placez" | "eventz">;

export default function WorldBody({ room, collapsed }: { room: Room; collapsed: boolean }) {
  const params = new URLSearchParams(useSearch());
  const post = selectedBoardPost(params);
  if (post && boardRoom(params) === room && (post.category === "outz" || params.get("listing") !== "1")) {
    return <BoardPost params={params} {...post} />;
  }
  switch (room) {
    case "boardz": case "gigz": case "houz": case "mizzed":
      return <Market world={room} />;
    case "scenez": case "needz": case "outzide":
      return <Discover world={room} />;
    case "afterz": case "zaydark": case "ridez":
      return <Night world={room} collapsed={collapsed} />;
  }
}
