import { legacyOrganizer } from "@shared/eventHostAuthority";
import type { Event } from "@shared/schema";
import { jsonTagToSubmitLabel, jsonTagsToSubmitLabels, submitLabelsToJsonTags } from "@shared/eventTypeTags";
import { prideDayFromDate } from "@shared/eventWeek";

export type EventEditFormState = {
  title: string;
  description: string;
  venueName: string;
  address: string;
  neighborhood: string;
  dateStart: string;
  dateEnd: string;
  dayOfWeek: string;
  ageRequirement: string;
  admission: string;
  ticketUrl: string;
  posterImageUrl: string;
  isHouseParty: boolean;
  isSexPositive: boolean;
  nudityOk: boolean;
  entryGuide?: Event["entryGuide"];
  selectedTypes: string[];
  storedTypes?: string[];
};

export function eventToEditForm(evt: Event): EventEditFormState {
  let storedTypes: string[] = [];
  try {
    const parsed = JSON.parse(evt.eventTypes || "[]");
    if (Array.isArray(parsed)) storedTypes = parsed.filter(tag => typeof tag === "string");
  } catch {
    storedTypes = [];
  }

  return {
    title: evt.title || "",
    description: evt.description || "",
    venueName: evt.venueName || "",
    address: evt.address || "",
    neighborhood: evt.neighborhood || "SE Portland",
    dateStart: evt.dateStart || "",
    dateEnd: evt.dateEnd || "",
    dayOfWeek: prideDayFromDate(evt.dateStart),
    ageRequirement: evt.ageRequirement || "ALL_AGES",
    admission: evt.admission || "FREE",
    ticketUrl: evt.ticketUrl || "",
    posterImageUrl: evt.posterImageUrl || "",
    isHouseParty: !!evt.isHouseParty,
    isSexPositive: !!evt.isSexPositive,
    nudityOk: !!evt.nudityOk,
    entryGuide: evt.entryGuide,
    selectedTypes: jsonTagsToSubmitLabels(storedTypes),
    storedTypes,
  };
}

export function editFormToApiPayload(form: EventEditFormState) {
  const { selectedTypes, storedTypes = [], ...rest } = form;
  // Preserve unrecognized metadata and existing aliases on unrelated edits.
  const retained = storedTypes.filter(tag => {
    const label = jsonTagToSubmitLabel(tag);
    return label == null || selectedTypes.includes(label);
  });
  const existing = jsonTagsToSubmitLabels(retained);
  return {
    ...rest,
    dayOfWeek: prideDayFromDate(form.dateStart),
    eventTypes: [...retained, ...submitLabelsToJsonTags(selectedTypes.filter(label => !existing.includes(label)))],
  };
}

export function userCanEditEvent(
  event: Event,
  user: { id: number; username: string; email?: string | null; isAdmin?: boolean } | null | undefined,
  hostUserIds: number[],
): boolean {
  if (!user) return false;
  if (user.isAdmin) return true;
  if (hostUserIds.includes(user.id)) return true;
  if (event.claimedBy && event.claimedBy === user.username) return true;
  const fallback = legacyOrganizer(event, hostUserIds.length > 0);
  return Boolean(fallback && (fallback === user.email || fallback === user.username));
}
