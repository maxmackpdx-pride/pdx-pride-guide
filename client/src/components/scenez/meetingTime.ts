import type { CommunityEvent } from "@shared/community";
import { parsePacificDateTime } from "@shared/missedConnections";
import { activeMeetup } from "./meetingLinks";

const local = "America/Los_Angeles";
const date = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "short",
  day: "numeric",
  timeZone: local,
});
const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: local });

/** A board notice belongs to one specific occurrence, even for a recurring event. */
export function meetingNotice(event: CommunityEvent) {
  const update = event.meetup;
  return update?.eventId === event.id && update.dateStart === event.dateStart ? update : null;
}

export function meetingTime(event: CommunityEvent, now = Date.now()) {
  const start = parsePacificDateTime(event.dateStart);
  const end = parsePacificDateTime(event.dateEnd);
  if (start == null) return null;
  const expires = end != null && end > start ? end : start;
  return {
    day: date.format(start),
    time: clock.format(start),
    live: activeMeetup(event, now),
    ended: now >= expires,
  };
}
