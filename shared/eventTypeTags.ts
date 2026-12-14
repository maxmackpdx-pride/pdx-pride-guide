import type { Event } from "./schema";

/** Canonical filter/display labels - single source of truth */
export const EVENT_TYPE_FILTERS = [
  "SEX POSITIVE",
  "NUDITY OK",
  "FREE",
  "TICKETED",
  "DOOR FEE",
  "21+",
  "ALL AGES",
  "PUBLIC",
  "HOUSE PARTY",
] as const;

export type EventTypeFilterLabel = (typeof EVENT_TYPE_FILTERS)[number];

export interface EventTypeTagColors {
  color: string;
  borderColor: string;
}

export const EVENT_TYPE_TAG_COLORS: Record<EventTypeFilterLabel, EventTypeTagColors> = {
  "SEX POSITIVE": { color: "#FF1FA0", borderColor: "#FF1FA0" },
  "NUDITY OK": { color: "#FF1FA0", borderColor: "#FF1FA0" },
  FREE: { color: "#2BFF00", borderColor: "#2BFF00" },
  TICKETED: { color: "#00FFFF", borderColor: "#00FFFF" },
  "DOOR FEE": { color: "#FF7B00", borderColor: "#FF7B00" },
  "21+": { color: "#D4FF00", borderColor: "#D4FF00" },
  "ALL AGES": { color: "#D4FF00", borderColor: "#D4FF00" },
  PUBLIC: { color: "#888888", borderColor: "#555555" },
  "HOUSE PARTY": { color: "#FF7B00", borderColor: "#FF7B00" },
};

type EventTagSource = Pick<
  Event,
  "admission" | "ageRequirement" | "isPublic" | "isHouseParty" | "isSexPositive" | "nudityOk"
>;

/** Derive which canonical type tags apply to an event */
export function getEventTypeTagsForEvent(event: EventTagSource): EventTypeFilterLabel[] {
  const tags: EventTypeFilterLabel[] = [];

  if (event.admission === "FREE") tags.push("FREE");
  if (event.admission === "TICKETED") tags.push("TICKETED");
  if (event.admission === "DOOR_FEE") tags.push("DOOR FEE");
  if (event.ageRequirement === "21_PLUS") tags.push("21+");
  if (event.ageRequirement === "ALL_AGES") tags.push("ALL AGES");
  // PUBLIC is the default - omit from card/modal chips (filter chip remains).
  if (event.isHouseParty) tags.push("HOUSE PARTY");
  if (event.isSexPositive) tags.push("SEX POSITIVE");
  if (event.nudityOk) tags.push("NUDITY OK");

  return tags;
}

export function isEventTypeFilterLabel(label: string): label is EventTypeFilterLabel {
  return (EVENT_TYPE_FILTERS as readonly string[]).includes(label);
}

/** Display order shared by discovery, submission and editing. Age and admission are separate filters. */
export const SUBMIT_EVENT_TYPE_OPTIONS = [
  { label: "Dance Party", jsonTag: "DANCE_PARTY" },
  { label: "Karaoke", jsonTag: "KARAOKE" },
  { label: "Drag", jsonTag: "DRAG" },
  { label: "Live Stage", jsonTag: "LIVE_STAGE" },
  { label: "Social", jsonTag: "SOCIAL" },
  { label: "Trivia & Games", jsonTag: "TRIVIA_GAMES" },
  { label: "Munches", jsonTag: "MUNCHES" },
  { label: "Support Groups", jsonTag: "SUPPORT_GROUPS" },
  { label: "Health & Services", jsonTag: "HEALTH_SERVICES" },
  { label: "Classes & Workshops", jsonTag: "CLASSES_WORKSHOPS" },
  { label: "Wellness & Fitness", jsonTag: "WELLNESS_FITNESS" },
  { label: "Kink & Play", jsonTag: "KINK" },
  { label: "Leather & Gear", jsonTag: "LEATHER_GEAR" },
  { label: "Arts & Culture", jsonTag: "ARTS_CULTURE" },
  { label: "Markets & Fundraisers", jsonTag: "MARKETS_FUNDRAISERS" },
  { label: "Dance Classes", jsonTag: "DANCE_CLASSES" },
  { label: "Watch Parties", jsonTag: "WATCH_PARTIES" },
  { label: "Dating & Singles", jsonTag: "DATING_SINGLES" },
  { label: "Crafts & Making", jsonTag: "CRAFTS_MAKING" },
  { label: "Food & Meals", jsonTag: "FOOD_MEALS" },
  { label: "Networking & Practical", jsonTag: "NETWORKING_PRACTICAL" },
  { label: "Book Clubs", jsonTag: "BOOK_CLUBS" },
  { label: "Vigils & Memorials", jsonTag: "VIGILS_MEMORIALS" },
  { label: "Outdoors", jsonTag: "OUTDOORS" },
  { label: "Bar Social", jsonTag: "BAR_SOCIAL" },
  { label: "Volunteering & Mutual Aid", jsonTag: "VOLUNTEERING_MUTUAL_AID" },
] as const;

export const EVENT_TYPE_PICKER_LABELS = SUBMIT_EVENT_TYPE_OPTIONS.map(opt => opt.label);

export function submitLabelsToJsonTags(labels: string[]): string[] {
  return labels.map(label => {
    const match = SUBMIT_EVENT_TYPE_OPTIONS.find(opt => opt.label === label);
    return match?.jsonTag ?? label.toUpperCase().replace(/\s+/g, "_");
  });
}

// Read earlier and imported records without rewriting the catalogue.
const JSON_TAG_TO_LABEL = new Map<string, string>([
  ...SUBMIT_EVENT_TYPE_OPTIONS.map(opt => [opt.jsonTag, opt.label] as const),
  ["DANCE", "Dance Party"], ["PARTY", "Dance Party"], ["PERFORMANCE", "Live Stage"],
  ["BRUNCH", "Food & Meals"], ["EDUCATION", "Classes & Workshops"], ["CLASS", "Classes & Workshops"],
  ["TRIVIA", "Trivia & Games"], ["FITNESS", "Wellness & Fitness"], ["FAIR", "Markets & Fundraisers"],
  ["KINK_PLAY", "Kink & Play"],
]);

function normalizeJsonTag(tag: string): string {
  return tag.trim().toUpperCase().replace(/[\s&_-]+/g, "_");
}

/** Map stored event_types JSON value to a submit-form label, if known. */
export function jsonTagToSubmitLabel(tag: string): string | null {
  return JSON_TAG_TO_LABEL.get(normalizeJsonTag(tag)) ?? null;
}

/** Parse event.eventTypes JSON for editing in the tag picker UI. */
export function jsonTagsToSubmitLabels(tags: string[]): string[] {
  const out: string[] = [];
  for (const tag of tags) {
    const label = jsonTagToSubmitLabel(tag);
    if (label && !out.includes(label)) out.push(label);
  }
  return out;
}
