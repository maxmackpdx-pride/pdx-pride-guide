import type { FriendPlan } from "@shared/friendPlans";
import type { RidePickup } from "@shared/ridePickups";
import type { WorkItem } from "@shared/workInbox";
import type { Gathering } from "@/components/afterz/AfterzInvitations";

export type InboxLane = "answer" | "asks" | "messages";
type Decision =
  | { kind: "work"; item: WorkItem }
  | { kind: "plan"; item: FriendPlan }
  | { kind: "pickup"; item: RidePickup }
  | { kind: "invite"; item: Gathering };

// These projections are already scoped to the viewer. A notification is only a
// pointer. Its read state cannot add, complete or resurrect a decision.
export function decisionLanes(
  viewer: number, work: WorkItem[], plans: FriendPlan[], pickups: RidePickup[], gatherings: Gathering[], now: number,
) {
  const answer: Decision[] = [], asks: Decision[] = [];
  for (const item of work) {
    (item.lane === "answer" ? answer : asks).push({kind:"work",item});
  }
  for (const item of pickups) {
    if (item.proposedAt) (item.driver ? asks : answer).push({kind:"pickup",item});
  }
  for (const item of plans) {
    const {poll} = item;
    if (item.invited || poll?.needsAnswer || (poll && !poll.closed && !poll.pick && !poll.myVote)) {
      answer.push({kind:"plan",item});
    }
    // Creators may also have a personal vote due. Keep their outgoing poll
    // visible separately, even after a pick, while the plan is current.
    if (!item.invited && ((item.creator.id === viewer && (item.startsAt > now || (poll && !poll.pick))) ||
        (poll?.myVote && !poll.pick))) asks.push({kind:"plan",item});
  }
  for (const item of gatherings) {
    if (item.closesAt <= now) continue;
    if ((item.role === "guest" && !item.reminded) ||
        (item.role === "accepted" && item.plan && !item.attendanceConfirmed)) {
      answer.push({kind:"invite",item});
    } else if (item.role === "pending" || item.role === "waitlisted") {
      asks.push({kind:"invite",item});
    }
  }
  return { answer, asks };
}
