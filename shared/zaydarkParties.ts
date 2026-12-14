import { pacificTodayDate } from "./missedConnections";
import type { PlaceType } from "./partyDoor";

export const darkPartyPath = "/api/maps/v1/zaydark/parties";
export const darkPartyHref = (id: string) => "/b?drawer=zaydark&night=" + encodeURIComponent(id);
export const darkPartyTypes = [
  "Hangout", "After hours", "Dance", "Game night", "Pool party", "Gear", "Leather", "Clothing optional", "Play party",
] as const;
export const darkPartyRules = "Ask first. Respect a no. Keep the guest list, photos and address private.";
export const darkMediaMinutes = [5, 15, 60] as const;
export const darkMediaLimit = 12;
export const darkMediaBytes = 60 * 1024;

export type PartyRole = "host" | "cohost" | "guest" | "invited" | "cohost-invite" | "requested" | "waitlisted";
export type DarkParty = {
  id: string;
  title: string;
  hostName: string;
  startsAt: number;
  closesAt: number;
  endsAt: number;
  role: PartyRole;
  neighborhood: string;
  placeType: PlaceType;
  types: string[];
  maxGuests: number;
  going: number;
};

export type PartyMember = {
  key: string;
  name: string | null;
  role: Exclude<PartyRole, "host">;
  arrivedAt?: number | null;
  confirmedAt?: number | null;
};
export type PartyDetail = DarkParty & {
  address?: string;
  doorNotes?: string;
  unlocksAt: number;
  rules: string;
  arriveFrom: number;
  arriveBy: number;
  entryCutoff: number | null;
  arrivedAt: number | null;
  confirmedAt: number | null;
  members?: PartyMember[];
  invitations?: PartyMember[];
  requests?: PartyMember[];
  waitlist?: PartyMember[];
};

export type PartyPhoto = {
  key: string;
  expiresAt: number;
  mine: boolean;
};

export function partyMember(role: PartyRole) {
  return role === "host" || role === "cohost" || role === "guest";
}

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export const partyLocalTime = (instant: number) => pacificTodayDate(instant) + "T" + clock.format(instant);

// Keep the same local hour across transitions into or out of daylight saving.
export function partyBounds(now: number) {
  const today = pacificTodayDate(now);
  const tenth = new Date(Date.parse(today + "T12:00:00Z") + 10 * 86400000).toISOString().slice(0, 10);
  const time = clock.format(now);
  return { min: today + "T" + time, max: tenth + "T" + time };
}
