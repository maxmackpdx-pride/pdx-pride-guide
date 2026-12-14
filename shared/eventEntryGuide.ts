import { z } from "zod";

// These describe the event, never an attendee. Age, admission, ticket links,
// sex-positive and nudity flags keep their existing typed fields.
export const eventAudiences = [
  "All genders", "Trans-centered", "Women", "Women and nonbinary", "Men’s night", "QTBIPOC", "Queer and questioning",
] as const;
export const doorTags = [
  "ID at the door", "Cash only", "Membership required", "Orientation", "Coat check", "Lockers",
  "Sober-friendly", "Step-free entry", "Accessible restroom",
] as const;
export const dressTags = ["Dress code", "Gear", "Leather", "Underwear", "Clothing optional", "Nudity required"] as const;
export const houseTags = [
  "Play space", "Social only", "Consent policy", "Safer-sex supplies", "No phones", "No photos", "Photo area only",
] as const;
const choices = [...eventAudiences, ...doorTags, ...dressTags, ...houseTags] as const;
export const guidanceLimit = 700;
export const eventEntryGuideSchema = z.object({
  showOnZayDark: z.boolean(),
  tags: z.array(z.enum(choices)).max(choices.length).refine(tags => new Set(tags).size === tags.length),
  notes: z.string().trim().max(guidanceLimit),
}).strict();
export type EventEntryGuide = z.infer<typeof eventEntryGuideSchema>;
export function blankGuide(showOnZayDark = false): EventEntryGuide {
  return { showOnZayDark, tags: [], notes: "" };
}

const exclusive = [["Play space", "Social only"], ["No photos", "Photo area only"], ["Clothing optional", "Nudity required"]] as const;
export function toggleEntryTag(tags: EventEntryGuide["tags"], tag: EventEntryGuide["tags"][number]) {
  if (tags.includes(tag)) return tags.filter(item => item !== tag);
  const pair = exclusive.find(([a,b]) => tag === a || tag === b);
  return [...tags.filter(item => !pair || item !== pair[0] && item !== pair[1]), tag];
}

type EntryFields = {
  isPublic?: boolean | number; isPrivate?: boolean | number; isHouseParty?: boolean | number;
  ageRequirement?: string; entryGuide?: EventEntryGuide | null;
};
export function isDarkVenueListing(event: EntryFields) {
  return event.entryGuide?.showOnZayDark === true && !!event.isPublic && !event.isPrivate && !event.isHouseParty &&
    (event.ageRequirement === "18_PLUS" || event.ageRequirement === "21_PLUS");
}
export function entryGuideError(event: EntryFields) {
  const guide = event.entryGuide;
  if (!guide) return;
  if (guide.showOnZayDark && !isDarkVenueListing(event)) {
    return "To list on ZayDark, choose a public venue event and confirm 18+ or 21+.";
  }
  if (exclusive.some(([a,b]) => guide.tags.includes(a) && guide.tags.includes(b))) {
    return "Choose one option for each conflicting door policy.";
  }
}

export type EventAudience = typeof eventAudiences[number];
const legacyAudiences = new Map<string,EventAudience>([
  ["ALL_GENDER","All genders"], ["ALL_GENDERS","All genders"], ["TRANS","Trans-centered"],
  ["TRANS_CENTERED","Trans-centered"], ["QTBIPOC","QTBIPOC"], ["WOMEN","Women"],
  ["WOMEN_AND_NONBINARY","Women and nonbinary"], ["MENS_NIGHT","Men’s night"],
]);

// Labels attached to public listings only. Never infer a person's identity
// from an event's name, their RSVP, or the filters they've used.
export function audiencesForEvent(event: {eventTypes: string; entryGuide?: EventEntryGuide | null}) {
  const tags = new Set(eventAudiences.filter(tag => event.entryGuide?.tags.includes(tag)));
  try {
    const stored = JSON.parse(event.eventTypes);
    if (Array.isArray(stored)) for (const item of stored) {
      if (typeof item !== "string") continue;
      const tag = legacyAudiences.get(item.trim().toUpperCase().replace(/[ -]+/g, "_"));
      if (tag) tags.add(tag);
    }
  } catch { /* An invalid historical tag list cannot override the host's new labels. */ }
  return [...tags];
}
