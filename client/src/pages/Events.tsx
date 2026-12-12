import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Search } from "lucide-react";
import { createEventSearch } from "@shared/eventSearch";
import { eventPath } from "@shared/eventSlug";
import { isEventSchedulePast, pacificCalendarDate, parsePacificDateTime } from "@shared/missedConnections";
import type { EventListing } from "@shared/multiDayEvents";
import { hasPublicEventFlags } from "@shared/publicEventVisibility";
import { shareCardUrl } from "@shared/shareCards";
import BrowseStatus from "@/components/BrowseStatus";
import RoomBackground from "@/components/RoomBackground";
import EventsRailSkeleton from "@/components/events/EventsRailSkeleton";
import FlyerBoard from "../components/events/FlyerBoard";
import { usePageSeo } from "@/hooks/usePageSeo";
import { listingPosterUrl } from "@/lib/dsEvent";
import { apiRequest } from "@/lib/queryClient";
import "./Events.css";

const publicRows = (rows: EventListing[]) => rows.filter(hasPublicEventFlags);
const seriesKey = (e: EventListing) =>
  `${(e.title || "").trim().toLowerCase()}|${(e.venueName || "").trim().toLowerCase()}`;

// The visual board has its own route. Event details live in the Eventz drawer.
export default function FlyerWall() {
  const [, navigate] = useLocation();
  const params = new URLSearchParams(useSearch());
  const pastView = params.get("past") === "1";
  const sort = params.get("sort");
  const [query, setQuery] = useState(() => params.get("q") || "");
  const [period, setPeriod] = useState(() => params.get("period") || "all");
  const [tags, setTags] = useState(() => new Set((params.get("tags") || "").split(",").filter(Boolean)));
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  usePageSeo("Flyer Wall | Zaylist", "Flip through Portland event flyers and see what's happening now, this weekend and beyond.", {
    url: "https://www.zaylist.com/flyer-wall", image: shareCardUrl("events"), imageAlt: "Zaylist Flyer Wall",
  });

  const { data: events, isLoading, isError, refetch } = useQuery<EventListing[]>({
    queryKey: ["/api/events", "public-browse"],
    queryFn: () => apiRequest("GET", "/api/events?visibility=public").then(r => r.json()),
    select: publicRows,
    staleTime: 60_000,
    refetchOnMount: "always",
  });

  const { upcoming, past } = useMemo(() => {
    // Borrow artwork within a recurring series, never its dates or event ID.
    const posters = new Map<string, string>();
    for (const event of events || []) {
      const poster = listingPosterUrl(event);
      if (poster && !posters.has(seriesKey(event))) posters.set(seriesKey(event), poster);
    }
    const matches = createEventSearch(query.trim());
    const upcoming: EventListing[] = [], past: EventListing[] = [];
    for (const event of events || []) {
      if (!matches(event)) continue;
      const fill = !listingPosterUrl(event) && posters.get(seriesKey(event));
      const pool = isEventSchedulePast(event.dateStart, event.dateEnd, now) ? past : upcoming;
      pool.push(fill ? { ...event, posterImageUrl: fill } : event);
    }
    upcoming.sort((a, b) => {
      if (sort === "title_za") return b.title.localeCompare(a.title);
      if (sort === "title_az") return a.title.localeCompare(b.title);
      if (sort === "venue_az") return (a.venueName || "").localeCompare(b.venueName || "");
      return (parsePacificDateTime(a.dateStart) ?? 0) - (parsePacificDateTime(b.dateStart) ?? 0);
    });
    return { upcoming, past };
  }, [events, now, query, sort]);

  const boardEvents = pastView ? past : upcoming;
  const boardJsonLd = useMemo(() => ({
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: boardEvents.slice(0, 100).map((e, i) => ({
      "@type": "ListItem",
      position: i + 1,
      item: {
        "@type": "Event",
        name: e.title,
        startDate: e.dateStart,
        ...(e.dateEnd ? { endDate: e.dateEnd } : {}),
        eventStatus: "https://schema.org/EventScheduled",
        location: { "@type": "Place", name: e.venueName, ...(e.address ? { address: e.address } : {}) },
        ...(e.posterImageUrl ? { image: e.posterImageUrl.startsWith("http") ? e.posterImageUrl : `https://www.zaylist.com${e.posterImageUrl}` } : {}),
        ...(e.admission === "FREE" ? { isAccessibleForFree: true } : {}),
        url: `https://www.zaylist.com${eventPath(e.id, e.title, e.dayOfWeek, pacificCalendarDate(e.dateStart))}`,
      },
    })),
  }), [boardEvents]);

  // Only write wall state when leaving the board. A keystroke should never
  // navigate or change the URL of an event that just opened.
  function rememberWall(pastMode: boolean) {
    if (query.trim()) params.set("q", query.trim()); else params.delete("q");
    if (pastMode) params.set("past", "1"); else params.delete("past");
    if (period === "all") params.delete("period");
    if (!tags.size) params.delete("tags");
    navigate("/flyer-wall" + (params.size ? "?" + params.toString() : ""),
      { replace: true, state: window.history.state });
  }
  function openFlyer(e: EventListing) {
    rememberWall(pastView);
    navigate(eventPath(e.id, e.title, e.dayOfWeek, pacificCalendarDate(e.dateStart)),
      { state: { eventFromBrowse: true } });
  }

  return (
    <div className="zine-page events-page board-page board-page--makeover room-shader-page flyer-wall">
      <RoomBackground room="eventz" />
      <header className="flyer-wall__head">
        <h1>Flyer Wall</h1>
        <Link href="/b?drawer=eventz"><CalendarDays size={18} aria-hidden="true" />Eventz calendar</Link>
        <label>
          <Search size={18} aria-hidden="true" />
          <input type="search" aria-label="Search flyers" placeholder="Search flyers" value={query}
            onChange={event => setQuery(event.target.value)} />
        </label>
      </header>
      <section className="events-board-feed board-active-feed diag" aria-label="Event flyers">
        <div className="board-active-feed__inner">
          <link rel="alternate" type="application/json" href="/api/events" title="Zaylist events" />
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(boardJsonLd).replace(/</g,"\\u003c") }} />
          <div className="board-active-feed__body">
            {isLoading ? <EventsRailSkeleton /> : isError ? (
              <BrowseStatus error title="Flyers couldn’t load" description="Try loading the wall again." onAction={() => void refetch()} />
            ) : (
              <FlyerBoard events={upcoming} pastEvents={past} pastView={pastView}
                query={query} setQuery={setQuery} fday={period} setFday={setPeriod}
                tags={tags} setTags={setTags} onClear={() => setQuery("")}
                onEnterPast={() => rememberWall(true)} onExitPast={() => rememberWall(false)}
                onOpen={openFlyer} now={now} />
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
