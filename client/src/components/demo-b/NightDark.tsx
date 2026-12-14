import { fullMapHref } from "@/components/demo-b/fullMap";
import { PartyChats } from "./NightRooms";
import DarkParties from "./DarkParties";
import DarkVenueEvents from "./DarkVenueEvents";
import MemberGroups from "./MemberGroups";
import CityChat from "@/components/map-drawers/CityChat";
import { builderHref } from "./builders";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ChevronRight, EyeOff, House, MapPin, MessageCircle, Radio, UserRound } from "lucide-react";
import { Link, useLocation, useSearch } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import AuthModal from "@/components/AuthModal";
import ZayLive from "@/components/map-drawers/ZayLive";
import "@/components/map-drawers/zaydark-room.css";
import { apiRequest } from "@/lib/queryClient";

const consent = "/api/maps/v1/zaydark/consent";
const map = fullMapHref("zaydark");

// Only the real account-bound deck exposes a prospect. The public preview
// never requests a location, public profile grid or city message stream.
export default function NightDark() {
  "use memo";
  const { user, refreshUser } = useAuth();
  const { openSheet, open: inboxOpen } = useInboxSheet();
  const [login, setLogin] = useState(false);
  type DarkTab = "swipe" | "nights" | "city" | "groups";
  const [tab, setTab] = useState<DarkTab>(() => new URLSearchParams(window.location.search).has("night") ? "nights" : "swipe");
  const [path, navigate] = useLocation();
  const params = new URLSearchParams(useSearch());
  const linkedTab = params.get("tab");
  const view = params.has("night") || linkedTab === "nights" ? "nights" : linkedTab === "groups" ? "groups" : tab;
  function setView(next: DarkTab) {
    // Public venue cards leave this room. Preserve the member's Nights
    // list for browser Back and an ordinary refresh.
    const keepTab = next === "groups" || (next === "nights" && !!user);
    setTab(keepTab ? "swipe" : next);
    if (params.has("night") || linkedTab === "groups" || linkedTab === "nights" || keepTab) {
      if (keepTab) params.set("tab",next);
      else params.delete("tab");
      params.delete("night");
      params.delete("share");
      navigate(path + (params.size ? "?" + params : ""), { replace:true, state:window.history.state });
    }
  }
  const name = user?.displayName?.trim();
  const gate = useQuery<{signedIn: boolean; adultOptIn: boolean}>({
    queryKey: [consent, user?.id], enabled: !!user && !!name,
    queryFn: () => apiRequest("GET", consent).then(r => r.json()),
    gcTime: 0, staleTime: 0, retry: false,
  });
  const confirm = useMutation({
    mutationFn: () => apiRequest("POST", consent, {confirmed18:true}),
    onSuccess: () => gate.refetch(),
  });
  const allowed = user && name && gate.data?.signedIn && gate.data.adultOptIn && !gate.isError;

  return <div className="zd-live-room">
    {!allowed && <div className="bn-status">
      <div><b>Ghost</b><small>You’re hidden · 18+</small></div>
      {!user ? <button type="button" className="bn-btn bn-primary" onClick={() => setLogin(true)}><Radio aria-hidden />Sign in</button>
        : !name ? <Link className="bn-btn bn-primary" href={builderHref("profile")}>Set display name</Link>
        : gate.isPending ? <small role="status">Checking access…</small>
        : gate.isError ? <button className="bn-btn" type="button" onClick={() => void gate.refetch()}>Retry access</button>
        : !gate.data.signedIn ? <button className="bn-btn" type="button" onClick={() => void refreshUser()}>Refresh account</button>
        : <button type="button" className="bn-btn bn-primary" disabled={confirm.isPending} onClick={() => confirm.mutate()}>I’m 18+ · Enter</button>}
    </div>}
    {confirm.isError && !allowed && <p role="alert">Couldn’t confirm access. Try again.</p>}
    <nav className="bn-tabs" aria-label="ZayDark">
      <Link href={map}>Map</Link>
      <button type="button" aria-pressed={view === "swipe"} onClick={() => setView("swipe")}>Swipez</button>
      <button type="button" aria-pressed={view === "city"} onClick={() => setView("city")}>City Chat</button>
      <button type="button" aria-pressed={view === "groups"} onClick={() => setView("groups")}>Groups</button>
      <button type="button" aria-pressed={view === "nights"} onClick={() => setView("nights")}>Nights</button>
      <button type="button" onClick={e => user ? openSheet({ view: "inbox", account: "personal" }, e.currentTarget) : setLogin(true)}>Inbox</button>
    </nav>
    {view === "groups" ? (
      allowed && user ? <MemberGroups key={user.id} world="zaydark"/> :
        <div className="bn-row"><MessageCircle aria-hidden/><span>Member chats<small>Enter ZayDark to find or start a group.</small></span></div>
    ) : view === "nights" ? <>
      {allowed && user && name ? <DarkParties key={user.id+":"+name} account={user.id} name={name} /> :
        <div className="bn-row"><House aria-hidden/><span>Host a private night<small>Enter ZayDark to invite a cohost and guests up to 10 days ahead.</small></span></div>}
      {allowed && !inboxOpen && !params.has("night") && <PartyChats hideEmpty />}
      {allowed && !inboxOpen && !params.has("night") && <DarkVenueEvents />}
      {!params.has("night") && <Link className="bn-row" href="/b?drawer=eventz">
        <MapPin aria-hidden /><span>Tonight in Portland<small>Find an event</small></span><ChevronRight aria-hidden />
      </Link>}
    </> : allowed && user && name ? (
      !inboxOpen && (view === "city"
        ? <CityChat key={user.id + ":" + name} userId={user.id} displayName={name}/>
        : <ZayLive key={user.id + ":" + name} account={user.id} name={name}/>)
    ) : view === "city" ? <div className="bn-row">
      <MessageCircle aria-hidden /><span>City Chat<small>Enter ZayDark to chat with Portland. Your display name appears on every message.</small></span>
    </div> : <div className="bn-shadow">
      <EyeOff aria-hidden />
      <div>
        <h2>Portland Live</h2>
        <p>Choose when to show your display name. Swipe right to like. If you both do, message each other in Inbox.</p>
        <small>10 swipes a day, 25 for City Chat moderators. Likes and passes both count.</small>
        <small>No GPS. You decide when to go live.</small>
      </div>
    </div>}
    {allowed &&
      <button className="bn-row" type="button" onClick={e => openSheet({view:"chats", account:"personal"},e.currentTarget)}>
        <MessageCircle aria-hidden /><span>All chats<small>Your group conversations in Inbox</small></span><ChevronRight aria-hidden />
      </button>
    }
    {user && <Link className="bn-row" href={builderHref("profile")}><UserRound aria-hidden />Edit profile<ArrowUpRight aria-hidden /></Link>}
    {login && !user && <AuthModal onClose={() => setLogin(false)}/>}
  </div>;
}
