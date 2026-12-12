import type { Business } from "@/pages/Directory";
import { directorySubcategories } from "@shared/directorySubcategories";
import { DIRECTORY_TYPE_LABELS } from "@shared/directoryTheme";

export function searchable(value: string) {
  return value.normalize("NFKD").replace(/\p{Diacritic}/gu,"").toLowerCase()
    .replace(/['’]/g,"").replace(/[^a-z0-9]+/g, " ").trim();
}

export function matchesSearch(place: Business, terms: string[]) {
  if (!terms.length) return true;
  const values = [
    place.name, place.description, place.neighborhood, place.address, place.type,
    DIRECTORY_TYPE_LABELS[place.type], place.queerOwned && "queer owned",
    ...(place.locations || []).map(location => location.address),
    ...directorySubcategories(place).map(tag => tag.label),
  ];
  const haystack = searchable(values.filter(Boolean).join(" "));
  return terms.every(term => haystack.includes(term));
}

const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const days = ["sun","mon","tue","wed","thu","fri","sat"];
export function pacificTime(now: number) {
  const parts = Object.fromEntries(clock.formatToParts(now).map(part => [part.type,part.value]));
  return { day: days.indexOf(parts.weekday.toLowerCase()), minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

function minutes(time: string, suffix: string) {
  if (time === "midnight") return 0;
  if (time === "noon") return 720;
  const [hour,minute = 0] = time.split(":").map(Number);
  if (!suffix || hour < 1 || hour > 12 || minute > 59) return NaN;
  return (hour % 12 + (suffix === "pm" ? 12 : 0)) * 60 + minute;
}

// The public lifecycle flag OPEN is not evidence of current hours. Match only
// posted weekly intervals, including later-than-midnight closes on the next day.
function withinPostedHours(value: string, time: ReturnType<typeof pacificTime>) {
  const hours = value.trim().toLowerCase().replace(/[\u2013\u2014]/g,"-").replace(/\s*-\s*/g,"-")
    .replace(/(\d)\s+(am|pm)\b/g,"$1$2");
  if (/^(open )?24 hours daily$/.test(hours)) return true;
  const clauses = hours.replace(/\s+\([^)]*\)$/, "").split(/,\s*/);
  let matches = false;
  for (const clause of clauses) {
    const range = /^(daily|sun|mon|tue|wed|thu|fri|sat)(?:-(sun|mon|tue|wed|thu|fri|sat))? (\d{1,2}(?::\d\d)?|noon)(am|pm)?-(\d{1,2}(?::\d\d)?|midnight|noon)(am|pm)?$/.exec(clause);
    if (!range) return false;
    const start = minutes(range[3], range[4] || range[6]);
    const end = minutes(range[5], range[6]);
    if (!Number.isFinite(start+end) || start === end) return false;
    const first = days.indexOf(range[1]), last = days.indexOf(range[2] || range[1]);
    const includes = (day: number) => first < 0 || (day-first+7)%7 <= (last-first+7)%7;
    if (includes(time.day) && time.minute >= start && (end < start || time.minute < end)) matches = true;
    if (end < start && includes((time.day+6)%7) && time.minute < end) matches = true;
  }
  return matches;
}

export function scheduledNow(place: Business, time: ReturnType<typeof pacificTime>) {
  if (place.status === "CLOSED") return false;
  const locations = place.locations || [];
  if (locations.length > 1) return locations.some(loc => !!loc.hours && withinPostedHours(loc.hours,time));
  const hours = place.hours || locations[0]?.hours;
  return !!hours && withinPostedHours(hours,time);
}
