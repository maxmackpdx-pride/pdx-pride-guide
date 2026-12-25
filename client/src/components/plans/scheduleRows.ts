import { resolveEventPosterUrl } from "@shared/eventPoster";
import { eventPath } from "@shared/eventSlug";
import type { FriendPlan } from "@shared/friendPlans";
import type { RidePickup } from "@shared/ridePickups";
import { pacificTodayDate, parsePacificDateTime } from "@shared/missedConnections";

type ScheduleEvent = {
  event: {
    id: number;
    title: string;
    dateStart: string;
    venueName: string;
    posterImageUrl?: string | null;
    dayOfWeek: string | null;
  };
  occurrenceDate?: string;
};
type ScheduleRow = {
  at: number;
  label: string;
  href?: string;
  ride?: "pickup" | "reminder";
  flyer?: { src: string | null; day: string | null };
};
const wallTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Los_Angeles",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// Shift calendar labels, never add 24 hours to a Pacific appointment.
export function shiftDay(day: string, offset: number): string {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function scheduleRows(
  day: string,
  plans: FriendPlan[],
  pickups: RidePickup[],
  events: ScheduleEvent[],
  beach: ScheduleRow[] = [],
) {
  const today = (at: number) => pacificTodayDate(at) === day;
  const rows: ScheduleRow[] = beach.filter((entry) => today(entry.at));
  const openPlans: { id: string; name: string }[] = [];
  const seen = new Set<number>();
  const times = new Set<number>();

  function addShow(
    id: number,
    title: string,
    venue: string,
    at: number,
    weekday: string | null,
    poster?: string | null,
  ) {
    if (!today(at) || seen.has(id)) return;
    seen.add(id);
    rows.push({
      at,
      label: venue ? title + " at " + venue : title,
      href: eventPath(id, title, weekday, day),
      flyer: { src: resolveEventPosterUrl(id, poster, weekday), day: weekday },
    });
  }

  for (const plan of plans) {
    if (plan.invited) continue;
    const poll = plan.poll;
    const pick = poll?.choices.find((c) => c.eventId === poll.pick)?.show;
    if (today(plan.startsAt)) {
      openPlans.push({ id: plan.id, name: plan.name });
      if (plan.startsAt !== pick?.startsAt && plan.startsAt !== plan.dinner?.startsAt)
        rows.push({ at: plan.startsAt, label: plan.name });
    }
    if (plan.dinner && today(plan.dinner.startsAt)) {
      rows.push({ at: plan.dinner.startsAt, label: "Dinner at " + plan.dinner.name });
    }
    if (pick) addShow(pick.id, pick.title, pick.venue, pick.startsAt, pick.day, pick.poster);
    for (const { at } of plan.privateStops) {
      if (today(at)) times.add(at);
    }
  }
  // D5. Never forward a source record, contributor, place, title or deep link.
  for (const at of times) rows.push({ at, label: "Private stop" });

  for (const seat of pickups) {
    // Only committed times. An unanswered or declined proposal changes neither row.
    if (!seat.driver && today(seat.reminderAt))
      rows.push({ at: seat.reminderAt, ride: "reminder", label: "Pickup reminder" });
    if (today(seat.pickupAt)) {
      rows.push({
        at: seat.pickupAt,
        ride: "pickup",
        label: (seat.driver ? "Pick up " : "Pickup with ") + seat.peer,
      });
    }
  }
  for (const { event, occurrenceDate } of events) {
    if (occurrenceDate && occurrenceDate !== day) continue;
    const start = parsePacificDateTime(event.dateStart);
    if (start == null) continue;
    const at =
      occurrenceDate && !today(start) ? parsePacificDateTime(day + "T" + wallTime.format(start)) : start;
    if (at != null)
      addShow(event.id, event.title, event.venueName, at, event.dayOfWeek, event.posterImageUrl);
  }
  return { rows: rows.sort((a, b) => a.at - b.at), openPlans };
}
