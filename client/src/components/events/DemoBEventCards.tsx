import { weekdayStyle } from "@/lib/dsColors";
import { EventMeetup } from "../scenez/EventMeetupNotice";
import { createContext, useContext, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Maximize2, Minimize2, Pause, Play } from "lucide-react";
import { ShareIcon } from "@/components/icons/ShareIcon";
import { Link } from "wouter";
import { openShowVote } from "../plans/FriendPlans";
import { useAuth } from "@/context/AuthContext";
import AuthModal from "@/components/AuthModal";
import { roomPath } from "@shared/discoveryRooms";
import { eventPath } from "@shared/eventSlug";
import { pacificCalendarDate, parsePacificDateTime } from "@shared/missedConnections";
import { publicHttpUrl } from "@shared/safeHttpUrl";
import { canSharePublicEvent } from "@shared/publicEventVisibility";
import { eventDateLabel, eventTimeLabel } from "@/lib/eventDisplay";
import { shareEventLink, shareToastTitle } from "@/lib/shareEvent";
import type { useEventRsvp } from "@/hooks/useEventRsvp";
import { useToast } from "@/hooks/use-toast";
import EventFlyerArt from "./EventFlyerArt";
import { EntryGuideSummary } from "./EntryGuide";
import EventWeather from "./EventWeather";
import { EventFrontHeart, EventGoingButton, EventPrivateSaveButton } from "./EventParticipation";
import type { CalendarItem as Item } from "./EventzCalendar";
import "./DemoBEventCards.css";

const Rides = lazy(() => import("./EventPlanning"));
const Connections = lazy(() => import("../MissedConnectionsPanel"));

const views = ["Mini", "Wide", "Posters"] as const;
export type EventCardView = typeof views[number];
type Open = (event: Item["event"], trigger: HTMLButtonElement) => void;
const weekday = new Intl.DateTimeFormat("en-US", {weekday: "short", timeZone: "America/Los_Angeles"});

function tone(row: Item) {
  const day = weekdayStyle(weekday.format(row.start));
  return {"--ezb-color": day["--weekday"], "--ezb-ink": day["--weekday-label"]} as CSSProperties;
}

function when(row: Item) {
  return weekday.format(row.start) + " " + eventDateLabel(row.event.dateStart) + " · " + row.time;
}

function shortTime(row: Item) {
  return weekday.format(row.start) + " " + Number(row.day.slice(-2)) + " · " + row.time.replace(":00", "").replace(" ", "");
}

function postingTime(minutes: number) {
  const hours = Math.ceil(minutes / 60);
  return (hours > 24 ? Math.floor(hours / 24) + "d " + hours % 24 + "h" :
    minutes > 60 ? hours + "h" : minutes + "m") + " left";
}

export function Art({row, fit = false, onMissing}: {row: Item; fit?: boolean; onMissing?: () => void}) {
  "use memo";
  const [failed, setFailed] = useState("");
  const src = row.poster !== failed ? row.poster : undefined;
  return <span className="ezb-art" data-fit={fit || undefined} aria-hidden="true">
    <EventFlyerArt src={src} title={row.event.title} venueName={row.event.venueName}
      day={weekday.format(row.start).toUpperCase()} backdrop={false} sizes="(max-width: 580px) 90vw, 540px"
      onError={() => {setFailed(src ?? ""); onMissing?.();}} />
  </span>;
}

// All cards in one view share one second clock. The full catalogue never ticks.
function subscribeClock(tick: () => void) {
  const timer = window.setInterval(() => { if (!document.hidden) tick(); }, 1000);
  document.addEventListener("visibilitychange", tick);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", tick);
  };
}
const second = () => Math.floor(Date.now() / 1000);
const digits = (n: number) => String(n).padStart(2, "0");

// Calm countdown (Dec 14): hours and minutes only, no ticking seconds. An event
// with no listed end reads "On now" while it is inside its estimated run.
function Countdown({start, end, now, live}: {start: number; end: number | null; now: number; live?: boolean}) {
  "use memo";
  const left = Math.max(0, Math.ceil(start / 1000) - now);
  const totalMinutes = Math.ceil(left / 60);
  const wholeHours = Math.floor(totalMinutes / 60), wholeMinutes = totalMinutes % 60;
  const unknown = end == null || end <= start;
  const status = unknown ? (live ? "On now" : "End time unknown") : now * 1000 >= end ? "Ended" : "On now";
  return <span className="ezb-count" role="timer" aria-live="off" data-compact={wholeHours >= 100 || undefined}
    data-unknown={left === 0 && unknown && !live || undefined}
    aria-label={left ? "Starts in " + (wholeHours ? wholeHours + " hours " : "") + wholeMinutes + " minutes" : status}>
    {left === 0 ? <b>{status}</b> : <>
      {wholeHours > 0 && <><b>{wholeHours}</b><small>Hrs</small><i>:</i></>}
      <b>{digits(wholeMinutes)}</b><small>Min</small>
    </>}
  </span>;
}

// One attendance request state for the spotlight, results and repeat dates.
// The existing RSVP action records public attendance. Make this explicit
// before a tap and never overwrite a private or friends-only RSVP.
export const EventCardRsvp = createContext<ReturnType<typeof useEventRsvp> | null>(null);
function QuickRsvp({row, onOpen}: {row: Item; onOpen: Open}) {
  const rsvp = useContext(EventCardRsvp);
  const {id,title} = row.event;
  if (!rsvp || row.past || id <= 0) return null;
  const pending = rsvp.isRsvpPending(id);
  const going = rsvp.myEventIds.has(id);
  return <button className="ezb-rsvp" type="button" disabled={pending || rsvp.loading}
    aria-label={(rsvp.error ? "Retry attendance for " : going ? "Manage RSVP for " : "RSVP publicly to ") + title}
    onClick={e => {
      if (rsvp.error) void rsvp.retry();
      else if (going) onOpen(row.event, e.currentTarget);
      else rsvp.toggleRsvp(id);
    }}>
    {rsvp.error ? "Retry" : pending ? "Saving…" : going ? "Going ✓" : "RSVP publicly"}
  </button>;
}

function WideCards({rows, onOpen}: {rows: Item[]; onOpen: Open}) {
  "use memo";
  const now = useSyncExternalStore(subscribeClock, second);
  return <div className="ezb-wides">
    {rows.map(row => <article key={row.key} className="ezb-card ezb-wide pdx-glass-rebind" style={tone(row)} data-interest={row.interested || undefined}>
      <button type="button" className="ezb-open" onClick={e => onOpen(row.event, e.currentTarget)}>
        <Art row={row} />
        <span className="ezb-wide-copy">
          <strong>{row.event.title}</strong>
          <Countdown now={now} start={row.start} end={parsePacificDateTime(row.event.dateEnd)} live={row.live} />
          <span>{shortTime(row)} · {row.event.venueName}</span>
        </span>
      </button>
      <EventFrontHeart listing={row.event} className="ezb-heart" />
      <QuickRsvp row={row} onOpen={onOpen} />
    </article>)}
  </div>;
}

function MiniGrid({rows, posters, onOpen}: {rows: Item[]; posters: boolean; onOpen: Open}) {
  "use memo";
  const [active, setActive] = useState<string | null>(null);
  return <div className={posters ? "ezb-posters" : "ezb-minis"}
    onKeyDown={e => { if (e.key === "Escape" && active) {e.preventDefault(); setActive(null);} }}>
    {rows.map(row => {
      const up = !posters && active === row.key;
      const deadline = row.minutesLeft && postingTime(row.minutesLeft);
      const name = row.event.title + ", " + when(row) + " at " + row.event.venueName +
        (deadline ? ", " + deadline + " to post in Mizzed" : "");
      return <article key={row.key} style={tone(row)} className={posters ? "ezb-card ezb-poster pdx-glass-rebind" : "ezb-card ezb-mini pdx-glass-rebind"}
        data-interest={row.interested || undefined} data-active={up || undefined} data-past={row.past || undefined}>
        <button type="button" className="ezb-open" aria-expanded={posters ? undefined : up}
          aria-label={(posters || up ? "Open " : "Preview ") + name} onClick={e => {
            const button = e.currentTarget;
            if (posters || up) { onOpen(row.event, button); return; }
            setActive(row.key);
            requestAnimationFrame(() => button.closest(".ezb-mini")?.scrollIntoView({block:"nearest", inline:"nearest"}));
          }}>
          <Art row={row} fit={posters} />
          {deadline && <span className="ezb-deadline">{deadline}</span>}
          <span className="ezb-plate">
            <strong>{row.event.title}</strong>
            <span className="ezb-time">{posters || up ? when(row) : shortTime(row)}</span>
            {(posters || up) && <><span className="ezb-place">{row.event.venueName}</span><span className="ezb-facts">{row.facts}{row.going ? " · Going" : ""}</span></>}
            {up && <span className="ezb-view">{row.past ? "View Mizzed" : "View details"} <ChevronRight size={14} aria-hidden /></span>}
          </span>
        </button>
        {/* Tall poster fronts keep the heart at the right end of the footer action bar (glass/event-card-system, audit C021). */}
        {posters ? <div className="ezb-foot">
          <QuickRsvp row={row} onOpen={onOpen} />
          {!row.past && <EventFrontHeart listing={row.event} className="ezb-heart" />}
        </div> : <>
          {up && !row.past && <EventFrontHeart listing={row.event} className="ezb-heart" />}
          <QuickRsvp row={row} onOpen={onOpen} />
        </>}
      </article>;
    })}
  </div>;
}

export function DemoBEventCards({rows, view, onView, onOpen}: {
  rows: Item[]; view: EventCardView; onView?: (view: EventCardView) => void; onOpen: Open;
}) {
  "use memo";
  return <>
    {onView && <div className="ezb-views" role="group" aria-label="Event card layout">
      {views.map(v => <button type="button" key={v} aria-pressed={view === v} onClick={() => onView(v)}>{v}</button>)}
    </div>}
    {view === "Wide" ? <WideCards rows={rows} onOpen={onOpen} /> :
      <MiniGrid key={view} rows={rows} posters={view === "Posters"} onOpen={onOpen} />}
  </>;
}

export function EventSpotlight({rows, onOpen}: {rows: Item[]; onOpen: Open}) {
  "use memo";
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const gallery = useRef<HTMLElement>(null);
  const count = rows.length;
  useEffect(() => {
    if (paused || count < 2) return;
    const target = gallery.current;
    if (!target) return;
    let visible = false;
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    observer.observe(target);
    const timer = window.setInterval(() => {
      if (visible && !document.hidden && !target.querySelector(".ezb-viewer:focus-within")) setCurrent(i => (i + 1) % count);
    }, 6500);
    return () => { observer.disconnect(); window.clearInterval(timer); };
  }, [paused, count]);
  const row = rows[current] ?? rows[0];
  if (!row) return null;
  const select = (i: number) => {setPaused(true); setCurrent((count + i) % count);};
  return <section ref={gallery} className="ezb-spot pdx-glass-rebind" aria-label="In the spotlight" style={tone(row)}>
    <div className="ezb-head">
      <h3>In the spotlight</h3>
      {count > 1 && <div className="ezb-arrows">
        <button type="button" aria-label="Previous event" onClick={() => select(current-1)}><ChevronLeft size={19}/></button>
        <button type="button" aria-label={paused ? "Play gallery" : "Pause gallery"} onClick={() => setPaused(!paused)}>
          {paused ? <Play size={15}/> : <Pause size={15}/>}
        </button>
        <button type="button" aria-label="Next event" onClick={() => select(current+1)}><ChevronRight size={19}/></button>
      </div>}
    </div>
    <div className="ezb-gallery">
      <div className="ezb-viewer">
        <button type="button" className="ezb-open" onClick={e => onOpen(row.event,e.currentTarget)}>
          <Art row={row} key={row.key} />
          <span className="ezb-plate"><span className="ezb-time">{when(row)}</span>
            <strong>{row.event.title}</strong><span>{row.event.venueName}</span>
            <span className="ezb-view">View details <ChevronRight size={15} aria-hidden /></span>
          </span>
        </button>
        <EventFrontHeart listing={row.event} className="ezb-heart" />
        <QuickRsvp row={row} onOpen={onOpen} />
      </div>
      {count > 1 && <div className="ezb-thumbs">
        {rows.map((other, i) => other.key !== row.key && <button key={other.key} type="button"
          aria-label={"Spotlight " + other.event.title} onClick={() => select(i)}><Art row={other} /></button>)}
      </div>}
    </div>
  </section>;
}

function DetailClock({row}: {row: Item}) {
  "use memo";
  const now = useSyncExternalStore(subscribeClock, second);
  return <Countdown start={row.start} end={parsePacificDateTime(row.event.dateEnd)} now={now} live={row.live} />;
}

export function DemoBEventDetail({row, related, onBack, onTools, onChat, onRelated, compareWith}: {
  compareWith?:Item;
  row: Item; related: Item[]; onBack: () => void; onTools: (event: Item["event"]) => void;
  onChat: (event: Item["event"]) => void; onRelated: Open;
}) {
  "use memo";
  const {event} = row;
  const {user}=useAuth();
  const [ask,setAsk]=useState(false);
  const [receipt,setReceipt]=useState<number>();
  const fromWall=!!window.history.state?.returnToFlyers;
  const [inspect, setInspect] = useState(false);
  const [missing, setMissing] = useState(false);
  // Profile-only archive records have no live chat, tools or participation endpoints.
  const archive = event.id < 0;
  const mizzed = row.past && !archive && !!row.minutesLeft;
  const [panel, setPanel] = useState<"rides" | "mizzed" | null>(mizzed ? "mizzed" : null);
  const back = useRef<HTMLButtonElement>(null);
  const path = eventPath(event.id, event.title, event.dayOfWeek, row.day);
  const shareable = canSharePublicEvent(event);
  const ticket = publicHttpUrl(event.ticketUrl);
  const end = parsePacificDateTime(event.dateEnd);
  const nextDate = pacificCalendarDate(event.dateEnd);
  const showPanel = row.past ? panel === "mizzed" : panel === "rides";
  const {toast} = useToast();
  useLayoutEffect(() => {
    const node = back.current;
    node?.closest(".mobile-home__body")?.scrollTo(0,0);
    node?.focus({preventScroll:true});
  }, []);
  async function share() {
    try {
      toast({title:shareToastTitle(await shareEventLink(path,event.title),"event")});
    } catch (error) {
      if ((error as DOMException)?.name !== "AbortError") toast({title:"Could not share this event",variant:"destructive"});
    }
  }
  return <section className="ez-home ezb ezb-detail pdx-glass-rebind" aria-label={event.title} style={tone(row)}
    onKeyDown={e => {
      if (e.key === "Escape" && !e.defaultPrevented && e.currentTarget.contains(e.target as Node)) {
        e.preventDefault();
        if (inspect) setInspect(false); else if (showPanel) setPanel(null); else onBack();
      }
    }}>
    <header className="ezb-head">
      <button ref={back} type="button" onClick={onBack}><ChevronLeft size={17} aria-hidden/>{fromWall?"Back to Flyer Wall":"Back"}</button>
      <span>Eventz</span>
    </header>
    <div className="ezb-hero pdx-glass-rebind" data-fit={inspect && !missing || undefined}>
      <Art row={row} fit={inspect} onMissing={() => setMissing(true)} />
      {row.poster && !missing && <button className="ezb-inspect" type="button" aria-pressed={inspect} onClick={() => setInspect(!inspect)}>
        {inspect ? <Minimize2 size={15} aria-hidden/> : <Maximize2 size={15} aria-hidden/>}{inspect ? "Fit photo" : "View flyer"}
      </button>}
      {!row.past && <EventFrontHeart listing={event} className="ezb-heart" />}
    </div>
    <div className="ezb-kicker">
      <span>{weekday.format(row.start)} {eventDateLabel(event.dateStart)}</span>
      {row.past ? "Ended" : <DetailClock row={row} />}
    </div>
    <h2>{event.title}</h2>
    <div className="ezb-meta">{row.time}{end != null && end > row.start && " to " +
      (nextDate !== row.day ? eventDateLabel(event.dateEnd) + " · " : "") + eventTimeLabel(event.dateEnd)}</div>
    <div className="ezb-venue"><strong>{[event.venueName,event.roomName].filter(Boolean).join(" · ")}</strong>{event.address || event.neighborhood}</div>
    {!row.past && <EventWeather event={event} mode="face" />}
    <div className="ezb-info">{row.facts}{event.neighborhood && event.address ? " · " + event.neighborhood : ""}</div>
    <EntryGuideSummary guide={event.entryGuide} eventTypes={event.eventTypes} />
    {!row.past && <EventMeetup event={event} />}
    {row.minutesLeft && <span className="ezb-until">{postingTime(row.minutesLeft)} to post in Mizzed</span>}
    {user && receipt===user.id && !row.past && !panel && <section data-eventz="U48" className="ez-receipt" role="status">
      <h3>Added to your schedule</h3><p>{event.title} · {when(row)}</p><p>You're going publicly. Admission is separate.</p>
      <button type="button" className="ez-pair" onClick={()=>setPanel("rides")}>Find a ride to {event.title}</button>
      <Link href={roomPath("eventz")+"&view=schedule"}>See my schedule</Link>
    </section>}
    {ask && <AuthModal onClose={()=>setAsk(false)}/>}
    {!archive && !row.past && !row.going && <p className="ez-rsvp-note">“I'm going” shares your name publicly. Save privately to keep it to yourself.</p>}
    {!archive && <div className="ezb-actions">
      {mizzed && <button type="button" aria-expanded={showPanel} onClick={() => setPanel(showPanel ? null : "mizzed")}>
        {showPanel ? "Hide Mizzed connections" : "Find someone in Mizzed"}
      </button>}
      {!row.past && <EventGoingButton eventId={event.id} past={false} onRecorded={going=>setReceipt(going?user?.id:undefined)}/>}
      {!row.past && ticket && <a className="ezb-ticket" href={ticket} target="_blank" rel="noopener noreferrer">Tickets &amp; RSVP <ArrowUpRight size={16} aria-hidden /></a>}
      {!row.past && <><button type="button" aria-expanded={showPanel} onClick={() => setPanel(showPanel ? null : "rides")}>Ridez</button>
        <Link href={roomPath("afterz") + "&event=" + encodeURIComponent(String(event.id))} state={{fromDrawer:true}}>Afterz</Link></>}
      {showPanel && <div className="ezb-panel">
        <Suspense fallback={<p role="status">Opening {row.past ? "Mizzed" : "Ridez"}…</p>}>
          {row.past ? <Connections mode="event" eventId={event.id} compact /> :
            <Rides section="rides" eventId={event.id} occurrenceDate={row.day} initialIntent="need" />}
        </Suspense>
      </div>}
      {!row.past && <EventPrivateSaveButton eventId={event.id} />}
      {shareable && <button type="button" onClick={share}><ShareIcon size={16} aria-hidden/>Share</button>}
      <button className={row.past !== shareable ? "ezb-full" : undefined}
        type="button" onClick={() => onChat(event)}>Event chat</button>
      <button type="button" className="ezb-tools" onClick={() => onTools(event)}>Lineup &amp; event tools<ChevronRight size={17} aria-hidden/></button>
    </div>}
    {compareWith && <section className="ez-duo">
      <p>{event.title} or {compareWith.event.title} at {compareWith.time}?</p>
      <button type="button" className="ez-pair" onClick={()=>user ?
        openShowVote(row.day,Math.min(row.start,compareWith.start),[event.id,compareWith.event.id]):setAsk(true)}>Add both to vote</button>
    </section>}
    {event.description && <p className="ezb-description">{event.description}</p>}
    {related.length > 0 && <><h3>More Eventz</h3>
      <DemoBEventCards view="Posters" rows={related} onOpen={onRelated} />
    </>}
  </section>;
}
