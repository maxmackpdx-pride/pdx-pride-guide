import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearch } from "wouter";
import { useAuth } from "@/context/AuthContext";
import AuthModal from "@/components/AuthModal";
import { useSavedEvents } from "@/hooks/useSavedEvents";
import { useEventRsvp } from "@/hooks/useEventRsvp";
import { useHearts } from "@/hooks/useHearts";
import { apiRequest } from "@/lib/queryClient";
import { listingPosterUrl } from "@/lib/dsEvent";
import { eventAge, eventPrice } from "@/lib/eventFacts";
import { eventTimeLabel } from "@/lib/eventDisplay";
import { isEventTonight } from "@shared/eventsTonight";
import { EVENT_TYPE_FILTERS, EVENT_TYPE_PICKER_LABELS, getEventTypeTagsForEvent, jsonTagsToSubmitLabels } from "@shared/eventTypeTags";
import { createEventSearch } from "@shared/eventSearch";
import { listingKey, type EventListing } from "@shared/multiDayEvents";
import { getMissedConnectionWindow, isEventSchedulePast, pacificCalendarDate, pacificTodayDate, parsePacificDateTime } from "@shared/missedConnections";
import { hasPublicEventFlags } from "@shared/publicEventVisibility";
import EventzCalendar from "./EventzCalendar";
import { DemoBEventDetail } from "./DemoBEventCards";

const Expanded = lazy(() => import("./EventzExpanded"));

const categories = Array.from(new Set<string>([...EVENT_TYPE_PICKER_LABELS, ...EVENT_TYPE_FILTERS]));

function tags(raw: string) {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? jsonTagsToSubmitLabels(parsed.map(String)) : [];
  } catch { return []; }
}

/** Keep the calendar mounted while reading a listing so Back restores the exact filters and scroll position. */
function DiscoveryCalendar(props: ComponentProps<typeof EventzCalendar>) {
  "use memo";
  const hearts = useHearts();
  const interested = new Set((hearts.data ?? []).filter(h => h.kind === "event").map(h => h.ref));
  const items = props.items.map(row => ({...row, interested: interested.has(String(row.event.id))}));
  const [trail, setTrail] = useState<string[]>([]);
  const key = trail.at(-1);
  const selected = items.find(row => row.key === key);
  const related = selected ? items.filter(row => !row.past && row.event.id !== selected.event.id && !trail.includes(row.key))
    .sort((a,b) => Number(b.event.venueName === selected.event.venueName) - Number(a.event.venueName === selected.event.venueName)
      || Math.abs(a.start - selected.start) - Math.abs(b.start - selected.start)).slice(0,4) : [];
  const origin = useRef<{button: HTMLButtonElement; scroll: HTMLElement | null; top: number} | null>(null);
  const open = (event: EventListing, button?: HTMLButtonElement) => {
    if (button) {
      const scroll = button.closest<HTMLElement>(".mobile-home__body");
      origin.current = {button, scroll, top: scroll?.scrollTop ?? 0};
    }
    setTrail([listingKey(event)]);
  };
  const reading = !!selected;
  useLayoutEffect(() => {
    const previous = origin.current;
    if (reading || !previous) return;
    if (previous.scroll) previous.scroll.scrollTop = previous.top;
    (previous.button.isConnected ? previous.button : previous.scroll)?.focus({preventScroll:true});
    origin.current = null;
  }, [reading]);
  return <>
    <div hidden={reading}>
      <EventzCalendar {...props} demoB items={items} onOpen={open}
        scheduleLoading={props.scheduleLoading || hearts.isLoading}
        scheduleError={props.scheduleError || hearts.isError}
        retrySchedule={() => { props.retrySchedule(); void hearts.refetch(); }} />
    </div>
    {selected && <DemoBEventDetail key={selected.key} row={selected} related={related} onTools={props.onOpen} onChat={props.onChat}
      onRelated={event => setTrail(previous => [...previous,listingKey(event)])}
      onBack={() => setTrail(previous => previous.slice(0,-1))} />}
  </>;
}

export default function GuestEventzDrawer({demoB = false}: {demoB?: boolean} = {}) {
  "use memo";
  const { user } = useAuth();
  const saved = useSavedEvents();
  const going = useEventRsvp();
  const [selected, setSelected] = useState<EventListing | null>(null);
  const [chat, setChat] = useState(false);
  const search = useSearch();
  const posters = demoB && new URLSearchParams(search).get("view") === "posters";
  const [visit, setVisit] = useState(0);
  // A second ticket tap is a fresh visit, even when Wouter's URL is unchanged.
  useEffect(() => {
    if (!posters) return;
    const revisit = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.get("drawer") === "eventz" && params.get("view") === "posters" && !params.has("builder")) {
        setVisit(n => n + 1);
      }
    };
    window.addEventListener("pushState", revisit);
    return () => window.removeEventListener("pushState", revisit);
  }, [posters]);
  const [auth, setAuth] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  // Share the public catalogue cache and visibility rules with the flyer wall.
  const feed = useQuery<EventListing[]>({
    queryKey: ["/api/events", "public-browse"],
    queryFn: () => apiRequest("GET", "/api/events?visibility=public").then(r => r.json()),
    select: rows => rows.filter(hasPublicEventFlags),
    staleTime: 60_000,
    refetchOnMount: "always",
  });

  const items = useMemo(() => (feed.data ?? []).flatMap(event => {
    const day = pacificCalendarDate(event.dateStart);
    const start = parsePacificDateTime(event.dateStart);
    if (!day || start == null) return [];
    const past = isEventSchedulePast(event.dateStart, event.dateEnd, now);
    const window = past && demoB ? getMissedConnectionWindow(event.dateStart,event.dateEnd,now) : null;
    if (past && (demoB ? !window?.canPost : start < now - 7 * 86400000)) return [];
    return [{
      minutesLeft: window ? Math.ceil((window.closesAt - now) / 60000) : undefined,
      event, day, start, past, key: listingKey(event), time: eventTimeLabel(event.dateStart),
      tonight: isEventTonight(event, now),
      tags: [...tags(event.eventTypes), ...getEventTypeTagsForEvent(event)], poster: listingPosterUrl(event),
      facts: eventPrice(event.admission) + " · " + eventAge(event.ageRequirement),
      saved: saved.savedIds.has(event.id), going: going.myEventIds.has(event.id),
    }];
  }), [feed.data, now, saved.savedIds, going.myEventIds, demoB]);

  const Calendar = demoB ? DiscoveryCalendar : EventzCalendar;
  return <>
    <Calendar key={posters ? "posters-" + visit : "discover"} posters={posters} items={items} categories={categories} today={pacificTodayDate(now)} makeSearch={createEventSearch}
      onChat={event => {setChat(true); setSelected(event);}}
      signedIn={!!user} onSignIn={() => setAuth(true)} onOpen={setSelected}
      loading={feed.isLoading} error={feed.isError} retry={() => void feed.refetch()}
      scheduleLoading={going.loading || saved.loading} scheduleError={going.error || saved.error}
      retrySchedule={() => { void saved.retry(); void going.retry(); }}
      saving={saved.pending || saved.loading}
      onSave={id => user ? saved.toggleSave(id) : setAuth(true)} />
    {auth && <AuthModal onClose={() => setAuth(false)} />}
    {selected && <Suspense fallback={<p role="status">Opening event…</p>}>
      <Expanded key={selected.id} event={selected} openChat={chat} onClose={() => {setChat(false); setSelected(null);}}
        onOpenEvent={event => {setChat(false); setSelected(event);}} onEventUpdated={setSelected} documentMeta={false} />
    </Suspense>}
  </>;
}
