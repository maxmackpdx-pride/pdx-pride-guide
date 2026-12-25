/** V9 plans are private. Group attendance never changes event RSVP or admission. */
export type PlanFriend = { id: number; name: string };
export type PlanShow = {
  id: number;
  title: string;
  venue: string;
  startsAt: number;
  day: string;
  poster: string | null;
};

export type FriendPlan = {
  id: string;
  name: string;
  city: string;
  startsAt: number;
  creator: PlanFriend;
  invited: boolean;
  members: (PlanFriend & {
    status: "invited" | "joined" | "declined";
    attendance: "confirmed" | "maybe" | null;
  })[];
  privateStops: { at: number; label: "Private stop" }[];
  /** Retain the edit token when a listing leaves the public directory. */
  dinnerRevision?: number;
  dinner?: {
    placeId: number;
    name: string;
    startsAt: number;
    partySize: number;
    revision: number;
    notifyFailed: boolean;
  } | null;
  poll: {
    closesAt: number;
    closed: boolean;
    revision: number;
    choices: { eventId: number; show: PlanShow | null; votes: number | null }[];
    myVote: number | null;
    /** Personal travel for this pick only. Never a field on the public member list. */
    myArrival?: "open" | "own" | "ride" | null;
    pick: number | null;
    previousPick?: number | null;
    confirmedBy: number | null;
    needsAnswer: boolean;
  } | null;
};

export const friendPlansPath = "/api/friend-plans";
