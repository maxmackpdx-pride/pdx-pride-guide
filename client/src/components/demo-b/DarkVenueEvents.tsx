import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, MapPin } from "lucide-react";
import { Link } from "wouter";
import { canSharePublicEvent } from "@shared/publicEventVisibility";
import { isDarkVenueListing } from "@shared/eventEntryGuide";
import { eventPath } from "@shared/eventSlug";
import { listingKey, type EventListing } from "@shared/multiDayEvents";
import { apiRequest } from "@/lib/queryClient";
import { eventDateLabel, eventTimeLabel } from "@/lib/eventDisplay";
import { calendarTiming } from "@/components/events/eventzSchedule";

// Only mounted after ZayDark's account and age gate. This is the same
// approved Eventz catalogue, never the private party guest list.
export default function DarkVenueEvents() {
  const [limit, setLimit] = useState(4);
  const feed = useQuery<EventListing[]>({
    queryKey:["/api/events","public-browse"],
    queryFn:() => apiRequest("GET","/api/events?visibility=public").then(res => res.json()),
    staleTime:60_000, refetchInterval:60_000,
  });
  if (feed.isError) return <button type="button" className="bn-btn" onClick={() => void feed.refetch()}>Retry venue events</button>;
  const now = Date.now();
  const rows = (feed.data ?? []).flatMap(event => {
    if (!isDarkVenueListing(event) || !canSharePublicEvent(event)) return [];
    const timing = calendarTiming(event, now);
    return timing && !timing.past ? [{event, ...timing}] : [];
  }).sort((a,b) => a.start-b.start);
  if (!rows.length) return null;
  return <section aria-label="ZayDark venue events">
    <h3>Public venue events</h3>
    {rows.slice(0,limit).map(({event,day}) =>
      <Link key={listingKey(event)} className="bn-row" state={{eventFromBrowse:true}}
        href={eventPath(event.id,event.title,event.dayOfWeek,day)}>
        <MapPin aria-hidden/><span>{event.title}<small>{event.venueName} · {eventDateLabel(event.dateStart)} · {eventTimeLabel(event.dateStart)}</small></span>
        <ChevronRight aria-hidden/>
      </Link>)}
    {rows.length > limit && <button type="button" className="bn-btn" onClick={() => setLimit(limit + 8)}>More venue events</button>}
  </section>;
}
