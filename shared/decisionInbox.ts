/**
 * Every decision reaches the Inbox (Tucker, Dec 14). Anything waiting on
 * someone's yes or no lands in that person's Inbox, from the shared Zaylist
 * sender, so a request never shows the other person's public profile.
 *
 * The thread id carries the room or ride it is about, so the Inbox and the
 * push can open the exact place without a schema change:
 *   decision-<kind>-<roomId>-u<recipientId>
 * One thread per room per person keeps repeat notices together.
 */
export const DECISION_CONTEXTS = [
  "GROUP_PLAN", // invitation, vote or attendance prompt
  "AFTERZ_REQUEST", // host: someone asked for a spot
  "AFTERZ_STATUS", // guest: requested, waitlisted, accepted, declined
  "ZAYDARK_INVITE", // invitee: a private night invite or cohost invite
  "ZAYDARK_REQUEST", // host: an invitee asked for a spot
  "ZAYDARK_STATUS", // guest: approved or waitlisted
  "RIDE_SEAT_REQUEST", // driver: a rider asked for a seat
  "RIDE_SEAT_STATUS", // rider: accepted or declined
] as const;
export type DecisionContext = (typeof DECISION_CONTEXTS)[number];

export type DecisionKind = "plan" | "afterz" | "afterzdark" | "zaydark" | "ride";

export function isDecisionContext(value?: string | null): value is DecisionContext {
  return (DECISION_CONTEXTS as readonly string[]).includes(String(value || "").toUpperCase());
}

export function decisionThreadId(kind: DecisionKind, roomId: string | number, recipientId: number): string {
  return `decision-${kind}-${String(roomId).replace(/[^A-Za-z0-9_:-]/g, "")}-u${recipientId}`;
}

export function parseDecisionThread(threadId?: string | null): { kind: DecisionKind; roomId: string } | null {
  const match = /^decision-(afterzdark|afterz|zaydark|ride|plan)-(.+)-u\d+$/.exec(String(threadId || ""));
  return match ? { kind: match[1] as DecisionKind, roomId: match[2] } : null;
}

/**
 * Where the Inbox item and its push open. Ride ids carry "eventId:occurrence".
 * Returns null for anything that isn't a decision thread.
 */
export function decisionHref(threadId?: string | null): string | null {
  const parsed = parseDecisionThread(threadId);
  if (!parsed) return null;
  const id = encodeURIComponent(parsed.roomId);
  if (parsed.kind === "plan") return "/b?drawer=hub&plan=" + id;
  if (parsed.kind === "afterz") return "/map?mode=afterz&gathering=" + id;
  if (parsed.kind === "afterzdark") return "/b?drawer=zaydark";
  if (parsed.kind === "zaydark") return "/b?drawer=zaydark&night=" + id;
  const [eventId, date] = parsed.roomId.split(":");
  if (!/^\d+$/.test(eventId)) return null;
  return "/events/" + eventId + "?" + (date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? "date=" + date + "&" : "") + "night=rides";
}

export function decisionActionLabel(contextType?: string | null): string {
  const ctx = String(contextType || "").toUpperCase();
  if (ctx === "AFTERZ_REQUEST" || ctx === "ZAYDARK_REQUEST") return "Review requests";
  if (ctx === "GROUP_PLAN") return "Open plan";
  if (ctx === "ZAYDARK_INVITE") return "Open invitation";
  if (ctx === "RIDE_SEAT_REQUEST") return "Review seat requests";
  if (ctx === "RIDE_SEAT_STATUS") return "Open your ride";
  return "Open";
}
