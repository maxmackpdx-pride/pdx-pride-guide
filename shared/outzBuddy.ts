export const BUDDY_KINDS = ["LOOKING_FOR_COMPANY", "HIKE_BUDDY", "CAMP_BUDDY"];
export const BUDDY_PREFERENCES = ["Nude-friendly", "Either way", "Keep it clothed"] as const;
export type BuddyPreference = (typeof BUDDY_PREFERENCES)[number];

export function isBuddyPreference(value: unknown): value is BuddyPreference {
  return BUDDY_PREFERENCES.some(preference => preference === value);
}

/** Omission preserves older clients. Only a Buddy author can explicitly clear a choice. */
export function validBuddyPreference(kind: string | undefined, value: unknown) {
  return value === undefined || (!!kind && BUDDY_KINDS.includes(kind) && (value === null || isBuddyPreference(value)));
}

export type DestinationCounts = {
  placeId: string;
  buddy: number;
  carpool: number;
  mizzed: number;
  total: number;
  preferences?: Partial<Record<BuddyPreference, number>>;
};

export type OutzCounts = { items: DestinationCounts[]; saved: Record<string, number> };

export const TRAIL_GOALS = {
  Pace: ["Easy pace", "Steady pace", "Fast pace"],
  Distance: ["Under 3 mi", "3–6 mi", "Over 6 mi"],
  Company: ["Social", "Quiet", "Either vibe"],
} as const;
export type BuddyPlan = { whoFor: string; goals: string[] };

export function validBuddyPlan(kind: string|undefined, plan: unknown): boolean {
  if (plan === undefined) return true;
  if (!kind || !BUDDY_KINDS.includes(kind)) return false;
  if (plan === null) return true;
  if (!plan || typeof plan !== "object" || Array.isArray(plan) ||
      Object.keys(plan).some(key => key !== "whoFor" && key !== "goals")) return false;
  const {whoFor,goals} = plan as BuddyPlan;
  if (typeof whoFor !== "string" || whoFor.length > 100 || /[<>\r\n]/.test(whoFor) ||
      !Array.isArray(goals) || goals.length > 3) return false;
  // One selection per group. A duplicate or unknown tag must not pass as a goal.
  return Object.values(TRAIL_GOALS).filter(group =>
    group.some(tag => goals.includes(tag))).length === goals.length;
}

export function buddyPlanLabel(plan?: BuddyPlan|null) {
  return plan ? [plan.whoFor, ...plan.goals].filter(Boolean).join(" · ") : "";
}
