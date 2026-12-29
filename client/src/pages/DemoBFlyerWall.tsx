import FlyerConnections, {useFlyerConnections} from "@/components/events/FlyerConnections";
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { EventFrontHeart } from "@/components/events/EventParticipation";
import { usePageSeo } from "@/hooks/usePageSeo";
import { apiRequest } from "@/lib/queryClient";
import type { GigPost } from "@/pages/PrideWork";
import { toBoardPosts } from "@/lib/allBoards";
import { listingPosterUrl } from "@/lib/dsEvent";
import { builderHref } from "@shared/discoveryRooms";
import { createEventSearch } from "@shared/eventSearch";
import { eventPath } from "@shared/eventSlug";
import { listingKey, type EventListing } from "@shared/multiDayEvents";
import { isEventSchedulePast, pacificCalendarDate, parsePacificDateTime } from "@shared/missedConnections";
import { hasPublicEventFlags } from "@shared/publicEventVisibility";
import "./DemoBFlyerWall.css";

const PAGE_SIZE = 24;
const dateFilters = ["All dates", "Today", "This weekend", "Next 7 days"] as const;
const tags = ["Sex positive", "Nudity OK", "Free", "Ticketed", "Door fee", "21+", "All ages", "Public", "House party"];
const pacific = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric",
  hour: "numeric", minute: "2-digit",
});
const flagDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", weekday: "short",
});
const paints = ["#f78328", "#b31c34", "#3d9bff", "#f1c447", "#3ddc74", "#6937a8"];

function Sheet({ item, index, posts }: { item: EventListing; index: number; posts?: ReturnType<typeof useFlyerConnections>["data"] }) {
  const src = listingPosterUrl(item);
  // Store measurements against the actual URL: a refreshed listing can replace
  // its poster without inheriting a previous flyer’s error or aspect ratio.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [measurement, setMeasurement] = useState<{url: string; aspect: number} | null>(null);
  const date = parsePacificDateTime(item.dateStart);
  const art = Boolean(src && src !== failedUrl);
  const aspect = art && measurement && measurement.url === src ? measurement.aspect : undefined;
  const wide = aspect !== undefined && aspect > 1;
  const paint = /^#[\da-f]{6}$/i.test(item.accentColor || "") ? item.accentColor : paints[index % paints.length];
  const href = eventPath(item.id, item.title, item.dayOfWeek, pacificCalendarDate(item.dateStart));
  return <article className={`dbfw-sheet${wide ? " dbfw-sheet--wide" : ""}`} data-event-id={item.id}
    style={{ "--dbfw-paper": paint, "--dbfw-aspect": aspect } as CSSProperties}>
    <Link className="dbfw-art" href={href} state={{ eventFromBrowse: true, returnToFlyers:true }} aria-label={["Open " + item.title, date != null && pacific.format(date), item.venueName].filter(Boolean).join(", ")}>
      <span className="dbfw-print">
        {art && src ? <img key={src} src={src} alt="" loading={index < 6 ? "eager" : "lazy"} decoding="async"
          onLoad={event => {
            const {naturalWidth, naturalHeight} = event.currentTarget;
            if (naturalWidth > 0 && naturalHeight > 0) {
              setMeasurement({url: src, aspect: naturalWidth / naturalHeight});
            }
          }}
          onError={() => setFailedUrl(src)} /> : <strong>{item.title}</strong>}
      </span>
      <span className="dbfw-caption">
        {art && <strong>{item.title}</strong>}
        {date != null && <time dateTime={item.dateStart ?? undefined}>{pacific.format(date)}</time>}
        <span>{item.venueName}</span>
      </span>
    </Link>
    {posts && <FlyerConnections event={item} posts={posts}/>}
    <EventFrontHeart listing={item} className="dbfw-heart" />
  </article>;
}

export default function DemoBFlyerWall() {
  const search = useSearch();
  return <Wall key={search} search={search} />;
}

function Wall({ search }: { search: string }) {
  const [, navigate] = useLocation();
  const params = new URLSearchParams(search);
  const archived = params.get("past") === "1";
  const notes=useFlyerConnections(archived);
  const scroller = useRef<HTMLDivElement>(null);
  const [visit] = useState(() => window.history.state?.flyerView);
  const [limit, setLimit] = useState<number>(visit?.limit ?? PAGE_SIZE);
  const [dateFilter, setDateFilter] = useState<typeof dateFilters[number]>(visit?.dateFilter ?? (params.has("q") ? "All dates":"Next 7 days"));
  const [tag, setTag] = useState<string>(visit?.tag ?? "");
  const now = Date.now();
  const { data, isPending, isError, refetch } = useQuery<EventListing[]>({
    queryKey: ["/api/events", "public-browse"],
    queryFn: () => apiRequest("GET", "/api/events?visibility=public").then(res => res.json()),
    staleTime: 60_000,
  });
  const gigs = useQuery<GigPost[]>({
    queryKey: ["/api/gigs"],
    queryFn: () => apiRequest("GET", "/api/gigs").then(res => res.json()),
    enabled: !archived,
  });
  usePageSeo("Flyer Wall | Zaylist", "Flip through Portland’s event flyers, straight from the wall.");
  const matchText = params.get("q") || "";
  const sort = params.get("sort");
  const events = useMemo(() => {
    const current = Date.now();
    const searchMatches = createEventSearch(matchText);
    const start = (event: EventListing) => parsePacificDateTime(event.dateStart) ?? 0;
    const publicEvents = (data || []).filter(hasPublicEventFlags);
    const posterBySeries = new Map<string, string>();
    const series = (event: EventListing) => (event.title + "|" + (event.venueName || "")).toLowerCase().trim();
    for (const event of publicEvents) {
      const poster = listingPosterUrl(event);
      if (poster && !posterBySeries.has(series(event))) posterBySeries.set(series(event), poster);
    }
    return publicEvents.filter(event => searchMatches(event) && (archived
      ? isEventSchedulePast(event.dateStart, event.dateEnd, current) && start(event) >= current - 7 * 86_400_000
      : !isEventSchedulePast(event.dateStart, event.dateEnd, current)
    )).sort((a, b) => sort === "title_az" ? a.title.localeCompare(b.title)
      : sort === "title_za" ? b.title.localeCompare(a.title)
      : archived ? start(b) - start(a) : start(a) - start(b))
      .map(event => {
        const borrowed = posterBySeries.get(series(event));
        return !listingPosterUrl(event) && borrowed ? { ...event, posterImageUrl: borrowed } : event;
      });
  }, [data, archived, matchText, sort]);

  const today = pacificCalendarDate(new Date(now).toISOString());
  const dateIndex = (day: string | null) => day ? Date.parse(day + "T00:00:00Z") / 86_400_000 : NaN;
  const todayIndex = dateIndex(today);
  const weekday = new Date(todayIndex * 86_400_000).getUTCDay();
  const saturday = todayIndex + (weekday === 0 ? -1 : 6 - weekday);
  function matchesDate(value?: string | null) {
    if (dateFilter === "All dates") return true;
    const day = dateIndex(pacificCalendarDate(value));
    if (dateFilter === "Next 7 days") return day >= todayIndex && day < todayIndex + 7;
    return dateFilter === "Today" ? day === todayIndex : day === saturday || day === saturday + 1;
  }
  const visible = events.filter(event => {
    if (!archived && !matchesDate(event.dateStart)) return false;
    if (!tag || archived) return true;
    const values = [
      event.admission?.replaceAll("_", " "), event.ageRequirement === "21_PLUS" ? "21+" : event.ageRequirement?.replaceAll("_", " "),
      event.isPublic && "PUBLIC", event.isHouseParty && "HOUSE PARTY",
      event.isSexPositive && "SEX POSITIVE", event.nudityOk && "NUDITY OK",
    ];
    return values.includes(tag.toUpperCase());
  });
  const jobs = !archived && !tag && gigs.data ? toBoardPosts("gigz", gigs.data.filter(gig => matchesDate(gig.gigDate))) : [];

  // Save only the wall's position on its own history entry. A fresh ticket
  // tap starts at the first row, even if another wall is in browser history.
  function rememberWall() {
    const flyerView = { limit, dateFilter, tag, top: scroller.current?.scrollTop ?? 0 };
    window.history.replaceState({ ...window.history.state, flyerView }, "");
  }
  useLayoutEffect(() => {
    if (!isPending && visit && scroller.current) scroller.current.scrollTop = visit.top;
  }, [isPending, visit]);

  function viewPast(past: boolean) {
    if (!past && window.history.state?.pileFromWall) return window.history.back();
    const next = new URLSearchParams(search);
    if (past) next.set("past", "1"); else next.delete("past");
    rememberWall();
    navigate("/flyer-wall" + (next.size ? "?" + next.toString() : ""),
      { state: { flyerFromZaylist: true, pileFromWall: past } });
    window.scrollTo(0, 0);
  }

  // Group only adjacent occurrences. An explicit title sort must never be
  // reordered, and neither gigs nor creation shortcuts belong under an event date.
  const groups: {day: string | null; offset: number; events: EventListing[]}[] = [];
  for (const [index, event] of visible.slice(0, limit).entries()) {
    const day = pacificCalendarDate(event.dateStart);
    const last = groups.at(-1);
    if (last && last.day === day) last.events.push(event);
    else groups.push({ day, offset: index, events: [event] });
  }
  const showActions = !archived && !isPending && !isError;
  const shownJobs = jobs.slice(0, Math.ceil(limit / 6));
  const cards: React.ReactNode[] = [];
  let nextGig = 0;
  function addExtras(until: number, withActions: boolean) {
    const posts = shownJobs.slice(nextGig, until);
    nextGig += posts.length;
    if (!posts.length && !withActions) return;
    cards.push(<div className="dbfw-extras" key={"extras-" + cards.length}>
      {posts.map(gig => <Link key={gig.key} className="dbfw-gig" href={`/boardz?board=gigz&post=${gig.id}`}
        state={{ fromDrawer: true }} aria-label={"Open gig: " + gig.title}>
        <img src="/brand/family/gigz.svg" alt="Gigz" />
        <strong>{gig.title}</strong><small>{gig.value || gig.area}</small>
      </Link>)}
      {withActions && <>
        <Link href={builderHref("eventz")} state={{ builderFromBrowse: true }} className="dbfw-slot"
          aria-label="Submit an event"><span aria-hidden="true">+</span>Post your event</Link>
        <Link href={builderHref("gigz")} state={{ builderFromBrowse: true }} className="dbfw-slot">
          <span aria-hidden="true">+</span>Post a gig</Link>
      </>}
    </div>);
  }
  const colors = ["var(--neon-green)", "var(--neon-orange)", "var(--neon-cyan)"];
  const days = new Map<string | null, string>();
  for (const [index, group] of groups.entries()) {
    const {day, events, offset} = group;
    if (!days.has(day)) days.set(day, colors[days.size % colors.length]);
    const start = parsePacificDateTime(events[0].dateStart);
    const label = start == null || !day ? "Date TBD" : flagDate.format(start) + " " + Number(day.slice(-2));
    cards.push(<section className="dbfw-day" key={listingKey(events[0])}
      style={{ "--dbfw-flag": days.get(day) } as CSSProperties} aria-label={day || "Date to be announced"}>
      <h2 className="dbfw-flag"><time dateTime={day ?? undefined}>{label}</time></h2>
      <div className="dbfw-posters">{events.map((item,i) =>
        <Sheet key={listingKey(item)} item={item} index={offset+i} posts={archived && !notes.isError ? notes.data : undefined} />)}</div>
    </section>);
    addExtras(Math.ceil((offset + events.length) / 6), index === 0 && showActions);
  }
  addExtras(shownJobs.length, !groups.length && showActions);

  return <section className="dbfw" aria-label="Flyer Wall">
    <div className="dbfw-scroll" ref={scroller} data-no-pull-to-refresh
      onClickCapture={e => { if ((e.target as Element).closest(".dbfw-art,.dbfw-slot,.dbfw-gig,.dbfw-mizzed")) rememberWall(); }}>
      <div className="dbfw-title">
        <h1>{archived ? "The Pile" : "Flyer Wall"}</h1>
        <span>Portland / {archived ? "Past 7 days" : dateFilter}</span>
      </div>
      {!archived && <header className="dbfw-edition">
        {!isPending && !isError && <span>{visible.length} events · {jobs.length} gigs</span>}
        <details>
          <summary>Filters{dateFilter !== "Next 7 days" || tag ? " •" : ""}</summary>
          <div className="dbfw-filters">
            <div role="group" aria-label="Flyer dates">
              {dateFilters.map(value => <button key={value} type="button" aria-pressed={value === dateFilter}
                onClick={() => { setDateFilter(value); setLimit(PAGE_SIZE); }}>{value}</button>)}
            </div>
            <label>Event type <select value={tag} onChange={e => { setTag(e.target.value); setLimit(PAGE_SIZE); }}>
              <option value="">All types</option>{tags.map(value => <option key={value}>{value}</option>)}
            </select></label>
          </div>
        </details>
      </header>}
      {isPending && <p className="dbfw-status" role="status">Loading the wall…</p>}
      {isError && <p className="dbfw-status" role="alert">Flyers couldn’t load. <button onClick={() => void refetch()}>Retry</button></p>}
      {!archived && gigs.isError && <p role="alert">Gigs couldn’t load. <button onClick={() => void gigs.refetch()}>Retry</button></p>}
      {!isPending && !isError && !visible.length && !jobs.length && <p className="dbfw-status">{archived ? "No pulled flyers from the last seven days." : "No postings match these filters."}</p>}
      {archived && notes.isError && <p role="alert">Mizzed posts unavailable. <button type="button" onClick={()=>void notes.refetch()}>Retry</button></p>}
      <div className="dbfw-grid" aria-label="Flyers">{cards}</div>
      <div className="dbfw-actions">
        {!isPending && !isError && (limit < visible.length || Math.ceil(limit / 6) < jobs.length) &&
          <button type="button" onClick={() => setLimit(n => n + 12)}>Load more</button>}
        {!archived && <Link className="dbfw-mizzed" href="/b?drawer=mizzed" state={{ fromDrawer: true }}>Mizzed Connections ↗</Link>}
        {!archived && !isPending && !isError && <button className="dbfw-pile" type="button" onClick={() => viewPast(true)}>The Pile · Past 7 Days</button>}
        {archived && <button type="button" onClick={() => viewPast(false)}>Back to the wall</button>}
      </div>
    </div>
    <div className="dbfw-actions dbfw-return">
      <Link href="/b?drawer=eventz" className="dbfw-back" onClick={event => {
        if (window.history.state?.flyerFromZaylist) { event.preventDefault(); window.history.back(); }
      }}>Back</Link>
    </div>
  </section>;
}
