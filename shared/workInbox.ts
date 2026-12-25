// Work leaves only an opaque local selection in history. The API resolves access on each open.
export type WorkTarget = "gigz" | "applications" | "access" | "properties";
export type WorkItem = {
  key: string;
  title: string;
  target: WorkTarget;
  side?: "hiring" | "talent";
  focus: string;
  lane: "answer" | "asked" | "receipt";
  at: string;
  read: boolean;
  urgency?: "safety" | "cancellation" | "urgent-change" | "approval" | "ride-change" | "check-in";
};
export const workPath = "/api/hub/work-inbox";
export const managePath = "/b?drawer=hub&tab=manage";
export const manageHref = (section = "") => managePath + (section ? "&section=" + section : "");
export function workHeadline(status: string) {
  switch (status.toUpperCase()) {
    case "PENDING":
      return "Waiting for review";
    case "APPROVED":
      return "Approved";
    case "PROOF":
      return "More proof needed";
    case "DECLINED":
    case "REJECTED":
      return "Declined";
    case "SUSPENDED":
      return "Access suspended";
    case "REVOKED":
      return "Access revoked";
    case "ACTIVE":
      return "Live";
    case "PAUSED":
      return "Paused";
    case "DRAFT":
      return "Draft";
    case "FILLED":
      return "Filled";
    default:
      return "Status changed";
  }
}

export const deliveryScopes = ["personal", "business", "administration"] as const;
export type DeliveryScope = (typeof deliveryScopes)[number];
export const deliveryModes = ["regular", "immediate", "daily"] as const;
export type DeliveryMode = (typeof deliveryModes)[number];
