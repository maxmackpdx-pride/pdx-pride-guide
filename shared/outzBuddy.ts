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
