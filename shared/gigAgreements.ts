// This shape is returned only to the two parties. It is never added to public gigs.
export type GigTerms = { fee: string; callTime: string; details: string };
export type GigStatus = "APPLIED" | "QUOTED" | "OFFERED" | "BOOKED" | "DECLINED" | "WITHDRAWN" | "COMPLETED";
export type GigRole = "hiring" | "talent";
export type GigDeal = {
  id: number;
  gigId: number;
  event?: { id: number; title: string; dayOfWeek: string | null; occurrenceDate: string };
  title: string;
  threadId: string;
  version: number;
  role: GigRole;
  other: string;
  status: GigStatus;
  updatedAt: string;
  response: { message: string; availability: string; fee: string };
  active: GigTerms | null;
  pending: GigTerms | null;
  turn: GigRole | null;
  billing: "NONE" | "INVOICED" | "SENT" | "RECEIVED";
  lastAction: string;
};
export const gigDeskPath = "/api/gigs/agreements";
export const gigStatus: Record<GigStatus, string> = {
  APPLIED: "Applied",
  QUOTED: "Quote sent",
  OFFERED: "Offer pending",
  BOOKED: "Booked",
  DECLINED: "Declined",
  WITHDRAWN: "Withdrawn",
  COMPLETED: "Completed",
};
