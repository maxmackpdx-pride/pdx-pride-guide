import { fullMapHref } from "@/components/demo-b/fullMap";
import { PartyChats } from "./NightRooms";
import DarkParties from "./DarkParties";
import DarkVenueEvents from "./DarkVenueEvents";
import MemberGroups from "./MemberGroups";
import CityChat from "@/components/map-drawers/CityChat";
import { builderHref } from "./builders";
import { useState } from "react";
import ZayDarkGate from "@/components/map-drawers/ZayDarkGate";
import { ArrowUpRight, ChevronRight, MapPin, MessageCircle, Radio, UserRound } from "lucide-react";
import { Link, useLocation, useSearch } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import AuthModal from "@/components/AuthModal";
import ZayLive from "@/components/map-drawers/ZayLive";
import "@/components/map-drawers/zaydark-room.css";



const map = fullMapHref("zaydark");

// Only the real account-bound deck exposes a prospect. The public preview
// never requests a location, public profile grid or city message stream.
export default function NightDark({ collapsed = false }: { collapsed?: boolean }) {
  "use memo";
  const { user } = useAuth();
  const { openSheet, open: inboxOpen } = useInboxSheet();
  const [login, setLogin] = useState(false);
  type DarkTab = "swipe" | "nights" | "city" | "groups";
  const [tab, setTab] = useState<DarkTab>(() => new URLSearchParams(window.location.search).has("night") ? "nights" : "swipe");
  const [path, navigate] = useLocation();
  const params = new URLSearchParams(useSearch());
  const linkedTab = params.get("tab");
  const view = params.has("night") || linkedTab === "nights" ? "nights" : linkedTab === "groups" ? "groups" : linkedTab === "city" ? "city" : tab;
  function setView(next: DarkTab) {
    // Public venue cards leave this room. Preserve the member's Nights
    // list for browser Back and an ordinary refresh.
    const keepTab = next === "groups" || (next === "nights" && !!user);
    setTab(keepTab ? "swipe" : next);
    if (params.has("night") || linkedTab === "groups" || linkedTab === "nights" || linkedTab === "city" || keepTab) {
      if (keepTab) params.set("tab",next);
      else params.delete("tab");
      params.delete("night");
      params.delete("share");
      navigate(path + (params.size ? "?" + params : ""), { replace:true, state:window.history.state });
    }
  }
  const name = user?.displayName?.trim();
  return <div className="zd-live-room">
    {!user ? <div className="bn-status">
      <div><b>ZayDark</b><small>Browse privately · 18+</small></div>
      <button type="button" className="bn-btn bn-primary" onClick={() => setLogin(true)}><Radio aria-hidden />Sign in</button>
    </div> : !name ? <Link className="bn-btn bn-primary" href={builderHref("profile")}>Complete your profile</Link> :
    <ZayDarkGate key={user.id} userId={user.id}>{alias=><>
    <nav className="bn-tabs" aria-label="ZayDark">
      <Link href={map}>Map</Link>
      <button type="button" aria-pressed={view === "swipe"} onClick={() => setView("swipe")}>People</button>
      <button type="button" aria-pressed={view === "city"} onClick={() => setView("city")}>City Chat</button>
      <button type="button" aria-pressed={view === "groups"} onClick={() => setView("groups")}>Groups</button>
      <button type="button" aria-pressed={view === "nights"} onClick={() => setView("nights")}>Nights</button>
      <button type="button" onClick={e => user ? openSheet({ view: "inbox", account: "personal" }, e.currentTarget) : setLogin(true)}>Inbox</button>
    </nav>
    {/* Collapse ends Live while preserving the selected tab and unsent drafts. */}
    {view === "groups" ? <MemberGroups key={user.id} world="zaydark"/> : view === "nights" ? <>
      <DarkParties key={user.id+":"+name} account={user.id} name={name} />
      {!inboxOpen && !params.has("night") && <PartyChats hideEmpty />}
      {!inboxOpen && !params.has("night") && <DarkVenueEvents />}
      {!params.has("night") && <Link className="bn-row" href="/b?drawer=eventz">
        <MapPin aria-hidden /><span>Tonight in Portland<small>Find an event</small></span><ChevronRight aria-hidden />
      </Link>}
    </> : !inboxOpen && (view === "city"
        ? <CityChat key={user.id} userId={user.id} alias={alias}/>
        : !collapsed && <ZayLive key={user.id} account={user.id} name={alias}/>)}
    <button className="bn-row" type="button" onClick={e=>openSheet({view:"chats", account:"personal"},e.currentTarget)}>
      <MessageCircle aria-hidden /><span>All chats<small>Your group conversations in Inbox</small></span><ChevronRight aria-hidden />
    </button>
    </>}</ZayDarkGate>}
    {user && <Link className="bn-row" href={builderHref("profile")}><UserRound aria-hidden />Edit profile<ArrowUpRight aria-hidden /></Link>}
    {login && !user && <AuthModal onClose={() => setLogin(false)}/>}
  </div>;
}
