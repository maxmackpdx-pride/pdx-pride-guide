export const postStatuses = ["Needs attention", "Drafts", "Scheduled", "Live", "Archived"] as const;
export type PostStatus = typeof postStatuses[number];

export function postStatus(status?: string): PostStatus | undefined {
  switch (status?.toUpperCase()) {
    case "DRAFT": return "Drafts";
    case "SCHEDULED": return "Scheduled";
    case "ACTIVE": case "LIVE": case "OPEN": case "RESERVED": return "Live";
    case "CLOSED": case "FILLED": case "EXPIRED": case "REMOVED": case "ARCHIVED":
    case "SOLD": case "GIVEN": case "COMPLETED": case "CANCELLED": return "Archived";
    case "REJECTED": case "DECLINED": case "HIDDEN": case "PAUSED":
    case "NEEDS_CHANGES": case "NEEDS_ATTENTION": return "Needs attention";
    // Pending review, approved submissions, and absent data do not prove publication.
    default: return undefined;
  }
}
