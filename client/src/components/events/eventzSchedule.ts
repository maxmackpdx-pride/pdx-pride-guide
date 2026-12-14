import { isEventSchedulePast, pacificCalendarDate, pacificTodayDate, parsePacificDateTime } from "@shared/missedConnections";
import type { CalendarItem } from "./EventzCalendar";

/** Only the discovery calendar retires an unknown end at Pacific midnight.
 * An explicit overnight end still wins. Chat and Mizzed use their own clocks. */
export function calendarTiming(event: { dateStart: string; dateEnd?: string | null }, now: number) {
  const day = pacificCalendarDate(event.dateStart);
  const start = parsePacificDateTime(event.dateStart);
  if (!day || start == null) return null;
  const past = parsePacificDateTime(event.dateEnd) == null
    ? day < pacificTodayDate(now)
    : isEventSchedulePast(event.dateStart, event.dateEnd, now);
  return { day, start, past };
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
