import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import AuthModal from "@/components/AuthModal";
import { useSavedEvents } from "@/hooks/useSavedEvents";
import { useEventRsvp } from "@/hooks/useEventRsvp";
import { apiRequest } from "@/lib/queryClient";
import { listingPosterUrl } from "@/lib/dsEvent";
import { eventAge, eventPrice } from "@/lib/eventFacts";
import { eventTimeLabel } from "@/lib/eventDisplay";
import { isEventTonight } from "@shared/eventsTonight";
import { EVENT_TYPE_FILTERS, EVENT_TYPE_PICKER_LABELS, getEventTypeTagsForEvent, jsonTagsToSubmitLabels } from "@shared/eventTypeTags";
import { createEventSearch } from "@shared/eventSearch";
import { listingKey, type EventListing } from "@shared/multiDayEvents";
import { isEventSchedulePast, pacificCalendarDate, pacificTodayDate, parsePacificDateTime } from "@shared/missedConnections";
import { hasPublicEventFlags } from "@shared/publicEventVisibility";
import EventzCalendar from "./EventzCalendar";

const Expanded = lazy(() => import("./EventzExpanded"));

const categories = Array.from(new Set<string>([...EVENT_TYPE_PICKER_LABELS, ...EVENT_TYPE_FILTERS]));

function tags(raw: string) {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? jsonTagsToSubmitLabels(parsed.map(String)) : [];
  } catch { return []; }
}

export default function GuestEventzDrawer() {
  const { user } = useAuth();
  const saved = useSavedEvents();
  const going = useEventRsvp();
  const [selected, setSelected] = useState<EventListing | null>(null);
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
    if (past && start < now - 7 * 86400000) return [];
    return [{
      event, day, start, past, key: listingKey(event), time: eventTimeLabel(event.dateStart),
      tonight: isEventTonight(event, now),
      tags: [...tags(event.eventTypes), ...getEventTypeTagsForEvent(event)], poster: listingPosterUrl(event),
      facts: eventPrice(event.admission) + " · " + eventAge(event.ageRequirement),
      saved: saved.savedIds.has(event.id), going: going.myEventIds.has(event.id),
    }];
  }), [feed.data, now, saved.savedIds, going.myEventIds]);

  return <>
    <EventzCalendar items={items} categories={categories} today={pacificTodayDate(now)} makeSearch={createEventSearch}
      signedIn={!!user} onSignIn={() => setAuth(true)} onOpen={setSelected}
      loading={feed.isLoading} error={feed.isError} retry={() => void feed.refetch()}
      scheduleLoading={going.loading || saved.loading} scheduleError={going.error || saved.error}
      retrySchedule={() => { void saved.retry(); void going.retry(); }}
      saving={saved.pending || saved.loading}
      onSave={id => user ? saved.toggleSave(id) : setAuth(true)} />
    {auth && <AuthModal onClose={() => setAuth(false)} />}
    {selected && <Suspense fallback={<p role="status">Opening event…</p>}>
      <Expanded key={selected.id} event={selected} onClose={() => setSelected(null)}
        onOpenEvent={setSelected} onEventUpdated={setSelected} documentMeta={false} />
    </Suspense>}
  </>;
}
