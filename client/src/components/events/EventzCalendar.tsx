import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Bookmark, Plus, Search, Ticket } from "lucide-react";
import { Link } from "wouter";
import { roomPath } from "@shared/discoveryRooms";
import { builderHref } from "../demo-b/builders";
import type { EventListing } from "@shared/multiDayEvents";
import { DemoBEventCards, EventSpotlight, type EventCardView } from "./DemoBEventCards";
import "./EventzCalendar.css";

export type CalendarItem = {
  event: EventListing; day: string; time: string; start: number; past: boolean; tonight: boolean;
  key: string; tags: string[]; poster?: string; facts: string; saved: boolean; going: boolean; interested?: boolean;
  minutesLeft?: number;
};
type Item = CalendarItem;
type Props = {
  demoB?: boolean;
  posters?: boolean;
  onChat: (event: EventListing) => void;
  items: Item[]; categories: string[]; today: string; makeSearch: (text: string) => (event: EventListing) => boolean;
  signedIn: boolean; onSignIn: () => void; onOpen: (event: EventListing, button?: HTMLButtonElement) => void;
  loading: boolean; error: boolean; retry: () => void;
  scheduleLoading: boolean; scheduleError: boolean; retrySchedule: () => void;
  saving: boolean; onSave: (id: number) => void;
};

const periods = [
  ["Tonight", "var(--neon-magenta)"], ["This weekend", "var(--neon-orange)"],
  ["This week", "var(--neon-cyan)"], ["Coming up", "var(--green-acid)"],
] as const;
type Period = typeof periods[number][0];
const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const month = new Intl.DateTimeFormat("en-US", {month: "short", timeZone: "UTC"});
const fullMonth = new Intl.DateTimeFormat("en-US", {month: "long", year: "numeric", timeZone: "UTC"});

// Shift Pacific calendar labels in UTC, never event instants, so DST doesn't skip a date.
function dateInfo(day: string, offset = 0) {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  const name = days[date.getUTCDay()];
  return { key: date.toISOString().slice(0, 10), name, number: date.getUTCDate(),
    short: month.format(date) + " " + date.getUTCDate(), month: fullMonth.format(date),
    color: "var(--day-" + name.toLowerCase() + ",var(--neon-cyan))" };
}

export default function EventzCalendar(props: Props) {
  "use memo";
  const {items, today, onOpen, onSave, saving, signedIn, onSignIn} = props;
  const [mine, setMine] = useState(false);
  const [cardView, setCardView] = useState<EventCardView>(props.posters ? "Posters" : "Mini");
  const [period, setPeriod] = useState<Period>("Coming up");
  const [day, setDay] = useState("");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [sort, setSort] = useState("time");
  const [limit, setLimit] = useState(10);
  const [pastLimit, setPastLimit] = useState(10);
  const [monthIndex, setMonthIndex] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const ready = !props.loading && !props.error;
  useLayoutEffect(() => {
    if (!ready || !props.posters) return;
    const frame = requestAnimationFrame(() => {
      heading.current?.scrollIntoView({block:"start"});
      heading.current?.focus({preventScroll:true});
    });
    return () => cancelAnimationFrame(frame);
  }, [ready,props.posters]);
  const calendar = useMemo(() => Array.from({length: 63}, (_, i) => dateInfo(today, i)), [today]);
  const sunday = calendar.findIndex(d => d.name === "Sun");
  const friday = Math.max(0, sunday - 2);
  const categories = useMemo(() => props.categories.filter(k => k === kind || items.some(row => row.tags.includes(k))), [items, props.categories, kind]);
  const filtered = useMemo(() => {
    const matches = props.makeSearch(query.trim());
    return items.filter(row => (!mine || row.saved || row.going || row.interested) &&
      (!kind || row.tags.includes(kind)) && matches(row.event));
  }, [items, mine, kind, query, props.makeSearch]);
  const future = filtered.filter(row => !row.past);
  const counts = new Map<string, number>();
  for (const row of future) counts.set(row.day, (counts.get(row.day) ?? 0) + 1);
  const inRange = (row: Item, range: Period) => {
    const date = row.day;
    if (range === "Coming up") return true;
    if (range === "Tonight") return row.tonight;
    return date <= calendar[sunday].key && (range !== "This weekend" || date >= calendar[friday].key);
  };
  const results = future.filter(row => mine || (day ? row.day === day : inRange(row, period)));
  results.sort((a,b) => sort === "az" ? a.event.title.localeCompare(b.event.title) :
    sort === "reverse" ? b.start - a.start : a.start - b.start);
  const past = filtered.filter(row => row.past).sort((a,b) => b.start - a.start);
  const labels = ["6 PM – 2 AM", calendar[friday].short + " – " + calendar[sunday].short,
    "Through " + calendar[sunday].short, "All dates"];

  function choose(range: Period) {
    setPeriod(range); setDay(""); setLimit(10);
    const index = range === "This weekend" ? friday : 0;
    const node = strip.current;
    if (node) node.scrollLeft = (node.children[index] as HTMLElement).offsetLeft;
  }
  function reset(saved = false) {
    if (saved && !signedIn) { onSignIn(); return; }
    if (props.demoB) setCardView(saved ? "Wide" : "Mini");
    setMine(saved); setQuery(""); setKind(""); setSort("time"); setPastLimit(10); setMonthIndex(0); choose("Coming up");
  }

  const loading = props.loading || (mine && props.scheduleLoading);
  const error = props.error || (mine && props.scheduleError);
  return <section className={props.demoB ? "ez-home ezb" : "ez-home"} aria-label="Eventz directory">
    <img className="ez-logo" src="/brand/tour/rev4/eventz.webp" width="1120" height="574" alt="Eventz" />
    <div className="ez-modes" role="group" aria-label="Eventz view">
      <button type="button" onClick={() => reset()} aria-pressed={!mine}>Discover</button>
      <button type="button" onClick={() => reset(true)} aria-pressed={mine}>My schedule</button>
    </div>
    <nav className="ez-links" aria-label="Eventz shortcuts">
      <Link href="/events">Flyer Wall</Link><Link href={props.demoB ? roomPath("mizzed") : "/boardz?board=mizzed"}>Mizzed</Link>
    </nav>
    <div className="ez-title">
      <h2>{mine ? "My schedule" : "What’s happening?"}</h2>
      <Link href={props.demoB ? builderHref("eventz") : "/submit"}><Plus size={15} aria-hidden />Post event</Link>
    </div>
    <label className="ez-search"><Search size={18} aria-hidden />
      <input type="search" aria-label="Search events or venues" placeholder="Search events or venues"
        value={query} onChange={e => { setQuery(e.currentTarget.value); setLimit(10); }} />
    </label>
    <div className="ez-tools">
      <select value={kind} aria-label="Category" onChange={e => {setKind(e.currentTarget.value); setLimit(10);}}>
        <option value="">All categories</option>
        {categories.map(k => <option key={k}>{k}</option>)}
      </select>
      <select value={sort} aria-label="Sort events" onChange={e => {setSort(e.currentTarget.value); setLimit(10);}}>
        <option value="time">Soonest</option><option value="reverse">Latest</option><option value="az">A–Z</option>
      </select>
    </div>
    {!mine && <>
      <div className="ez-month">{calendar[monthIndex].month}
        <button type="button" onClick={() => { choose("Coming up"); setDay(today); }}>Today</button>
      </div>
      <div ref={strip} className="ez-days" role="group" aria-label="Pick a day"
        onScroll={e => {
          const node = e.currentTarget;
          const step = (node.children[1] as HTMLElement).offsetLeft;
          if (step) setMonthIndex(Math.max(0, Math.min(calendar.length - 1, Math.round(node.scrollLeft / step))));
        }}>
        {calendar.map((d,i) => {
          const count = counts.get(d.key) ?? 0;
          return <button type="button" key={d.key} style={{"--ez-accent":d.color} as CSSProperties}
            aria-pressed={d.key === day} aria-label={d.name + " " + d.short + ", " + count + (count === 1 ? " event" : " events")}
            onClick={() => {setDay(day === d.key ? "" : d.key);setLimit(10);}}>
            {i ? d.name : "Today"}<strong>{d.number}</strong><span aria-hidden>{"•".repeat(Math.min(count,3))}</span>
          </button>;
        })}
      </div>
      <div className="ez-periods" role="group" aria-label="When">
        {periods.map(([label,color],i) => <button type="button" key={label}
          aria-pressed={!day && period === label} style={{"--ez-accent":color} as CSSProperties}
          onClick={() => choose(label)}>
          {label}<b>{loading || error ? "…" : future.filter(row => inRange(row,label)).length}</b>
          <small>{labels[i]}</small>
        </button>)}
      </div>
    </>}
    {loading ? <p role="status">Loading events…</p> : error ? <p role="alert">Events couldn’t load.{" "}
      <button type="button" onClick={props.error ? props.retry : props.retrySchedule}>Try again</button></p> : <>
      {props.demoB && !props.posters && !mine && !query && !kind && !day && period === "Coming up" &&
        <EventSpotlight rows={results.filter(row => row.poster).slice(0,5)} onOpen={onOpen} />}
      <h3 ref={heading} tabIndex={props.posters ? -1 : undefined} aria-live="polite">{mine ? "On your schedule" : day ? dateInfo(day).short : "Upcoming events"} <span>{results.length}</span></h3>
      {!results.length ? <p role="status">{mine && !query && !kind ? "No upcoming events saved." : "No upcoming events match."}{" "}
        <button type="button" onClick={() => reset()}>All events</button></p> :
        props.demoB ? <DemoBEventCards rows={results.slice(0,limit)} view={cardView} onView={setCardView} onOpen={onOpen}/> :
        <div className="ez-flyers">{results.slice(0, limit).map(row =>
          <Flyer key={row.key} row={row} open={onOpen} save={onSave} saving={saving} />)}</div>}
      {limit < results.length && <button type="button" className="ez-more" onClick={() => setLimit(limit + 10)}>Load more</button>}
      {!mine && !day && period === "Coming up" && past.length > 0 &&
        <><h3>Last 7 days</h3>{props.demoB ? <><p className="ezb-archive-note">Post a Mizzed connection up to seven days after an event ends.</p>
          <DemoBEventCards rows={past.slice(0,pastLimit)} view="Mini" onOpen={onOpen}/></> :
          <div className="ez-flyers">{past.slice(0,pastLimit).map(row =>
            <Flyer key={row.key} row={row} open={onOpen} save={onSave} saving={saving} />)}</div>}
          {pastLimit < past.length && <button type="button" className="ez-more" onClick={() => setPastLimit(pastLimit + 10)}>More past events</button>}</>}
    </>}
  </section>;
}

function Flyer({row, open, save, saving}: {row: Item; open: Props["onOpen"]; save: Props["onSave"]; saving: boolean}) {
  "use memo";
  const { event, time, day, facts, poster, saved, going, past } = row;
  const [failed, setFailed] = useState("");
  const date = dateInfo(day);
  return <article style={{"--ez-accent":date.color} as CSSProperties}>
    <button type="button" className="ez-open" onClick={() => open(event)}>
      <span className="ez-art">{poster && poster !== failed ?
        <img loading="lazy" src={poster} alt="" onError={() => setFailed(poster)} /> :
        <><Ticket size={35} aria-hidden />{event.title}</>}</span>
      <span className="ez-date">{date.name} {date.short} · {time}</span>
      <strong>{event.title}</strong><span>{event.venueName}</span>
      <span className="ez-facts">{facts}{going && !past ? " · Going" : ""}</span>
    </button>
    {!past && <button type="button" className="ez-save" disabled={saving} aria-pressed={saved}
      aria-label={(saved ? "Remove private save for " : "Save privately to My Schedule, ") + event.title}
      onClick={() => save(event.id)}><Bookmark fill={saved ? "currentColor" : "none"} size={18} aria-hidden /></button>}
  </article>;
}
