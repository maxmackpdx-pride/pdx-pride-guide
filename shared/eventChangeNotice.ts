import { parsePacificDateTime } from "./missedConnections";

/**
 * Tell people when plans change (Tucker, Dec 14). Only these fields send
 * people to the wrong place or time, so only these offer a notice.
 */
export const EVENT_NOTICE_FIELDS = ["dateStart", "dateEnd", "venueName", "address"] as const;
export type EventNoticeField = (typeof EVENT_NOTICE_FIELDS)[number];
export type EventPlanChange = { field: EventNoticeField; label: string; before: string; after: string };
export type EventChangeNoticeOffer = { key: string; going: number; changes: EventPlanChange[] };

const LABELS: Record<EventNoticeField, string> = {
  dateStart: "Starts", dateEnd: "Ends", venueName: "Venue", address: "Address",
};
const WHEN = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});

function shown(field: EventNoticeField, value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
  if (!raw) return "Not listed";
  if (field === "dateStart" || field === "dateEnd") {
    const ms = parsePacificDateTime(raw);
    return ms == null ? raw : WHEN.format(new Date(ms));
  }
  return raw;
}

/** Real changes only, shown the way people read them, before and after. */
export function eventPlanChanges(before: Partial<Record<EventNoticeField, unknown>>, after: Partial<Record<EventNoticeField, unknown>>): EventPlanChange[] {
  const changes: EventPlanChange[] = [];
  for (const field of EVENT_NOTICE_FIELDS) {
    const was = shown(field, before[field]);
    const now = shown(field, after[field]);
    if (was !== now) changes.push({ field, label: LABELS[field], before: was, after: now });
  }
  return changes;
}

/** The same change (same before and after) always has the same key, so it is sent once. */
export function eventChangeKey(eventId: number, changes: EventPlanChange[]): string {
  const text = eventId + "|" + changes.map(c => `${c.field}:${c.before}>${c.after}`).join("|");
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  return "chg-" + hash.toString(36) + "-" + text.length.toString(36);
}

export function eventChangeNoticeBody(title: string, changes: EventPlanChange[]): string {
  const lines = changes.map(c => `${c.label}: was ${c.before}, now ${c.after}.`);
  return `Plans changed for ${title}.\n${lines.join("\n")}\nOpen the event for the latest details.`;
}

export function eventCancelNoticeBody(title: string, when: string | null, venue: string | null, reason?: string | null): string {
  const where = [when ? shown("dateStart", when) : "", venue?.trim() || ""].filter(Boolean).join(" at ");
  const note = reason?.trim() ? `\nFrom the host: ${reason.trim()}` : "";
  return `${title}${where ? ` (${where})` : ""} is cancelled. Your RSVP is closed, nothing else to do.${note}`;
}
