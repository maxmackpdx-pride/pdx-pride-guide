/** The limit includes accepted hosts and pending invitations. */
export const MAX_EVENT_HOSTS = 3;

export function cohostInviteThreadId(eventId: number, userId: number): string {
  return `cohost-invite-${eventId}-u${userId}`;
}

/** Cohost invitations have one Inbox thread per event and recipient. */
export function parseCohostInviteThread(threadId?: string | null): { eventId: number; userId: number } | null {
  const match = /^cohost-invite-([1-9]\d*)-u([1-9]\d*)$/.exec(threadId ?? "");
  if (!match || match[0] !== threadId) return null;
  const eventId = Number(match[1]);
  const userId = Number(match[2]);
  return Number.isSafeInteger(eventId) && Number.isSafeInteger(userId) ? { eventId, userId } : null;
}

export function eventCohostInvitesPath(eventId: number): string {
  return `/api/hub/workspace/events/${eventId}/cohost-invites`;
}
