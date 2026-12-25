export const pickupsPath = "/api/ridez/pickups";
export const pickupReminderLead = 10 * 60_000;

/** Only the driver and this seat's holder may receive this projection. */
export type RidePickup = {
  id: string;
  version: number;
  offerId: number;
  eventId: number;
  day: string;
  title: string;
  /** Only a current seat holder or its driver sees this pickup context. */
  kind?: "carpool" | "home";
  area?: string | null;
  destination?: string | null;
  venue?: string | null;
  meeting?: string | null;
  pointConfirmed?: boolean;
  ticket?: string;
  eventStartsAt?: number | null;
  peer: string;
  driver: boolean;
  pickupAt: number;
  reminderAt: number;
  proposedAt: number | null;
  decision: "kept" | "accepted" | null;
};
