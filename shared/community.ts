export const COMMUNITY_RULES = [
  "Treat people with respect and follow the Community Standards.",
  "Keep posts relevant to this community.",
  "No harassment, hate, spam, or non-consensual content.",
] as const;

export type CommunityVisibility = "public" | "discoverable" | "private";
export type CommunityMembershipPolicy = "open" | "request" | "invite";
export type CommunityRole = "member" | "moderator" | "owner";

export type CommunitySummary = {
  id: string;
  slug: string;
  name: string;
  description: string;
  imageUrl: string | null;
  neighborhood: string | null;
  visibility: CommunityVisibility;
  membershipPolicy: CommunityMembershipPolicy;
  memberCount: number;
  viewerRole: CommunityRole | null;
  viewerMembershipStatus: "active" | "pending" | "left" | "removed" | "rejected" | null;
  viewerFollowing: boolean;
  canManage: boolean;
  sourcePlaceId: number | null;
  sceneCategory?: "club" | "party-collective" | "organization" | null;
  nextEvent?: CommunityEvent | null;
  chat?: {mode:'off'|'news'|'chat';canJoin:boolean;joined:boolean;muted:boolean;unreadCount:number;canPost:boolean};
  isClaimable: boolean;
  hasPendingClaim: boolean;
};

export type CommunityPost = {
  meetup?: CommunityMeetup | null;
  id: number;
  title: string;
  body: string;
  mediaUrl: string | null;
  score: number;
  viewerVote: -1 | 0 | 1;
  createdAt: string;
  updatedAt: string | null;
  canEdit: boolean;
  canModerate: boolean;
  author: {
    id: number;
    username: string;
    displayName: string | null;
    photoUrl: string | null;
  };
};

export type CommunityDetail = CommunitySummary & {
  rules: string[];
  moderators: Array<{ id: number; username: string; displayName: string | null; role: CommunityRole }>;
  posts: Array<CommunityPost & { replies: CommunityPost[] }>;
  events: { upcoming: CommunityEvent[]; past: CommunityEvent[] };
  related: Array<{ type: "event" | "sellz" | "gig" | "place" | "guide"; relationshipType: string; id: string | number; name: string; meta: string | null; url: string }>;
};

export type CommunityMeetup = {
  postId: number;
  eventId: number;
  dateStart: string;
  meetingPoint: string;
  arrivalCue: string;
  authorName: string;
  updatedAt: string;
};

export type CommunityEvent = {
  meetup?: CommunityMeetup | null;
  canUpdateMeetup?: boolean;
  id: number;
  title: string;
  dateStart: string;
  dateEnd: string;
  venueName: string;
  posterImageUrl: string | null;
  url: string;
};

export function communitySlug(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "community";
}
