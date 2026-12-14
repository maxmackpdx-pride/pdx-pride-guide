/** Events allow up to three hosts (matches MAX_EVENT_HOSTS in server/storage.ts). */
export const MAX_EVENT_HOSTS = 3;

/**
 * Cohost invites live in one Inbox thread per event per recipient, so the Inbox
 * can show Accept and Decline on the exact invite: cohost-invite-<eventId>-u<userId>.
 */
export function cohostInviteThreadId(eventId: number, userId: number): string {
  return `cohost-invite-${eventId}-u${userId}`;
}

export function parseCohostInviteThread(threadId?: string | null): { eventId: number; userId: number } | null {
  const match = /^cohost-invite-(\d+)-u(\d+)$/.exec(String(threadId || ""));
  return match ? { eventId: Number(match[1]), userId: Number(match[2]) } : null;
}
