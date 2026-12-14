import { fullMapHref } from "@/components/demo-b/fullMap";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, ChevronRight, Info, MapPin } from "lucide-react";
import { Link, useLocation, useSearch } from "wouter";
import { formatPacificDateTime } from "@/lib/countdown";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import AuthModal from "@/components/AuthModal";
import { useDrawerClock } from "@/components/drawers/useDrawerClock";
import { DoorLabel, PlanChips } from "@/components/afterz/AfterzPlan";
import NightDrawer, { useAfterzNights, type AfterzCard } from "@/components/afterz/NightDrawer";
import { privateRead, readableStatus } from "@/components/afterz/AfterzInvitations";
import type { AfterzListing } from "@/components/afterz/AfterzNightCard";
import NightHostBuilder from "./NightHostBuilder";
import { useEligibleAfterzEvents, type EligibleAfterzEvent } from "@/components/afterz/NightOptions";
import { useMyGatherings, PartyChatButton } from "./NightRooms";
import { afterzWindowState, afterzVibeLabel } from "@shared/afterzWindow";
import { apiRequest } from "@/lib/queryClient";

const closingTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "short", hour: "numeric", minute: "2-digit" });
const discoveryPath = "/api/afterz/discovery";
type Tab = "Host" | "Going" | "Invites" | "Info";
type Member = { id: number; username: string; displayName: string };

function GuestLists({ account }: { account: number }) {
  "use memo";
  const vip = useQuery<{members: Member[]}>({
    queryKey: ["/api/afterz/vip", account],
    queryFn: ({signal}) => privateRead("/api/afterz/vip", signal),
    gcTime: 0, retry: false,
  });
  return <div className="bn-list">
    <h3>Private VIP list</h3>
    {vip.isError ? <button type="button" className="bn-btn" onClick={() => void vip.refetch()}>Retry VIP list</button>
      : vip.isPending ? <p role="status">Opening your list…</p>
      : vip.data.members.length ? vip.data.members.map(person =>
        <Link className="bn-row" key={person.id} href={"/u/" + encodeURIComponent(person.username)}>
          {person.displayName}<ArrowUpRight aria-hidden/>
        </Link>) : <p>Add people to your VIP list from their profiles.</p>}
  </div>;
}

function linkedEventId(search: string) {
  const values = new URLSearchParams(search).getAll("event");
  if (values.length !== 1 || !/^[1-9]\d*$/.test(values[0])) return null;
  const id = Number(values[0]);
  return Number.isSafeInteger(id) ? id : null;
}

type PickEvent = { choose: (event: EligibleAfterzEvent) => void };
function eventDate(date: string) {
  return formatPacificDateTime(date, { weekday: "short", month: "short", day: "numeric" }) || date;
}

// Treat the URL as a hint only. The authenticated catalog supplies the event
// title, eligible occurrences and public visibility. Never query by the URL ID.
function LinkedEvent({ id, choose }: PickEvent & { id: number }) {
  "use memo";
  const events = useEligibleAfterzEvents();
  if (events.isError) return <button type="button" className="bn-btn" onClick={() => void events.refetch()}>Retry event check</button>;
  if (events.isPending || !events.isFetchedAfterMount) return <p role="status">Checking your event…</p>;
  const dates = events.data.filter(item => item.id === id);
  if (!dates.length) return <p role="status">That event isn’t available for Afterz. You can still host a private night or pick another event.</p>;
  return <section className="bn-party bn-linked" aria-label="Selected event">
    <small>Host after this event</small>
    <h2>{dates[0].title}</h2>
    {dates.length > 1 && <p>Choose a date.</p>}
    {dates.map(item => <button type="button" className="bn-btn bn-primary" key={item.date} onClick={() => choose(item)}>
      Host after · {eventDate(item.date)}<ChevronRight aria-hidden />
    </button>)}
  </section>;
}

function EventRail({ choose, exclude }: PickEvent & { exclude: number | null }) {
  "use memo";
  const events = useEligibleAfterzEvents();
  if (!events.isSuccess || !events.isFetchedAfterMount) return null;
  const available = events.data.filter(item => item.id !== exclude).slice(0, 8);
  if (!available.length) return null;
  return <section className="bn-list" aria-label="Host after an event">
    <h3>Host after an event</h3>
    <div className="bn-rail">
      {available.map(event => <button type="button" key={event.id + "|" + event.date} onClick={() => choose(event)}>
        <small>{eventDate(event.date)}</small>
        <strong>{event.title}</strong>
        <span>Host after <ChevronRight aria-hidden size={17}/></span>
      </button>)}
    </div>
  </section>;
}

function Invitation({ room, open }: { room: AfterzListing | AfterzCard; open: () => void }) {
  "use memo";
  const event = "eventId" in room && room.eventId && room.occurrence ? room : null;
  const inside = room.role === "host" || room.role === "accepted";
  const time = Number.isFinite(room.closesAt) ? closingTime.format(room.closesAt) : "";
  return <article className="bn-party" aria-label={room.title}>
    <button type="button" className="bn-row bn-invite" onClick={open}>
      {room.poster && <img src={room.poster} alt="" loading="lazy" />}
      <span>
        <small>{room.role === "accepted" ? <DoorLabel role="accepted" /> : readableStatus[room.role]}{room.vibe && " · " + afterzVibeLabel(room.vibe)}</small>
        <strong>{room.title}</strong>
        <small>Hosted by {room.hostName}{room.eventTitle && " · After " + room.eventTitle}</small>
        {time && <small>Closes {time} PT</small>}
        <PlanChips plan={room.plan}/>
        {(room.role === "guest" || room.role === "passed") && <DoorLabel role="guest" />}
      </span>
      <ChevronRight aria-hidden />
    </button>
    {inside && <div className="bn-actions">
      <PartyChatButton room={room} compact />
      <button type="button" className="bn-btn bn-primary" onClick={open}>
        {room.role === "host" ? <DoorLabel role="host" /> : "Details"}
      </button>
    </div>}
    {event && inside && <>
      <div className="bn-trip-tools">
        {Number.isFinite(event.lat) && Number.isFinite(event.lng) &&
          <Link className="bn-btn" href={fullMapHref("eventz", "/placez/map?mode=mapz&event=" + event.eventId)}><MapPin aria-hidden />Event map</Link>}
      </div>
    </>}
  </article>;
}

export default function NightAfterz() {
  "use memo";
  const { user } = useAuth();
  const { openSheet } = useInboxSheet();
  const [path,navigate] = useLocation();
  const search = useSearch();
  const params = new URLSearchParams(search);
  const invitation = params.get("gathering");
  const selectedEvent = linkedEventId(search);
  const { open } = afterzWindowState(useDrawerClock());
  const cache = useQueryClient();
  // Guests land on Going (Dec 14). Invite links still open the exact room below, a linked
  // event still opens Host, and a guest with only pending invites lands on Invites.
  const [tab, setTabState] = useState<Tab>(() => params.get("tab") === "invites" ? "Invites" : selectedEvent ? "Host" : "Going");
  const tabTouched = useRef(params.has("tab") || !!selectedEvent);
  const setTab = (next: Tab) => { tabTouched.current = true; setTabState(next); };
  const [login, setLogin] = useState(false);
  const [lists, setLists] = useState(false);
  const [localRoom, setRoom] = useState<string | null>(null);
  // The existing invitation drawer resolves the opaque ID and guest role
  // on the server. A shared invite need not be in the viewer's own list.
  const room = invitation || localRoom;
  const [plan, setPlan] = useState<"now" | "later" | EligibleAfterzEvent | null>(null);
  const nights = useAfterzNights();
  const mine = useMyGatherings();
  const access = useQuery<{confirmed:boolean}>({
    queryKey: [discoveryPath, user?.id], queryFn: ({signal}) => privateRead(discoveryPath, signal),
    enabled: !!user, retry: false, gcTime: 0,
  });
  const confirm = useMutation({
    mutationFn: () => apiRequest("POST", discoveryPath, {confirmed18:true}),
    onSuccess: () => Promise.all([access.refetch(), nights.refetch(), cache.invalidateQueries({queryKey:["/api/afterz/board"]})]),
  });
  const rooms = new Map<string, AfterzListing | AfterzCard>();
  if (mine.isSuccess) for (const item of mine.data) rooms.set(item.id, item);
  if (access.isSuccess && access.data.confirmed && nights.isSuccess) for (const item of nights.data) rooms.set(item.id, item);
  const allRooms = Array.from(rooms.values());
  const hosting = allRooms.find(item => item.role === "host" && item.closesAt > Date.now());
  const hasGoing = allRooms.some(item => item.role === "accepted");
  const hasInvites = allRooms.some(item => item.role !== "host" && item.role !== "accepted");
  const loaded = mine.isSuccess && (!user || nights.isSuccess || nights.isError);
  useEffect(() => {
    if (tabTouched.current || !loaded) return;
    if (!hasGoing && hasInvites) setTabState("Invites");
  }, [loaded, hasGoing, hasInvites]);
  const filtered = allRooms.filter(item => {
    if (item.role === "host") return tab === "Host";
    if (item.role === "accepted") return tab === "Going";
    return tab === "Invites";
  });
  function selectRoom(id: string | null) {
    setPlan(null);
    setRoom(id);
    if (invitation) {
      const next = new URLSearchParams(search);
      next.delete("gathering");
      next.delete("share");
      if (path === "/map" && !next.has("mode")) next.set("mode", "afterz");
      navigate(path + (next.size ? "?" + next : "") + window.location.hash, {
        replace:true, state:window.history.state,
      });
    }
  }
  if (room) return <NightDrawer roomId={room} onRoomChange={selectRoom} showWordmark={false} />;
  if (plan && user) return <NightHostBuilder start={plan} back={() => setPlan(null)} open={selectRoom} />;
  const busy = mine.isPending || nights.isPending || access.isPending;
  const failed = mine.isError || nights.isError || access.isError;
  return <>
    <nav className="bn-tabs" aria-label="Afterz">
      {(["Host", "Going", "Invites", "Info"] as const).map(name =>
        <button key={name} type="button" aria-pressed={tab === name} aria-label={name}
          onClick={() => setTab(name)}>
          {name === "Info" ? <Info size={19} aria-hidden/> : name}
        </button>)}
    </nav>
    {hosting && tab !== "Host" && <button type="button" className="bn-row" onClick={() => selectRoom(hosting.id)}>
      Your room · {hosting.title}<ChevronRight aria-hidden />
    </button>}
    {tab === "Host" && selectedEvent && (user
      ? <LinkedEvent id={selectedEvent} choose={setPlan} />
      : <button type="button" className="bn-row" onClick={() => setLogin(true)}>Sign in to host after an event<ChevronRight aria-hidden /></button>)}
    {tab === "Host" &&
      <section className="bn-orbit-card">
        <i className="bn-orbit" aria-hidden />
        <small>Afterz / 18+ · {open ? "Until 6 AM" : "Opens at 9 PM"} PT</small>
        <h2>Host an Afterz</h2>
        <p>Text friends a link. You approve each spot.</p>
        <div className="bn-actions">
          <button className="bn-btn bn-primary" type="button" onClick={() => user ? setPlan("now") : setLogin(true)}>
            Host now
          </button>
          <button className="bn-btn" type="button" onClick={() => user ? setPlan("later") : setLogin(true)}>
            Plan for later
          </button>
        </div>
      </section>}
    {tab === "Info" ? <section className="bn-list">
        <h2>Invite only</h2>
        <p>Share a private link. Your guests request a spot and you decide who gets the address.</p>
        <p>Hosting after an event? Choose Plan for later and pick the main event.</p>
      </section> : !user ? tab !== "Host" && <button type="button" className="bn-btn bn-primary" onClick={() => setLogin(true)}>Sign in to see your invites</button>
      : <>
        {tab === "Invites" && access.data?.confirmed === false && <button className="bn-btn" type="button" disabled={confirm.isPending}
          onClick={() => confirm.mutate()}>I’m 18 or older · Show event invites</button>}
        {confirm.isError && <p role="alert">Couldn’t confirm your age. Try again.</p>}
        {failed ? <button type="button" className="bn-btn" onClick={() => void Promise.all([mine.refetch(),nights.refetch(),access.refetch()])}>Retry invitations</button>
          : busy ? <p role="status">Loading your invitations…</p>
          : !filtered.length && tab === "Going" ? <section className="bn-orbit-card">
            <i className="bn-orbit" aria-hidden/><small>Going</small><h2>No plans yet</h2>
            <p>See who’s hosting tonight.</p>
            <button type="button" className="bn-btn bn-primary" onClick={() => setTab("Invites")}>See invites</button>
          </section> : !filtered.length && tab === "Invites" && access.data?.confirmed && <p>No invitations right now.</p>}
        {filtered.map(item => <Invitation key={item.id} room={item} open={() => selectRoom(item.id)}/>)}
      </>}
    <div className="bn-actions">
      <button className="bn-btn" type="button" aria-expanded={lists} onClick={() => user ? setLists(!lists) : setLogin(true)}>VIP list</button>
      <button className="bn-btn" type="button" onClick={e => user ? openSheet({ view: "inbox", account: "personal" }, e.currentTarget) : setLogin(true)}>Inbox</button>
    </div>
    {user && lists && <GuestLists account={user.id} />}
    {user && tab === "Host" && <EventRail choose={setPlan} exclude={selectedEvent} />}
    <Link className="bn-row" href={fullMapHref("afterz")}><MapPin aria-hidden />Afterz map<ArrowUpRight aria-hidden /></Link>
    {login && !user && <AuthModal onClose={() => setLogin(false)}/>}
  </>;
}
