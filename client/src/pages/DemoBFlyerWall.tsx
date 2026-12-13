import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import BoardPushPin from "@/components/board/BoardPushPin";
import "@/components/board/punk/push-pins.css";
import { EventFrontHeart } from "@/components/events/EventParticipation";
import { usePageSeo } from "@/hooks/usePageSeo";
import { apiRequest } from "@/lib/queryClient";
import { listingPosterUrl } from "@/lib/dsEvent";
import { builderHref } from "@shared/discoveryRooms";
import { createEventSearch } from "@shared/eventSearch";
import { eventPath } from "@shared/eventSlug";
import { listingKey, type EventListing } from "@shared/multiDayEvents";
import { isEventSchedulePast, pacificCalendarDate, parsePacificDateTime } from "@shared/missedConnections";
import { hasPublicEventFlags } from "@shared/publicEventVisibility";
import "./DemoBFlyerWall.css";

const PulledFlyerArchive = lazy(() => import("@/components/events/FlyerBoard"));
const PAGE_SIZE = 24;
const paints = ["#f78328", "#b31c34", "#3d9bff", "#f1c447", "#3ddc74", "#6937a8"];
const angles = [-1.2, 0.9, -0.4, 1.15, -0.8, 0.45];
const posterRatios = new Map<string, number>();

function Sheet({ item, index }: { item: EventListing; index: number }) {
  const src = listingPosterUrl(item);
  const [failed, setFailed] = useState(false);
  const [ratio, setRatio] = useState(() => src ? posterRatios.get(src) : undefined);
  const date = parsePacificDateTime(item.dateStart);
  const printedDate = date == null ? "" : new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit",
  }).format(date);
  const art = src && !failed;
  const pinned = index % 3 === 2;
  const paint = /^#[\da-f]{6}$/i.test(item.accentColor || "") ? item.accentColor : paints[index % paints.length];
  const href = eventPath(item.id, item.title, item.dayOfWeek, pacificCalendarDate(item.dateStart));
  return <article className="dbfw-sheet" data-event-id={item.id} data-landscape={ratio !== undefined && ratio >= 1.18}
    style={{ "--dbfw-paper": paint, "--dbfw-angle": angles[index % angles.length] + "deg",
      ...(art && ratio ? { aspectRatio: ratio } : {}) } as CSSProperties}>
    <Link className="dbfw-art" href={href} state={{ eventFromBrowse: true }} aria-label={"Open " + item.title}>
      {art ? <img src={src} alt="" loading={index < 8 ? "eager" : "lazy"} decoding="async"
        onError={() => setFailed(true)}
        onLoad={({ currentTarget: img }) => {
          if (!img.naturalHeight) return;
          const next = img.naturalWidth / img.naturalHeight;
          posterRatios.set(src, next);
          setRatio(next);
        }}/> : <span className="dbfw-fallback">
        <strong>{item.title}</strong>
        {printedDate && <span>{printedDate}</span>}
        {item.venueName && <span>{item.venueName}</span>}
      </span>}
    </Link>
    {pinned ? <BoardPushPin postKey={listingKey(item)} /> : <span className="dbfw-tape" aria-hidden="true" />}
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
  const scroller = useRef<HTMLDivElement>(null);
  const [visit] = useState(() => window.history.state?.flyerView);
  const [limit, setLimit] = useState<number>(visit?.limit ?? PAGE_SIZE);
  const [archiveQuery, setArchiveQuery] = useState(() => params.get("q") || "");
  const [archivePeriod, setArchivePeriod] = useState("all");
  const [archiveTags, setArchiveTags] = useState(new Set<string>());
  const now = Date.now();
  const { data, isPending, isError, refetch } = useQuery<EventListing[]>({
    queryKey: ["/api/events", "public-browse"],
    queryFn: () => apiRequest("GET", "/api/events?visibility=public").then(res => res.json()),
    staleTime: 60_000,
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

  // Save only the wall's position on its own history entry. A fresh ticket
  // tap starts at the first row, even if another wall is in browser history.
  function rememberWall() {
    const flyerView = { limit, top: scroller.current?.scrollTop ?? 0 };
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

  const sheets = events.slice(0, limit);
  const slots = new Set([1, 5, 6]);
  const slotCount = archived || isPending || isError ? 0 : sheets.length >= 6 ? slots.size : 1;
  let index = 0;
  return <section className="dbfw boardz-punk-scope" aria-label="Flyer Wall">
    <h1 className="sr-only">Flyer Wall</h1>
    <div className="dbfw-scroll" ref={scroller} data-no-pull-to-refresh
      onClickCapture={e => { if ((e.target as Element).closest(".dbfw-art,.dbfw-slot")) rememberWall(); }}>
      {isPending && <p className="dbfw-status" role="status">Loading flyers…</p>}
      {isError && <p className="dbfw-status" role="alert">Flyers couldn’t load. <button onClick={() => void refetch()}>Retry</button></p>}
      {!isPending && !isError && !events.length && <p className="dbfw-status">{archived ? "No pulled flyers from the last seven days." : "No upcoming flyers yet."}</p>}
      {archived && !isPending && !isError && <Suspense fallback={<p role="status">Opening the pile…</p>}>
        <PulledFlyerArchive events={[]} pastEvents={events} pastView now={now}
          onEnterPast={() => viewPast(true)} onExitPast={() => viewPast(false)}
          onOpen={item => {
            rememberWall();
            navigate(eventPath(item.id, item.title, item.dayOfWeek, pacificCalendarDate(item.dateStart)),
              { state: { eventFromBrowse: true } });
          }}
          query={archiveQuery} setQuery={setArchiveQuery} fday={archivePeriod} setFday={setArchivePeriod}
          tags={archiveTags} setTags={setArchiveTags}
          onClear={() => { setArchiveQuery(""); setArchivePeriod("all"); setArchiveTags(new Set()); }}/>
      </Suspense>}
      {!archived && <div className="dbfw-grid" aria-label="Event flyers">
        {Array.from({ length: sheets.length + slotCount }, (_, cell) => {
          if ((!archived && slots.has(cell) && (slotCount === 3 || cell === 1)) || !sheets[index]) {
            return <Link key={"submit-" + cell} href={builderHref("eventz")} state={{ builderFromBrowse: true }}
              className="dbfw-slot" aria-label="Submit an event"><span className="dbfw-tape" aria-hidden="true"/></Link>;
          }
          const item = sheets[index++];
          return <Sheet key={listingKey(item)} item={item} index={cell} />;
        })}
      </div>}
      <div className="dbfw-actions">
        {!archived && !isPending && !isError && limit < events.length && <button type="button" onClick={() => setLimit(n => n + 12)}>Load more</button>}
        {!archived && !isPending && !isError && <button className="dbfw-pile" type="button" onClick={() => viewPast(true)}>
          <span aria-hidden="true"><i/><i/><i/></span>The Pile · Past 7 Days
        </button>}
      </div>
    </div>
    <div className="dbfw-actions dbfw-return">
      <Link href="/b?drawer=eventz" className="dbfw-back" onClick={event => {
        if (window.history.state?.flyerFromZaylist) { event.preventDefault(); window.history.back(); }
      }}>Back</Link>
    </div>
  </section>;
}
