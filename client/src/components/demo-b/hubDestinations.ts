import { eventPath } from "@shared/eventSlug";

type TeamAccess = { canManageTeam: boolean; canManageList: boolean };

// Workspace contains only current team members, including staff who can scan
// but cannot manage the team or edit guest lists.
export function assignmentTool(event: TeamAccess) {
  return event.canManageTeam || event.canManageList ? "team" : "door";
}

// Resolve only against the member's current assignments. A stale or malformed
// bookmark must never select someone else's event or the first assignment.
export function workAssignment<T extends { id: number }>(events: T[], raw: string | null): T | undefined {
  if (raw === null) return events[0];
  return events.find(event => String(event.id) === raw);
}

export function profileEventHref(events: { id: number; title: string }[], id: number) {
  const event = events.find(item => item.id === id);
  return event && eventPath(event.id, event.title);
}
