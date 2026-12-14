import { isEventSchedulePast, pacificCalendarDate, pacificTodayDate, parsePacificDateTime } from "@shared/missedConnections";
import type { CalendarItem } from "./EventzCalendar";

/** One rule for Upcoming, Spotlight and Last 7 days (Dec 14): an event leaves the
 * upcoming lists once it ends. An explicit end wins, overnight included. With no
 * end, a timed event gets a fair estimate (four hours), and a date-only listing
 * (midnight start) runs to Pacific midnight. Chat and Mizzed use their own clocks. */
export const ESTIMATED_RUN_MS = 4 * 60 * 60 * 1000;
export function calendarTiming(event: { dateStart: string; dateEnd?: string | null }, now: number) {
  const day = pacificCalendarDate(event.dateStart);
  const start = parsePacificDateTime(event.dateStart);
  if (!day || start == null) return null;
  const end = parsePacificDateTime(event.dateEnd);
  const dateOnly = !/T\d\d:\d\d/.test(event.dateStart) || /T00:00(:00)?/.test(event.dateStart);
  const past = end != null
    ? isEventSchedulePast(event.dateStart, event.dateEnd, now)
    : dateOnly ? day < pacificTodayDate(now) : now >= start + ESTIMATED_RUN_MS;
  const live = !past && now >= start;
  return { day, start, past, live };
}

/** The seven Pacific dates scope only the suggestions on a detail card.
 * Arithmetic on ISO day labels avoids counting 24-hour spans across DST. */
export function relatedEvents(items: CalendarItem[], selected: CalendarItem, today: string, trail: string[] = []) {
  const nextWeek = new Date(today + "T00:00:00Z");
  nextWeek.setUTCDate(nextWeek.getUTCDate() + 7);
  const until = nextWeek.toISOString().slice(0, 10);
  return items.filter(row => !row.past && row.day >= today && row.day < until &&
      row.event.id !== selected.event.id && !trail.includes(row.key))
    .sort((a,b) => Number(b.event.venueName === selected.event.venueName) - Number(a.event.venueName === selected.event.venueName)
      || Math.abs(a.start - selected.start) - Math.abs(b.start - selected.start)).slice(0,4);
}

/** The Sunday-night window uses the same 2 AM Pacific boundary as Tonight.
 * A Sunday label must never read "Dec 13 to Dec 13". */
export function weekendWindow(today: string, now: number) {
  const friday = new Date(today + "T12:00:00Z");
  const earlyMonday = friday.getUTCDay() === 1 && now >= parsePacificDateTime(today+"T00:00")! &&
    now < parsePacificDateTime(today+"T02:00")!;
  friday.setUTCDate(friday.getUTCDate() + (earlyMonday ? -1 : (7 - friday.getUTCDay()) % 7) - 2);
  const first = friday.toISOString().slice(0,10);
  friday.setUTCDate(friday.getUTCDate()+2);
  const sunday = friday.toISOString().slice(0,10);
  friday.setUTCDate(friday.getUTCDate()+1);
  const monday = friday.toISOString().slice(0,10);
  const end = parsePacificDateTime(monday+"T02:00")!;
  return { first, sunday, end, night: earlyMonday || today === sunday && now >= parsePacificDateTime(sunday+"T18:00")! };
}
