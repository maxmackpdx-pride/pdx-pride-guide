import { pacificTodayDate } from "./missedConnections";

export const darkPartyPath = "/api/maps/v1/zaydark/parties";
export type PartyRole = "host" | "cohost" | "guest" | "invited" | "cohost-invite";
export type DarkParty = {
  id: string;
  title: string;
  hostName: string;
  startsAt: number;
  closesAt: number;
  role: PartyRole;
};
export type PartyDetail = DarkParty & {
  address?: string;
  members?: { key: string; name: string | null; role: Exclude<PartyRole,"host"> }[];
};

export function partyMember(role: PartyRole) {
  return role === "host" || role === "cohost" || role === "guest";
}

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

// Keep the same local hour across transitions into or out of daylight saving.
export function partyBounds(now: number) {
  const today = pacificTodayDate(now);
  const tenth = new Date(Date.parse(today + "T12:00:00Z") + 10 * 86400000).toISOString().slice(0, 10);
  const time = clock.format(now);
  return { min: today + "T" + time, max: tenth + "T" + time };
}
