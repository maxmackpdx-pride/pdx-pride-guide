import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/queryClient";
import { pacificCalendarDate } from "@shared/missedConnections";
import type { CommunityMeetup } from "@shared/community";
import { sceneLink } from "./meetingLinks";
import "./ScenezV9.css";

type EventKey = { id: number; dateStart: string };
type Host = { slug: string; name: string; meetup?: CommunityMeetup | null };

// Only the public host relationship in the server response may supply an arrival cue.
export function EventMeetupNotice({ event, host }: { event: EventKey; host?: Host | null }) {
  const notice = host?.meetup;
  if (!host || !notice || notice.eventId !== event.id || notice.dateStart !== event.dateStart) return null;
  return <section className="sc-event-meet" aria-label="Club meeting point">
    <strong>{notice.meetingPoint}</strong>
    <p>{notice.arrivalCue}</p>
    <Link href={sceneLink(host.slug, event)} state={{ fromDrawer: true }}>Meet {host.name}</Link>
  </section>;
}

export function EventMeetup({ event }: { event: EventKey }) {
  const { user } = useAuth();
  const date = pacificCalendarDate(event.dateStart);
  const detail = useQuery<{ hostGroup?: Host | null }>({
    queryKey: ["/api/events", event.id, "detail", user?.id, date],
    queryFn: () => apiRequest("GET", `/api/events/${event.id}/detail?date=${encodeURIComponent(date ?? "")}`).then(r => r.json()),
    enabled: !!date && event.id > 0, refetchOnMount: "always", retry: false,
  });
  if (!detail.isSuccess || !detail.isFetchedAfterMount) return null;
  return <EventMeetupNotice event={event} host={detail.data?.hostGroup} />;
}
