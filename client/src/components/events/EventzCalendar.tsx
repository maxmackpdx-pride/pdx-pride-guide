import { weekdayStyle } from "@/lib/dsColors";
import RidePickups from "@/components/plans/RidePickups";
import { useContext, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { EventzMapFilter } from "@/components/demo-b/sharedMapWorld";
import { mapContentQuery } from "@/components/demo-b/fullMap";
import { Bookmark, Plus, Search, Ticket } from "lucide-react";
import { Link, useLocation, useSearch } from "wouter";
import { matchesEventTypeFilters, readEventTypeFilters } from "@/lib/eventBrowseFilters";
import EventTypeTag from "@/components/EventTypeTag";
import { DRAWER_TAG_FILTERS, eventMatchesTags } from "@shared/drawerFilters";
import { isEventTypeFilterLabel } from "@shared/eventTypeTags";
import { eventAudiences, audiencesForEvent, type EventAudience } from "@shared/eventEntryGuide";
import { DISCOVERY_NUDGE } from "@shared/discoveryIdentity";
import { weekendWindow } from "./eventzSchedule";
import { DAY_SORT_ORDER } from "@shared/eventWeek";
import { parsePacificDateTime } from "@shared/missedConnections";
import { roomPath } from "@shared/discoveryRooms";
import { builderHref } from "../demo-b/builders";
import type { EventListing } from "@shared/multiDayEvents";
import { DemoBEventCards, EventSpotlight, type EventCardView } from "./DemoBEventCards";
import "./EventzCalendar.css";

export type CalendarItem = {
  event: EventListing; day: string; time: string; start: number; past: boolean; tonight: boolean; live?: boolean;
  key: string; tags: string[]; poster?: string; facts: string; saved: boolean; going: boolean; interested?: boolean;
  minutesLeft?: number;
};
type Item = CalendarItem;
type Props = {
  demoB?: boolean;
  now?: number;
  posters?: boolean;
  schedule?: boolean;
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
// The feed is already public. Keep the age filter visible at phone widths.
const filterTags = DRAWER_TAG_FILTERS.filter(tag => tag.id !== "public" && isEventTypeFilterLabel(tag.label))
  .sort((a,b) => Number(b.id === "21plus") - Number(a.id === "21plus"));
const sorts = [
  ["start_time","Soonest"], ["reverse","Latest"], ["title_az","A–Z"], ["title_za","Z–A"],
  ["venue_az","Venue A–Z"], ["end_time","End time"], ["day_start","Weekday"],
] as const;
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

// Resolve old board links against the same Pacific dates represented on the rail.
function linkedRange(params: URLSearchParams, today: string) {
  const windowKey = params.get("window")?.toUpperCase();
  const range = windowKey && windowKey !== "ALL" ? windowKey : params.get("period")?.toUpperCase();
  const raw = params.get("date") || (range?.startsWith("D:") ? range.slice(2) : "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw) && Number.isFinite(Date.parse(raw)) && dateInfo(raw).key === raw) return raw;
  const weekday = days.findIndex(d => d.toUpperCase() === params.get("day")?.toUpperCase());
  if (weekday >= 0) return dateInfo(today, (weekday - days.indexOf(dateInfo(today).name) + 7) % 7).key;
  if (range === "TODAY") return today;
  if (range === "TOMORROW") return dateInfo(today, 1).key;
  if (range === "TONIGHT") return "Tonight";
  if (range === "WEEKEND" || range === "THIS_WEEKEND") return "This weekend";
  if (range === "THIS_WEEK") return "This week";
  if (range === "NEXT_WEEK") return "Next week";
  if (range === "WEEK") return "Next 7 days";
  if (range === "LATER") return "Later";
  return range && /^\d{4}-(0[1-9]|1[0-2])$/.test(range) ? range : "Coming up";
}

export default function EventzCalendar(props: Props) {
  const search = useSearch();
  const onMap = useContext(EventzMapFilter);
  return <Calendar key={onMap ? mapContentQuery(search) : search} {...props} params={new URLSearchParams(search)} />;
}

function Calendar(props: Props & {params: URLSearchParams}) {
  "use memo";
  const {items, today, onOpen, onSave, saving, signedIn, onSignIn, params} = props;
  const [path, navigate] = useLocation();
  const [mine, setMine] = useState(!!props.schedule);
  const [cardView, setCardView] = useState<EventCardView>(props.schedule ? "Wide" : props.posters ? "Posters" : "Mini");
  const [range, setRange] = useState(() => props.schedule ? "Coming up" : linkedRange(params, today));
  const day = /^\d{4}-\d{2}-\d{2}$/.test(range) ? range : "";
  const [archive, setArchive] = useState(() => !props.schedule && (params.get("past") === "1" || (!!day && day < today)));
  const [query, setQuery] = useState(() => params.get("q") || "");
  const [types, setTypes] = useState(() => readEventTypeFilters(params.get("type") || ""));
  const [tags, setTags] = useState(() => {
    const requested = (params.get("tags") || "").toLowerCase().split(",");
    return DRAWER_TAG_FILTERS.filter(tag => tag.id !== "public" && requested.includes(tag.id)).map(tag => tag.id);
  });
  const [kind, setKind] = useState("");
  const [audience, setAudience] = useState<EventAudience | null>(null);
  const [sort, setSort] = useState(() => sorts.find(([id]) => id === params.get("sort"))?.[0] ?? (archive ? "reverse" : "start_time"));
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
  const rail = useMemo(() => archive ? Array.from({length: 8}, (_, i) => dateInfo(today, i - 7)) : calendar, [archive, today, calendar]);
  useLayoutEffect(() => {
    const node = strip.current;
    const index = rail.findIndex(d => d.key === day);
    const button = node?.children[index] as HTMLElement | undefined;
    if (node && button && (button.offsetLeft < node.scrollLeft || button.offsetLeft + button.offsetWidth > node.scrollLeft + node.clientWidth)) {
      node.scrollLeft = button.offsetLeft;
    }
  }, [day, rail]);
  const sunday = calendar.findIndex(d => d.name === "Sun");
  const friday = Math.max(0, sunday - 2);
  const weekend = weekendWindow(today, props.now ?? 0);
  const filtered = useMemo(() => {
    const matches = props.makeSearch(query.trim());
    return items.filter(row => (!mine || row.saved || row.going || row.interested) &&
      (!types.length || matchesEventTypeFilters(row.event,types)) && eventMatchesTags(row.event,tags) &&
      (!audience || audiencesForEvent(row.event).includes(audience)) &&
      (!kind || row.tags.includes(kind)) && matches(row.event));
  }, [items, mine, kind, query, types, tags, audience, props.makeSearch]);
  const pool = filtered.filter(row => row.past === archive);
  const counts = new Map<string, number>();
  for (const row of pool) counts.set(row.day, (counts.get(row.day) ?? 0) + 1);
  const inRange = (row: Item, range: string) => {
    const date = row.day;
    if (range === "Coming up") return true;
    if (range === "Tonight") return row.tonight;
    if (props.demoB && range === "This weekend") return date >= weekend.first && row.start < weekend.end;
    if (range === "Next week") return date > calendar[sunday].key && date <= calendar[sunday + 7].key;
    if (range === "Next 7 days") return date >= today && date <= calendar[6].key;
    if (range === "Later") return date > calendar[6].key;
    if (/^\d{4}-/.test(range)) return date.startsWith(range);
    return date <= calendar[sunday].key && (range !== "This weekend" || date >= calendar[friday].key);
  };
  const results = pool.filter(row => mine || inRange(row, range));
  const setMapFilter = useContext(EventzMapFilter);
  const mappedIds = results.map(row => row.event.id).sort((a,b) => a-b).join(",");
  useLayoutEffect(() => {
    if (ready) setMapFilter?.(new Set(mappedIds ? mappedIds.split(",") : []));
  }, [mappedIds,ready,setMapFilter]);
  useLayoutEffect(() => () => setMapFilter?.(null), [setMapFilter]);
  results.sort((a,b) => {
    if (sort === "title_az") return a.event.title.localeCompare(b.event.title);
    if (sort === "title_za") return b.event.title.localeCompare(a.event.title);
    if (sort === "venue_az") return (a.event.venueName || "").localeCompare(b.event.venueName || "");
    if (sort === "end_time") return (parsePacificDateTime(a.event.dateEnd) ?? Infinity) - (parsePacificDateTime(b.event.dateEnd) ?? Infinity);
    if (sort === "day_start") return (DAY_SORT_ORDER[a.event.dayOfWeek ?? ""] ?? 99) - (DAY_SORT_ORDER[b.event.dayOfWeek ?? ""] ?? 99) || a.start - b.start;
    return sort === "reverse" ? b.start - a.start : a.start - b.start;
  });
  const past = filtered.filter(row => row.past).sort((a,b) => b.start - a.start);
  const weekendDates = props.demoB && (sunday === 0 || weekend.night)
    ? (weekend.night ? "Sunday night" : "Until Mon 2 AM")
    : calendar[friday].short + " – " + calendar[sunday].short;
  const labels = ["6 PM – 2 AM", weekendDates,
    "Through " + calendar[sunday].short, "All dates"];

  function choose(range: Period) {
    setRange(range); setLimit(10);
    const index = range === "This weekend" && !(props.demoB && weekend.night) ? friday : 0;
    const node = strip.current;
    if (node) node.scrollLeft = (node.children[index] as HTMLElement).offsetLeft;
  }
  function reset(saved = false) {
    if (saved && !signedIn) { onSignIn(); return; }
    if (props.demoB) setCardView(saved ? "Wide" : "Mini");
    setTypes([]); setTags([]); setAudience(null);
    setMine(saved); setArchive(false); setQuery(""); setKind(""); setSort("start_time"); setPastLimit(10); setMonthIndex(0); choose("Coming up");
    const clean = new URLSearchParams(params);
    for (const field of ["date","day","q","window","type","sort","period","tags","past"]) clean.delete(field);
    if (saved) clean.set("view","schedule");
    else if (clean.get("view") === "schedule") clean.delete("view");
    if (clean.toString() !== params.toString()) navigate(path + "?" + clean, {replace:true});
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
      <Link href="/flyer-wall" state={{ flyerFromZaylist: true }}>Flyer Wall</Link><Link href={props.demoB ? roomPath("mizzed") : "/boardz?board=mizzed"}>Mizzed</Link>
    </nav>
    <div className="ez-title">
      <h2>{mine ? "My schedule" : "What’s happening?"}</h2>
      <Link href={props.demoB ? builderHref("eventz") : "/submit"} state={props.demoB ? {builderFromBrowse:true} : undefined}><Plus size={15} aria-hidden />Post event</Link>
    </div>
    <label className="ez-search"><Search size={18} aria-hidden />
      <input type="search" aria-label="Search events or venues" placeholder="Search events or venues"
        value={query} onChange={e => { setQuery(e.currentTarget.value); setLimit(10); }} />
    </label>
    <div className="ez-tools">
      <select value={kind} aria-label="Category" onChange={e => {setKind(e.currentTarget.value); setLimit(10);}}>
        <option value="">All</option>
        {props.categories.map(k => <option key={k}>{k}</option>)}
      </select>
      <select value={sort} aria-label="Sort events" onChange={e => {setSort(e.currentTarget.value as typeof sort); setLimit(10);}}>
        {sorts.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </div>
    <div className="ez-tags" role="group" aria-label="Filter by tag">
      {filterTags.map(({id,label}) => {
        const active = types.includes(label) || tags.includes(id);
        return <EventTypeTag key={id} label={label} interactive active={active} onClick={() => {
          // Either legacy URL format can preselect a chip. One tap clears both.
          if (active) {
            setTypes(types.filter(value => value !== label));
            setTags(tags.filter(value => value !== id));
          } else setTypes([...types, label]);
          setLimit(10); setPastLimit(10);
        }}/>;
      })}
    </div>
    {props.demoB && <div className="ez-tags ez-for" role="group" aria-label="Who the event is for">
      <span>For</span>
      {eventAudiences.map(tag => <button key={tag} type="button" aria-pressed={audience === tag}
        onClick={() => {setAudience(audience === tag ? null : tag); setLimit(10); setPastLimit(10);}}>
        {tag}
      </button>)}
    </div>}
    {props.demoB && !!(audience || kind || tags.length || types.length) &&
      <p className="ez-nudge" role="status">{DISCOVERY_NUDGE}</p>}
    {(query || kind || audience || types.length > 0 || tags.length > 0 || sort !== "start_time" || range !== "Coming up" || archive) &&
      <div className="ez-month">
        <span>{[kind, audience, ...types, ...tags.map(id => id === "21plus" ? "21+" : id.replaceAll("-"," ")),
          day ? dateInfo(day).short : range === "Coming up" ? "" : range].filter(Boolean).join(" · ")}</span>
        <button type="button" style={{flexShrink:0}} onClick={() => reset(mine)}>Reset filters</button>
      </div>}
    {!mine && <>
      <div className="ez-month">{(rail[monthIndex] ?? rail[0]).month}
        <button type="button" aria-pressed={archive} onClick={() => {
          setArchive(!archive); setSort(archive ? "start_time" : "reverse"); setMonthIndex(0); choose("Coming up");
        }}>{archive ? "Upcoming" : "Past 7 days"}</button>
        <button type="button" onClick={() => { choose("Coming up"); setRange(today); }}>Today</button>
      </div>
      <div ref={strip} className="ez-days" role="group" aria-label="Pick a day"
        onScroll={e => {
          const node = e.currentTarget;
          const step = (node.children[1] as HTMLElement).offsetLeft;
          if (step) setMonthIndex(Math.max(0, Math.min(rail.length - 1, Math.round(node.scrollLeft / step))));
        }}>
        {rail.map(d => {
          const count = counts.get(d.key) ?? 0;
          return <button type="button" key={d.key} style={{...weekdayStyle(d.name),"--ez-accent":d.color} as CSSProperties}
            aria-pressed={d.key === day} aria-label={d.name + " " + d.short + ", " + count + (count === 1 ? " event" : " events")}
            onClick={() => {setRange(day === d.key ? "Coming up" : d.key);setLimit(10);}}>
            {d.key === today ? "Today" : d.name}<strong>{d.number}</strong><span aria-hidden>{"•".repeat(Math.min(count,3))}</span>
          </button>;
        })}
      </div>
      {!archive && <div className="ez-periods" role="group" aria-label="When">
        {periods.map(([label,color],i) => <button type="button" key={label}
          aria-pressed={range === label} style={{"--ez-accent":color} as CSSProperties}
          onClick={() => choose(label)}>
          {label}<b>{loading || error ? "…" : pool.filter(row => inRange(row,label)).length}</b>
          <small>{labels[i]}</small>
        </button>)}
      </div>}
    </>}
    {mine && signedIn && <RidePickups/>}
    {mine && !signedIn ? <button type="button" className="ez-more" onClick={onSignIn}>Sign in to see your schedule</button> :
     loading ? <p role="status">Loading events…</p> : error ? <p role="alert">Events couldn’t load.{" "}
      <button type="button" onClick={props.error ? props.retry : props.retrySchedule}>Try again</button></p> : <>
      {props.demoB && !props.posters && !mine && !archive && !query && !kind && !audience && !types.length && !tags.length && range === "Coming up" &&
        <EventSpotlight rows={results.filter(row => row.poster).slice(0,5)} onOpen={onOpen} />}
      <h3 ref={heading} tabIndex={props.posters ? -1 : undefined} aria-live="polite">{mine ? "On your schedule" : archive ? "Last 7 days" : day ? dateInfo(day).short : "Upcoming events"} <span>{results.length}</span></h3>
      {archive && props.demoB && <p className="ezb-archive-note">Post a Mizzed connection up to seven days after an event ends.</p>}
      {!results.length ? <p role="status">{archive ? "No past events match." : mine && !query && !kind && !audience && !types.length && !tags.length ? "No upcoming events saved." : "No upcoming events match."}{" "}
        <button type="button" onClick={() => reset()}>All events</button></p> :
        props.demoB ? <DemoBEventCards rows={results.slice(0,limit)} view={cardView} onView={setCardView} onOpen={onOpen}/> :
        <div className="ez-flyers">{results.slice(0, limit).map(row =>
          <Flyer key={row.key} row={row} open={onOpen} save={onSave} saving={saving} />)}</div>}
      {limit < results.length && <button type="button" className="ez-more" onClick={() => setLimit(limit + 10)}>Load more</button>}
      {!mine && !archive && range === "Coming up" && past.length > 0 &&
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
      <span className="ez-date" style={weekdayStyle(date.name) as CSSProperties}>{date.name} {date.short} · {time}</span>
      <strong>{event.title}</strong><span>{event.venueName}</span>
      <span className="ez-facts">{facts}{going && !past ? " · Going" : ""}</span>
    </button>
    {!past && <button type="button" className="ez-save" disabled={saving} aria-pressed={saved}
      aria-label={(saved ? "Remove private save for " : "Save privately to My Schedule, ") + event.title}
      onClick={() => save(event.id)}><Bookmark fill={saved ? "currentColor" : "none"} size={18} aria-hidden /></button>}
  </article>;
}
