import VipOptions, { useVipList } from "@/components/afterz/VipOptions";
import { fullMapHref } from "@/components/demo-b/fullMap";
import { MapShortcut } from "@/components/demo-b/WorldMap";
import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, ChevronRight, Clock, Copy, Inbox, LockKeyhole, MapPin, Users } from "lucide-react";
import { Link, useLocation, useSearch } from "wouter";
import { formatPacificDateTime } from "@/lib/countdown";
import { waypointHtml } from "@/lib/livingMapWaypointMarkup";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import AuthModal from "@/components/AuthModal";
import { useDrawerClock } from "@/components/drawers/useDrawerClock";
import { DoorLabel } from "@/components/afterz/AfterzPlan";
import NightDrawer, { useAfterzNights, type AfterzCard } from "@/components/afterz/NightDrawer";
import { base, privateRead, readableStatus, type Gathering } from "@/components/afterz/AfterzInvitations";
import { reusableSettings, type ReusableSettings } from "@/components/afterz/hostSettings";
import inviteDoor from "@/components/afterz/invite-door.webp";
import { CatalogRow } from "@/components/catalog/CatalogRow";
import { placeMax, placeTypes, type PlaceType } from "@shared/partyDoor";
import type { AfterzListing } from "@/components/afterz/AfterzNightCard";
import NightHostBuilder from "./NightHostBuilder";
import { useEligibleAfterzEvents, type EligibleAfterzEvent } from "@/components/afterz/NightOptions";
import { useMyGatherings, PartyChatButton } from "./NightRooms";
import { afterzWindowState } from "@shared/afterzWindow";
import { apiRequest } from "@/lib/queryClient";
import "./NightAfterz.css";

const closingTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "short", hour: "numeric", minute: "2-digit" });
const roomDate = new Intl.DateTimeFormat("en-US", { timeZone:"America/Los_Angeles", weekday:"short", month:"short", day:"numeric" });
const roomTime = new Intl.DateTimeFormat("en-US", { timeZone:"America/Los_Angeles", hour:"numeric", minute:"2-digit" });
const discoveryPath = "/api/afterz/discovery";
type Tab = "Host" | "Going" | "Invites" | "Info";

function GuestLists({ account }: { account: number }) {
  "use memo";
  const vip = useVipList(account);
  return <div className="bn-list">
    <h3>Private VIP list</h3>
    {vip.isError ? <button type="button" className="bn-btn" onClick={() => void vip.refetch()}>Retry VIP list</button>
      : vip.isPending ? <p role="status">Opening your list…</p>
      : vip.data.members.length ? vip.data.members.map(person =>
        <div key={person.id}>
          <Link className="bn-row" href={"/u/" + encodeURIComponent(person.username)}>
            {person.displayName}<ArrowUpRight aria-hidden/>
          </Link>
          <VipOptions account={account} member={person}/>
        </div>) : <p>Add people to your VIP list from their profiles.</p>}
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

// Use the same public event waypoint as Placez. No invite data enters its markup.
const eventMark = { __html: waypointHtml({ id: "eventz", size: 32 }) };
function EventWaypoint() {
  return <span className="az-event-waypoint" aria-hidden dangerouslySetInnerHTML={eventMark}/>;
}

function PublicEntrance({ event }: { event: AfterzCard }) {
  const [expanded, setExpanded] = useState(false);
  const panel = useId();
  // The event's public projection is independent of the gathering and its location release.
  const { lat, lng, eventId, venue } = event;
  if (!Number.isSafeInteger(eventId) || eventId <= 0 || !venue?.trim()
    || lat == null || !Number.isFinite(lat) || Math.abs(lat) > 90
    || lng == null || !Number.isFinite(lng) || Math.abs(lng) > 180) return null;
  return <section className="az-public-entrance">
    <button type="button" aria-expanded={expanded} aria-controls={panel} onClick={() => setExpanded(!expanded)}>
      <EventWaypoint/>
      <span>Public entrance<small>Main event only</small></span>
      <ChevronRight size={20} aria-hidden/>
    </button>
    <div id={panel} hidden={!expanded}>
      <div className="az-kicker">Public venue</div>
      <h3>{venue}</h3>
      <p>{event.eventTitle} takes place here. Your private Afterz address stays in the room.</p>
      <Link className="bn-btn" href={fullMapHref("eventz", "/placez/map?mode=mapz&event=" + eventId)}>
        Event map<ArrowUpRight aria-hidden/>
      </Link>
    </div>
  </section>;
}

function Invitation({ room, open, reuse }: { room: AfterzListing | AfterzCard; open: () => void; reuse: () => void }) {
  "use memo";
  const event = "eventId" in room && room.eventId && room.occurrence ? room : null;
  const inside = room.role === "host" || room.role === "accepted";
  const door = room.plan?.door;
  return <article className="az-invite-card" aria-label={room.title}>
    <div className="az-kicker">
      <span>{room.role === "host" ? "Hosting" : "From " + room.hostName}{door && " / " + roomDate.format(door.startsAt)}</span>
      <LockKeyhole size={16} aria-label="Private" />
    </div>
    <button type="button" className="az-invite-preview" onClick={open} aria-label={"Open " + room.title}>
      <img src={room.poster || inviteDoor} className={room.poster ? undefined : "az-catalog-door"} alt="" loading="lazy" />
      <span>
        <strong>{room.title}</strong>
        {room.eventTitle && <span>After {room.eventTitle}</span>}
        <span>{door?.neighborhood || room.neighborhood || "Area withheld"}</span>
        <span className="az-invite-time"><Clock size={16} aria-hidden />
          {door ? roomTime.format(door.startsAt) : "Closes " + closingTime.format(room.closesAt)}
        </span>
        <span className="az-invite-status">18+{room.role !== "guest" && " · " + readableStatus[room.role]}</span>
      </span>
    </button>
    <button type="button" className="bn-btn bn-primary" onClick={open}>
      {room.role === "host" ? <DoorLabel role="host" /> : room.attendanceConfirmed ? "Open room" : "Open invite"}
    </button>
    {inside && <div className="az-invite-tools">
      <PartyChatButton room={room} compact />
      {room.role === "host" && <button className="bn-btn" type="button" onClick={reuse}><Copy aria-hidden />Reuse rules and limits</button>}
    </div>}
    {inside && event && <PublicEntrance event={event}/>}
  </article>;
}

function ReuseSettings({ id, account, cancel, copy }: {
  id: string; account: number; cancel: () => void; copy: (settings: ReusableSettings) => void;
}) {
  const settings = useQuery({
    queryKey: [base, id, account, "rules-only"],
    queryFn: async ({ signal }) => reusableSettings(await privateRead<Gathering & {capacity?: number}>(
      base + "/" + encodeURIComponent(id), signal)),
    retry: false, gcTime: 0,
  });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({preventScroll:true});
    heading.current?.closest(".mobile-home__body")?.scrollTo(0, 0);
  }, []);
  const rules = settings.data;
  return <section className="az-catalog az-copy-rules">
    <div className="az-kicker">Host / Private</div>
    <h2 ref={heading} tabIndex={-1}>Reuse these settings?</h2>
    {settings.isError ? <p role="alert">Couldn't load these rules. <button type="button" className="bn-btn" onClick={() => void settings.refetch()}>Retry</button></p>
      : !rules ? <p role="status">Loading house rules…</p> : <>
        <div className="az-kicker">Copy into a new draft</div>
        <dl>
          <div><dt>House rules</dt><dd>{rules.houseRules || "None"}</dd></div>
          <div><dt>Guest limit</dt><dd>{rules.capacity}</dd></div>
          <div><dt>Last entry</dt><dd>{rules.entryCutoff ? closingTime.format(rules.entryCutoff) + " PT" : "Not set"}</dd></div>
        </dl>
        <h3>Start fresh</h3>
        <p>The address, door instructions, guests, invitations and access stay with the original gathering. Your current VIP settings still apply when you publish.</p>
        <button type="button" className="bn-btn bn-primary" onClick={() => copy(rules)}>Copy rules and limits</button>
      </>}
    <button type="button" className="bn-btn" onClick={cancel}>Cancel</button>
  </section>;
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
  const [placeType, setPlace] = useState<PlaceType>("apartment");
  const [copyFrom, setCopyFrom] = useState<string | null>(null);
  const [draft, setDraft] = useState<ReusableSettings | null>(null);
  const nights = useAfterzNights();
  const mine = useMyGatherings();
  const access = useQuery<{confirmed:boolean}>({
    queryKey: [discoveryPath, user?.id], queryFn: ({signal}) => privateRead(discoveryPath, signal),
    enabled: !!user, retry: false, gcTime: 0,
  });
  const confirm = useMutation({
    mutationFn: () => apiRequest("POST", discoveryPath, {confirmed18:true}),
    onSuccess: () => Promise.all([access.refetch(), nights.refetch(), mine.refetch(), cache.invalidateQueries({queryKey:["/api/afterz/board"]})]),
  });
  const rooms = new Map<string, AfterzListing | AfterzCard>();
  if (mine.isSuccess) for (const item of mine.data) rooms.set(item.id, item);
  if (access.isSuccess && access.data.confirmed && nights.isSuccess) for (const item of nights.data) rooms.set(item.id, item);
  const allRooms = Array.from(rooms.values());
  const hosting = allRooms.find(item => item.role === "host" && item.closesAt > Date.now());
  const going = (item: AfterzListing) => item.role === "accepted" && !!item.attendanceConfirmed;
  const hasGoing = allRooms.some(going);
  const hasInvites = allRooms.some(item => item.role !== "host" && !going(item));
  const loaded = mine.isSuccess && (!user || nights.isSuccess || nights.isError);
  useEffect(() => {
    if (tabTouched.current || !loaded) return;
    if (!hasGoing && hasInvites) setTabState("Invites");
  }, [loaded, hasGoing, hasInvites]);
  const filtered = allRooms.filter(item => {
    if (item.role === "host") return tab === "Host";
    if (going(item)) return tab === "Going";
    return tab === "Invites";
  });
  function selectRoom(id: string | null) {
    setPlan(null);
    setDraft(null);
    setCopyFrom(null);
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
  if (room) return <NightDrawer roomId={room} onRoomChange={selectRoom} showWordmark={false}
    onBackToInvites={() => { setTab("Invites"); selectRoom(null); }}/>;
  if (copyFrom && user) return <ReuseSettings id={copyFrom} account={user.id}
    cancel={() => setCopyFrom(null)} copy={settings => {
      setDraft(settings);
      setCopyFrom(null);
      setPlan("now");
    }}/>;
  if (plan && user) return <NightHostBuilder start={plan} placeType={placeType} draft={draft}
    back={() => {setPlan(null); setDraft(null);}} open={selectRoom} />;
  const busy = mine.isPending || nights.isPending || access.isPending;
  const failed = mine.isError || nights.isError || access.isError;
  return <div className="az-catalog">
    <nav className="bn-tabs" aria-label="Afterz">
      {(["Host", "Going", "Invites", "Info"] as const).map(name =>
        <button key={name} type="button" aria-pressed={tab === name} aria-label={name}
          onClick={() => setTab(name)}>
          {name}
        </button>)}
    </nav>
    {hosting && tab !== "Host" && <button type="button" className="bn-row" onClick={() => selectRoom(hosting.id)}>
      Your room · {hosting.title}<ChevronRight aria-hidden />
    </button>}
    {tab === "Host" && selectedEvent && (user
      ? <LinkedEvent id={selectedEvent} choose={setPlan} />
      : <button type="button" className="bn-row" onClick={() => setLogin(true)}>Sign in to host after an event<ChevronRight aria-hidden /></button>)}
    {tab === "Host" &&
      <section className="az-start">
        <h2>Host a gathering</h2>
        <fieldset>
          <legend>Where are you hosting?</legend>
          <div className="az-places">
            {placeTypes.map(type => <button type="button" key={type} aria-pressed={placeType === type} onClick={() => setPlace(type)}>
              <strong>{type}</strong><span>Up to {placeMax(type)}</span>
            </button>)}
          </div>
        </fieldset>
        <button className="bn-btn bn-primary" type="button" onClick={() => user ? setPlan("now") : setLogin(true)}>
          Host now
        </button>
        <CatalogRow title="Plan for later" icon={Clock} onClick={() => user ? setPlan("later") : setLogin(true)} />
      </section>}
    {tab === "Info" ? <section className="az-entrance-guide">
        <h2>Door or area?</h2>
        <div>
          <EventWaypoint/>
          <div><h3>Public venue</h3><p>The Placez waypoint shows where the main event is held.</p></div>
        </div>
        <div>
          <LockKeyhole size={24} aria-hidden/>
          <div><h3>Private gathering</h3><p>Area first. Approved guests who confirm attendance see the address 24 hours before Afterz starts.</p></div>
        </div>
        <button type="button" className="bn-btn bn-primary" onClick={() => setTab("Invites")}>Back to invites</button>
        <div className="az-kicker">18+ / {open ? "Until 6 AM" : "Opens at 9 PM"} PT</div>
        <p>Share an invite link or use your VIP list. To host after an event, choose Plan for later.</p>
      </section> : !user ? tab !== "Host" && <button type="button" className="bn-btn bn-primary" onClick={() => setLogin(true)}>Sign in to see your invites</button>
      : <>
        {tab === "Invites" && access.data?.confirmed === false && <button className="bn-btn" type="button" disabled={confirm.isPending}
          onClick={() => confirm.mutate()}>I’m 18 or older · Show event invites</button>}
        {confirm.isError && <p role="alert">Couldn’t confirm your age. Try again.</p>}
        {failed ? <div role="alert"><p>Couldn’t load your invitations.</p><button type="button" className="bn-btn" onClick={() => void Promise.all([mine.refetch(),nights.refetch(),access.refetch()])}>Retry invitations</button></div>
          : busy ? <p role="status">Loading your invitations…</p>
          : !filtered.length && tab === "Going" ? <section className="az-empty">
            <div className="az-kicker">Afterz / Going</div><h2>No plans yet</h2>
            <p>See who’s hosting tonight.</p>
            <button type="button" className="bn-btn bn-primary" onClick={() => setTab("Invites")}>See invites</button>
          </section> : !filtered.length && tab === "Invites" && access.data?.confirmed && <section className="az-empty">
            <div className="az-kicker">Afterz / Invites</div>
            <h2>No invitations yet</h2>
            <p>When someone invites you, the invitation will appear here.</p>
            <div className="az-account"><h3>Your account</h3><p>Check that the invite went to @{user.username}.</p></div>
            <Link className="bn-btn bn-primary" href="/b?drawer=hub" state={{fromDrawer:true}}>Back to Hub</Link>
          </section>}
        {filtered.map(item => <Invitation key={item.id} room={item}
          open={() => selectRoom(item.id)} reuse={() => setCopyFrom(item.id)}/>)}
      </>}
    <CatalogRow title="VIP list" icon={Users} aria-expanded={lists} onClick={() => user ? setLists(!lists) : setLogin(true)} />
    {user && lists && <GuestLists account={user.id} />}
    <CatalogRow title="Inbox" icon={Inbox} onClick={e => user ? openSheet({ view: "inbox", account: "personal" }, e.currentTarget) : setLogin(true)} />
    {user && tab === "Host" && <EventRail choose={setPlan} exclude={selectedEvent} />}
    <MapShortcut room="afterz" className="bn-row"><MapPin aria-hidden />Afterz map<ArrowUpRight aria-hidden /></MapShortcut>
    {login && !user && <AuthModal onClose={() => setLogin(false)}/>}
  </div>;
}
