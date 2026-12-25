import type { RidePickup } from "@shared/ridePickups";
import type { RideDescriptor } from "../events/NightRideTools";
import { pacificTodayDate } from "@shared/missedConnections";

export type RideRequest = { id: number; username: string; accepted: number; ticket?: string };
export type SeatOffer = {
  plan: RideDescriptor | null;
  faces: { username: string; photoUrl: string | null }[];
  id: number;
  area: string;
  driver: string;
  remaining: number;
  mine: boolean;
  myRequest: 0 | 1 | null;
  declined?: boolean;
  requests: RideRequest[];
  ticket?: string;
};
export type RideContext = {
  eventId: number;
  date: string;
  title: string;
  venue: string;
  open: boolean;
  destination?: string | null;
  eventStartsAt?: number | null;
};

export function rideAction(path: string, ticket?: string) {
  return ticket ? path + "?ticket=" + encodeURIComponent(ticket) : path;
}

// A pickup belongs to this exact confirmed request, not just its event or offer.
export function confirmedPickup(
  seats: RidePickup[],
  event: RideContext,
  ride: SeatOffer,
  rider?: RideRequest,
) {
  // A newer planning response can revoke an older pickup before the pickup query refreshes.
  if (ride.plan?.departed) return;
  const asDriver = !!ride.mine;
  if (asDriver ? rider?.accepted !== 1 : ride.myRequest !== 1 || !!rider || ride.declined) return;
  const peer = asDriver ? rider?.username : ride.driver;
  const current = asDriver ? rider?.ticket : ride.ticket;
  return seats.find(
    (s) =>
      s.driver === asDriver &&
      (asDriver || !s.meeting ||
        (ride.plan?.meetingDisclosure === "authorized-exact" && ride.plan.meeting === s.meeting)) &&
      s.offerId === ride.id &&
      s.eventId === event.eventId &&
      s.day === event.date &&
      s.peer === peer &&
      s.ticket === current,
  );
}

export function routeLabels(event: RideContext, ride: SeatOffer) {
  const kind = ride.plan?.kind;
  const place = event.destination || ride.plan?.publicLandmark || event.venue || event.title;
  return kind === "home"
    ? { from: place, to: ride.area }
    : kind === "afterz"
      ? { from: ride.area, to: "Private stop" }
      : { from: ride.area, to: place };
}

const pacific = { timeZone: "America/Los_Angeles" } as const;
const clock = new Intl.DateTimeFormat("en-US", { ...pacific, hour: "numeric", minute: "2-digit" });
const day = new Intl.DateTimeFormat("en-US", { ...pacific, month: "short", day: "numeric" });
const time24 = new Intl.DateTimeFormat("en-GB", {
  ...pacific,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export function rideTime(at: number, baseDate: string) {
  return (pacificTodayDate(at) === baseDate ? "" : day.format(at) + " · ") + clock.format(at);
}
export function pickupInput(at: number) {
  return pacificTodayDate(at) + "T" + time24.format(at);
}
