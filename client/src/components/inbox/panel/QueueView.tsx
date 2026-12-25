import { useLocation } from "wouter";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { manageHref } from "@shared/workInbox";
import { ArrowUpRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { EventReview, type ReviewItem } from "@/components/events/EventReview";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import AdminBoardReject from "@/components/admin/AdminBoardReject";
import { DIRECTORY_TYPES, DIRECTORY_TYPE_ADMIN_LABELS } from "@shared/directoryTheme";
import { TERMINAL_GIFTING } from "@shared/boardModeration";
import { publicHttpUrl } from "@shared/safeHttpUrl";
import type { QueueFolder } from "../types";
import { C, MONO } from "./sheet";
import "../inbox.css";
import "../inbox-workspace.css";

type QueueRowKind =
  | "submission"
  | "river_brats"
  | "gifting_report"
  | "gifting_flagged"
  | "spotted"
  | "moderation"
  | "promoter_request"
  | "business_claim"
  | "business_submission"
  | "logo_request"
  | "gig_pending"
  | "owner_desk";

import {ReportConversation} from "../ReportReceipts";

type QueueRow = {
  memberConversation?: boolean;
  deskSource?: "desk"|"feedback";
  deskKind?: string;
  management?: {section: "applications" | "access"; focus: string};
  id: string;
  kind: QueueRowKind;
  entityId: number;
  tag: string;
  tagColor: string;
  title: string;
  meta: string;
  fields: Array<[string, string]>;
  note: string;
  body?: string;
  proofUrl?: string;
  eventClaim?: boolean;
  eventReview?: ReviewItem;
  /** Owner-desk contact/sponsor messages: reply target + file links. */
  replyEmail?: string;
  attachments?: string[];
  outcome?: string;
  completedAt?: string;
  readOnly?: boolean;
  /** Moderation rows only: the underlying moderation_requests.type. */
  modType?: string;
  /** NEW PLACE rows only: the live directory listing this row announced. */
  place?: QueuePlace | null;
  /** NEW PLACE rows only: who filed it, the usual owner to hand it to. */
  submitter?: { id: number; username: string; displayName: string } | null;
  /** NEW PLACE rows only: the submitter said they run it and is awaiting review. */
  submitterClaimPending?: boolean;
};

type QueuePlace = {
  id: number;
  name: string;
  type: string;
  active: boolean;
  ownerId: number | null;
  ownerUsername: string | null;
  ownerDisplayName: string | null;
};

/** Every admin queue surface - always shown in floating inbox, even at 0. */
/**
 * Shared Admin · Queue buckets only.
 * Logos are Owner desk only (not shared keyholder queue).
 * Missed conn / River Brats / GIGZ = reports & flags → resolve or reject-with-reason.
 */
const ADMIN_QUEUE_BUCKETS: Array<{
  id: string;
  label: string;
  kinds: QueueRowKind[];
  color: string;
}> = [
  { id: "events", label: "Events / claims", kinds: ["submission"], color: C.cyan },
  { id: "promoters", label: "Promoters", kinds: ["promoter_request"], color: C.purple },
  { id: "venue_claims", label: "Venue claims", kinds: ["business_claim"], color: C.orange },
  { id: "new_venues", label: "New venues", kinds: ["business_submission"], color: C.orange },
  { id: "moderation", label: "Moderation", kinds: ["moderation"], color: C.magenta },
  { id: "spotted", label: "Missed conn", kinds: ["spotted"], color: C.magenta },
  { id: "gifting", label: "GIFTZ", kinds: ["gifting_report", "gifting_flagged"], color: C.lime },
  { id: "river_brats", label: "River Brats", kinds: ["river_brats"], color: C.orange },
  { id: "gigs", label: "GIGZ", kinds: ["gig_pending"], color: C.purple },
];

const TYPE_TAG: Record<string, { label: string; color: string }> = {
  NEW_EVENT: { label: "EVENT", color: C.cyan },
  SUGGEST: { label: "EVENT", color: C.cyan },
  CLAIM: { label: "CLAIM", color: C.purple },
  PROMOTER_APPLICATION: { label: "PROMOTER", color: C.purple },
  PROMOTER: { label: "PROMOTER", color: C.purple },
  PLACE: { label: "PLACE", color: C.orange },
  BUSINESS: { label: "PLACE", color: C.orange },
};



function ts(v: unknown): string {
  if (!v) return "";
  const d = new Date(String(v));
  return isNaN(d.getTime()) ? String(v) : d.toLocaleString();
}

function formatRejectNote(reasonCode: string, note: string) {
  const base = String(reasonCode || "OFF_TOPIC").trim();
  const extra = String(note || "").trim();
  return extra ? `${base}: ${extra}` : base;
}

function ClaimVenueEvidence({id}: {id:number}) {
  const path = `/api/admin/submissions/${id}/venue-confirmation`;
  const query = useQuery<{venue:string; owner:string; confirmedAt:string}|null>({
    queryKey:[path], queryFn:async ()=>(await apiRequest("GET",path)).json(),
  });
  return <div aria-label="Event claim evidence">
    <p>Review the evidence for this listing. Approval grants this event only.</p>
    {query.isError ? <button type="button" onClick={()=>void query.refetch()}>Retry venue confirmation</button>
      : query.isPending ? <p>Checking venue confirmation…</p>
      : query.data ? <p>Confirmed privately by @{query.data.owner}, verified owner of {query.data.venue} · {ts(query.data.confirmedAt)}</p>
      : <p>No verified venue owner confirmation on file.</p>}
  </div>;
}

function mapSubmission(s: any, completed = false): QueueRow | null {
  const status = String(s.status).toUpperCase();
  if (completed ? status === "PENDING" : status !== "PENDING") return null;
  const t = TYPE_TAG[s.type] || { label: String(s.type || "ITEM"), color: C.cyan };
  const fields: Array<[string, string]> = [];
  if (s.venueName) fields.push(["Where", s.venueName + (s.address ? ` · ${s.address}` : "")]);
  if (s.dateStart) fields.push(["When", ts(s.dateStart)]);
  if (s.entryGuide?.showOnZayDark) fields.push(["Also shown on", "ZayDark"]);
  if (s.entryGuide?.tags?.length) fields.push(["Entry tags", s.entryGuide.tags.join(" · ")]);
  if (s.entryGuide?.notes) fields.push(["Things people should know", s.entryGuide.notes]);
  if (s.submitterEmail) fields.push(["From", String(s.submitterEmail)]);
  return {
    id: `sub-${s.id}`,
    kind: "submission",
    entityId: s.id,
    tag: t.label,
    tagColor: t.color,
    title: s.title || s.name || "Untitled submission",
    meta: `Submitted by ${s.submittedBy || s.submitterEmail || "someone"}${s.createdAt ? " · " + ts(s.createdAt) : ""}`,
    fields,
    note: s.description || "",
    body: s.claimReason || undefined,
    eventClaim: s.type === "CLAIM",
    eventReview: !completed && s.type === "NEW_EVENT" ? s : undefined,
    proofUrl: s.type === "PROMOTER_APPLICATION" ? publicHttpUrl(s.ticketUrl) || undefined : undefined,
    outcome: completed ? status : undefined,
    completedAt: completed ? String(s.resolvedAt || s.reviewedAt || "") : undefined,
    readOnly: completed,
  };
}

function mapPendingGig(g: any, completed = false): QueueRow | null {
  const status = String(g.status || "").toUpperCase();
  if (completed) {
    if (!["REJECTED", "REMOVED"].includes(status)) return null;
  } else if (status !== "PENDING") {
    return null;
  }
  return {
    id: `gig-${g.id}`,
    kind: "gig_pending",
    entityId: g.id,
    tag: "GIG WORK",
    tagColor: C.purple,
    title: g.title || "Gig post",
    meta: `Needs review · ${g.postType || "GIG"}${g.username ? ` · @${g.username}` : g.name ? ` · ${g.name}` : ""}${g.createdAt ? " · " + ts(g.createdAt) : ""}`,
    fields: [
      ["Type", String(g.postType || "-")],
      ["Where", String(g.location || (g.isRemote ? "Remote" : "-"))],
      ["Comp", String(g.compensation || "-")],
    ],
    note: g.description || g.adminNotes || "",
    outcome: completed ? status : undefined,
    completedAt: completed ? String(g.resolvedAt || "") : undefined,
    readOnly: completed,
  };
}

function mapRiverBratsReport(r: any, completed = false): QueueRow | null {
  const status = String(r.status).toUpperCase();
  if (completed ? status !== "RESOLVED" : status !== "PENDING") return null;
  return {
    id: `rb-${r.id}`,
    kind: "river_brats",
    entityId: r.id,
    tag: "RIVER BRATS",
    tagColor: C.orange,
    title: `${r.target_type || "Content"} #${r.target_id}`,
    meta: `Report · ${r.reason || "Flagged"}${r.reporterUsername ? ` · by ${r.reporterUsername}` : ""}${r.createdAt ? " · " + ts(r.createdAt) : ""}`,
    fields: [
      ["Target", `${r.target_type || "-"} #${r.target_id ?? "-"}`],
      ["Reason", String(r.reason || "-")],
    ],
    note: r.details || r.message || "",
    outcome: completed ? status : undefined,
    completedAt: completed ? String(r.resolvedAt || r.resolved_at || "") : undefined,
    readOnly: completed,
  };
}

function mapGiftingReport(r: any, completed = false): QueueRow | null {
  const status = String(r.status).toUpperCase();
  if (completed ? status !== "RESOLVED" : status !== "PENDING") return null;
  return {
    id: `gr-${r.id}`,
    kind: "gifting_report",
    entityId: r.id,
    tag: "GIFT REPORT",
    tagColor: C.red,
    title: r.postTitle || `Report #${r.id}`,
    meta: String(r.reason || "Flagged GIFTZ post"),
    fields: [["Post", String(r.postTitle || r.postId || "-")]],
    note: r.message || "",
    outcome: completed ? status : undefined,
    completedAt: completed ? String(r.resolvedAt || r.resolved_at || "") : undefined,
    readOnly: completed,
  };
}

function mapGiftingFlagged(p: any, completed = false): QueueRow | null {
  const status = String(p.status).toUpperCase();
  if (completed) {
    if (!TERMINAL_GIFTING.has(status)) return null;
  } else {
    if (TERMINAL_GIFTING.has(status)) return null;
    if (Number(p.reportCount || 0) <= 0) return null;
  }
  return {
    id: `gp-${p.id}`,
    kind: "gifting_flagged",
    entityId: p.id,
    tag: "FLAGGED GIFT",
    tagColor: C.purple,
    title: p.title || `GIFTZ post #${p.id}`,
    meta: `${p.postType || "POST"} · ${p.reportCount} report(s)`,
    fields: [["Status", String(p.status || "-")]],
    note: p.description || "",
    outcome: completed ? status : undefined,
    completedAt: completed ? String(p.createdAt || p.updated_at || "") : undefined,
    readOnly: completed,
  };
}

function mapSpotted(p: any, completed = false): QueueRow | null {
  const status = String(p.status).toUpperCase();
  const reviewed = Boolean(p.adminReviewed);
  if (completed) {
    if (!reviewed && status === "ACTIVE") return null;
  } else if (status !== "ACTIVE" || reviewed) {
    return null;
  }
  return {
    id: `sp-${p.id}`,
    kind: "spotted",
    entityId: p.id,
    tag: "MISSED CONN",
    tagColor: C.magenta,
    title: p.title || `Missed connection #${p.id}`,
    meta: `Report / review · ${
      p.eventTitle
        ? `${p.eventTitle}${p.venueHint ? ` · ${p.venueHint}` : ""}`
        : (p.venueHint || "Around town")
    }`,
    fields: p.username ? [["Poster", String(p.displayName || p.username)]] : [],
    note: p.body || "",
    outcome: completed ? (status === "ACTIVE" && reviewed ? "CLEARED" : status) : undefined,
    completedAt: completed ? String(p.createdAt || "") : undefined,
    readOnly: completed,
  };
}

const MODERATION_TAG: Record<string, { label: string; color: string }> = {
  MISSED_CONNECTION_REPORT: { label: "MC REPORT", color: C.red },
  NEW_DIRECTORY_LISTING: { label: "NEW PLACE", color: C.orange },
  TRANSFER: { label: "TRANSFER", color: C.purple },
  REMOVE: { label: "REMOVE REQ", color: C.red },
  FLAG: { label: "FLAGGED", color: C.red },
  FLAGGED_BY_OWNER: { label: "OWNER FLAG", color: C.red },
  ACCOUNT_REPORT: { label: "USER REPORT", color: C.red },
  ACCOUNT_SUSPEND: { label: "SUSPEND", color: C.orange },
  ACCOUNT_SHADOWBAN: { label: "SHADOW BAN", color: C.purple },
  ACCOUNT_DELETE: { label: "DELETE", color: C.red },
  SUSPEND_APPEAL: { label: "APPEAL", color: C.cyan },
};

/** Shared admin moderation queue (moderation_requests) - reports and
 * notifications that should reach every admin, not just the owner. */
function mapModerationRequest(m: any, completed = false): QueueRow | null {
  const status = String(m.status || "").toUpperCase();
  if (completed ? status === "PENDING" : status !== "PENDING") return null;
  const type = String(m.type || "");
  const t = MODERATION_TAG[type] || { label: type.replace(/_/g, " ") || "REVIEW", color: C.cyan };
  const fields: Array<[string, string]> = [];
  if (m.requesterName) fields.push(["From", String(m.requesterName)]);
  if (m.eventTitle) fields.push(["Item", String(m.eventTitle)]);
  return {
    id: `mod-${m.id}`,
    kind: "moderation",
    entityId: m.id,
    tag: t.label,
    tagColor: t.color,
    title: String(m.eventTitle || t.label),
    meta: `${t.label}${m.createdAt ? " · " + ts(m.createdAt) : ""}`,
    fields,
    note: String(m.proof || ""),
    modType: type,
    place: m.place ?? null,
    submitter: m.submitter ?? null,
    submitterClaimPending: !!m.submitterClaimPending,
    outcome: completed ? status : undefined,
    completedAt: completed ? String(m.createdAt || "") : undefined,
    readOnly: completed,
  };
}

/** Promoter applications / requests (users with promoterStatus "pending",
 * plus pending event-claim submitters). Approve/deny sets promoterStatus. */
function mapPromoterRequest(r: any): QueueRow {
  const who = r.displayName || r.username || "Applicant";
  const fields: Array<[string, string]> = [];
  if (r.username) fields.push(["Handle", `@${r.username}`]);
  if (r.email) fields.push(["Email", String(r.email)]);
  if (r.submitterOrg) fields.push(["Org", String(r.submitterOrg)]);
  if (r.eventTitle) fields.push(["Event", String(r.eventTitle)]);
  return {
    id: `promo-${r.id}`,
    kind: "promoter_request",
    entityId: r.id,
    tag: "PROMOTER",
    tagColor: C.purple,
    title: who,
    meta: `Promoter request${r.requestedAt ? " · " + ts(r.requestedAt) : ""}`,
    fields,
    note: String(r.claimReason || ""),
    proofUrl: publicHttpUrl(r.ticketUrl) || undefined,
  };
}

/** Venue/business claims (business_claims table) - someone claiming a
 * directory listing as its owner. */
function mapBusinessClaim(r: any, completed = false): QueueRow | null {
  const status = String(r.status || "").toUpperCase();
  if (completed && status === "PENDING") return null;
  if (!completed && status !== "PENDING") return null;
  const who = r.displayName || r.username || "Someone";
  const fields: Array<[string, string]> = [["From", who]];
  if (r.email) fields.push(["Email", String(r.email)]);
  return {
    id: `bclaim-${r.id}`,
    kind: "business_claim",
    entityId: r.id,
    tag: "VENUE CLAIM",
    tagColor: C.orange,
    title: String(r.businessName || "Venue claim"),
    meta: `Claim by ${who}${r.createdAt ? " · " + ts(r.createdAt) : ""}`,
    fields,
    note: String(r.claimReason || ""),
    outcome: completed ? status : undefined,
    completedAt: completed ? String(r.createdAt || "") : undefined,
    readOnly: completed,
  };
}

/** New venue/business submissions (business_submissions table). */
function mapBusinessSubmission(r: any, completed = false): QueueRow | null {
  const status = String(r.status || "").toUpperCase();
  if (completed && status === "PENDING") return null;
  if (!completed && status !== "PENDING") return null;
  const fields: Array<[string, string]> = [];
  if (r.type) fields.push(["Type", String(r.type)]);
  if (r.buildingName) fields.push(["Building", String(r.buildingName)]);
  if (r.entrance) fields.push(["Entrance", String(r.entrance)]);
  if (r.address) fields.push(["Where", String(r.address) + (r.neighborhood ? ` · ${r.neighborhood}` : "")]);
  if (r.phone) fields.push(["Phone", String(r.phone)]);
  if (r.website) fields.push(["Web", String(r.website)]);
  if (r.instagram) fields.push(["IG", String(r.instagram)]);
  return {
    id: `bsub-${r.id}`,
    kind: "business_submission",
    entityId: r.id,
    tag: "NEW VENUE",
    tagColor: C.orange,
    title: String(r.name || "New venue"),
    meta: `New venue${r.createdAt ? " · " + ts(r.createdAt) : ""}`,
    fields,
    note: String(r.description || ""),
    outcome: completed ? status : undefined,
    completedAt: completed ? String(r.createdAt || "") : undefined,
    readOnly: completed,
  };
}

/** Business logo update requests (business_logo_requests table). */
function mapLogoRequest(r: any, completed = false): QueueRow | null {
  const status = String(r.status || "").toUpperCase();
  if (completed && status === "PENDING") return null;
  if (!completed && status !== "PENDING") return null;
  return {
    id: `logo-${r.id}`,
    kind: "logo_request",
    entityId: r.id,
    tag: "LOGO",
    tagColor: C.cyan,
    title: `${r.businessName || "Venue"} · new logo`,
    meta: `Logo request${r.createdAt ? " · " + ts(r.createdAt) : ""}`,
    fields: [["Venue", String(r.businessName || "-")]],
    note: "",
    attachments: r.imageUrl ? [String(r.imageUrl)] : [],
    outcome: completed ? status : undefined,
    completedAt: completed ? String(r.createdAt || "") : undefined,
    readOnly: completed,
  };
}

// Shared cases enter the private owner pane only after escalation.
const ownerFolders = {
  messages: "Contact & feedback", sponsors: "Sponsors & orders",
  appeals: "Access & appeals", escalated: "Escalations", logos: "Logos",
};
function ownerFolder(row: QueueRow): keyof typeof ownerFolders {
  if (row.kind === "logo_request") return "logos";
  if (row.kind !== "owner_desk" || row.deskKind === "escalation") return "escalated";
  if (["sponsor","order"].includes(row.deskKind || "")) return "sponsors";
  if (["keyholder","suspend_appeal","account_moderation"].includes(row.deskKind || "")) return "appeals";
  return "messages";
}

const DESK_TAG: Record<string, { label: string; color: string }> = {
  contact: { label: "MESSAGE", color: C.purple },
  sponsor: { label: "SPONSOR", color: C.lime },
  bug: { label: "BUG", color: C.red },
  feedback: { label: "FEEDBACK", color: C.orange },
  crash: { label: "CRASH", color: C.red },
  keyholder: { label: "KEYHOLDER", color: C.purple },
  suspend_appeal: { label: "SUSPENSION APPEAL", color: C.purple },
  account_moderation: { label: "ACCOUNT REVIEW", color: C.purple },
  escalation: { label: "ESCALATION", color: C.magenta },
};

/** Owner Desk items come from /api/admin/feedback (owner_desk_items): contact +
 * sponsor messages with full sender details, not moderation reports. */
function mapOwnerDeskItem(r: any, completed = false): QueueRow | null {
  const status = String(r.status || "").toUpperCase();
  if (completed ? status !== "RESOLVED" : status !== "OPEN") return null;
  const kind = String(r.kind || "contact");
  const meta = r.meta || {};
  const t = DESK_TAG[kind] || { label: String(r.kindLabel || kind).toUpperCase(), color: C.purple };
  const fields: Array<[string, string]> = [];
  if (r.contactName) fields.push(["From", String(r.contactName)]);
  if (r.contactEmail) fields.push(["Email", String(r.contactEmail)]);
  if (r.contactPhone) fields.push(["Phone", String(r.contactPhone)]);
  if (meta.businessName) fields.push(["Business", String(meta.businessName)]);
  if (meta.sponsorshipType) fields.push(["Type", String(meta.sponsorshipType)]);
  if (meta.lengthNeeded) fields.push(["Length", String(meta.lengthNeeded)]);
  const management: QueueRow["management"] = kind === "property_manager_application"
    ? { section:"applications", focus:"application-"+Number(meta.applicationId) }
    : kind === "property_manager_grant" ? { section:"access", focus:"grant-"+Number(meta.grantId) } : undefined;
  if (!management && r.pageUrl) fields.push(["Sent from", String(r.pageUrl)]);
  const attachments = Array.isArray(meta.attachmentUrls) ? meta.attachmentUrls.filter(Boolean) : [];
  return {
    id: r.source==="feedback" ? `feedback-${r.id}` : `desk-${r.id}`,
    deskKind: kind,
    management,
    kind: "owner_desk",
    entityId: r.id,
    tag: t.label,
    tagColor: t.color,
    title: String(r.title || r.summary || "Message"),
    meta: `${r.contactName || "Someone"}${r.createdAt ? " · " + ts(r.createdAt) : ""}`,
    fields,
    note: String(r.body || ""),
    memberConversation: Boolean(r.memberConversation),
    deskSource: r.source === "feedback" ? "feedback" : "desk",
    replyEmail: r.contactEmail ? String(r.contactEmail) : undefined,
    attachments,
    outcome: completed ? "RESOLVED" : undefined,
    completedAt: completed ? String(r.resolvedAt || r.createdAt || "") : undefined,
    readOnly: completed,
  };
}

function sortCompletedRows(items: QueueRow[]): QueueRow[] {
  return [...items].sort((a, b) => {
    const aTs = Date.parse(a.completedAt || "") || 0;
    const bTs = Date.parse(b.completedAt || "") || 0;
    return bTs - aTs;
  });
}

function invalidateAdminQueue(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["/api/admin/queue"] });
  qc.invalidateQueries({ queryKey: ["/api/admin/queue-claims"] });
  qc.invalidateQueries({ queryKey: ["/api/admin/submissions"] });
  qc.invalidateQueries({ queryKey: ["/api/admin/pending-count"] });
  qc.invalidateQueries({ queryKey: ["/api/admin/pulse"] });
  qc.invalidateQueries({ queryKey: ["/api/admin/gifting"] });
  qc.invalidateQueries({ queryKey: ["/api/admin/gigs"] });
  qc.invalidateQueries({ queryKey: ["/api/admin/missed-connections"] });
  qc.invalidateQueries({ queryKey: ["/api/admin/river-brats/reports"] });
  qc.invalidateQueries({ queryKey: ["/api/admin/moderation"] });
  qc.invalidateQueries({ queryKey: ["/api/admin/promoter-requests"] });
  qc.invalidateQueries({ queryKey: ["/api/admin/business-claims"] });
  qc.invalidateQueries({ queryKey: ["/api/admin/business-submissions"] });
  qc.invalidateQueries({ queryKey: ["/api/admin/business-logo-requests"] });
  qc.invalidateQueries({ queryKey: ["/api/admin/directory"] });
  qc.invalidateQueries({ queryKey: ["/api/directory"] });
  qc.invalidateQueries({ queryKey: ["/api/gifting"] });
  qc.invalidateQueries({ queryKey: ["/api/missed-connections"] });
}

const CONTACT_LABELS = new Set(["email", "phone"]);
/** Phone numbers and email addresses, including a "From" line that is an address. */
function isContactField([label, value]: [string, string]) {
  return CONTACT_LABELS.has(label.toLowerCase()) || (/^(from)$/i.test(label) && /@|\d{3}[^\d]?\d{3}[^\d]?\d{4}/.test(value));
}

export default function QueueView({
  mode,
  queueFolder,
  initialWorkFilter = "all",
  initialBucket = "all",
  initialItem,
}: {
  mode: "admin" | "owner";
  queueFolder: QueueFolder;
  initialWorkFilter?: string;
  initialBucket?: string;
  initialItem?: string;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const {closeSheet} = useInboxSheet();
  const [,navigate] = useLocation();
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  // Contact details stay folded until asked for, so reviewing a case in public shows less (Dec 14).
  const [shownContacts, setShownContacts] = useState<Record<string, boolean>>({});
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});
  /** NEW PLACE rows: typed @handle when the owner isn't the submitter. */
  const [ownerInputs, setOwnerInputs] = useState<Record<string, string>>({});
  /** "all" | "mine" | bucket id from ADMIN_QUEUE_BUCKETS */
  const [bucketFilter, setBucketFilter] = useState<string>(initialBucket);
  const [search, setSearch] = useState("");
  const [workFilter, setWorkFilter] = useState(initialWorkFilter);
  const selectedButton = useRef<HTMLButtonElement | null>(null);
  const goBack = useRef<HTMLButtonElement | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(initialItem ?? null);
  useEffect(() => {
    setWorkFilter(initialWorkFilter);
    setBucketFilter(initialBucket);
    setFocusedId(initialItem ?? null);
    setSearch("");
  }, [initialWorkFilter, initialBucket, initialItem, mode, queueFolder]);
  const [workReason, setWorkReason] = useState("");
  const [workAction, setWorkAction] = useState<"waiting" | "escalated" | null>(null);
  const accent = mode === "admin" ? C.cyan : C.purple;
  const completed = queueFolder === "completed";
  const useAggregate = !completed;

  const adminFetch = async (url: string) => {
    const r = await fetch(url, { credentials: "include" });
    if (!r.ok) throw new Error(`${r.status}`);
    return r.json();
  };

  /** Active shared queue: one payload (mobile reliability). */
  const aggregateQuery = useQuery<{
    workflow?: Array<{kind: string; entityId: number; status: string; reason: string; version: number; updatedAt: string; actor: string}>;
    raw: {
      submissions: any[];
      promoters: any[];
      businessClaims: any[];
      businessSubmissions: any[];
      moderation: any[];
      missedConnections: any[];
      giftingReports: any[];
      giftingPosts: any[];
      riverBrats: any[];
      gigs: any[];
    };
    claims: Array<{ queueKind: string; entityId: number; assigneeUsername: string | null; assigneeUserId: number }>;
  }>({
    queryKey: ["/api/admin/queue"],
    queryFn: () => adminFetch("/api/admin/queue"),
    enabled: useAggregate,
    refetchInterval: 45_000,
  });

  // Completed / owner still use per-category endpoints (history + owner desk).
  const subsQuery = useQuery<any[]>({
    queryKey: ["/api/admin/submissions", "all"],
    queryFn: () => adminFetch("/api/admin/submissions?all=true"),
    enabled: mode === "admin" && completed,
  });
  const giftingQuery = useQuery<{ posts: any[]; reports: any[] }>({
    queryKey: ["/api/admin/gifting"],
    queryFn: () => apiRequest("GET", "/api/admin/gifting").then((r) => {
      if (!r.ok) throw new Error(`${r.status}`);
      return r.json();
    }),
    enabled: mode === "admin" && completed,
  });
  const spottedQuery = useQuery<any[]>({
    queryKey: ["/api/admin/missed-connections", "recent"],
    queryFn: () => apiRequest("GET", "/api/admin/missed-connections?recent=true").then((r) => {
      if (!r.ok) throw new Error(`${r.status}`);
      return r.json();
    }),
    enabled: mode === "admin" && completed,
  });
  const riverBratsQuery = useQuery<any[]>({
    queryKey: ["/api/admin/river-brats/reports"],
    queryFn: () => apiRequest("GET", "/api/admin/river-brats/reports").then((r) => {
      if (!r.ok) throw new Error(`${r.status}`);
      return r.json();
    }),
    enabled: mode === "admin" && completed,
  });
  const moderationQuery = useQuery<any[]>({
    queryKey: ["/api/admin/moderation", "all"],
    queryFn: () => apiRequest("GET", "/api/admin/moderation?all=true").then((r) => {
      if (!r.ok) throw new Error(`${r.status}`);
      return r.json();
    }),
    enabled: mode === "admin" && completed,
  });
  const claimsQuery = useQuery<any[]>({
    queryKey: ["/api/admin/business-claims", "recent"],
    queryFn: () => apiRequest("GET", "/api/admin/business-claims?recent=true").then((r) => {
      if (!r.ok) throw new Error(`${r.status}`);
      return r.json();
    }),
    enabled: mode === "admin" && completed,
  });
  const bizSubsQuery = useQuery<any[]>({
    queryKey: ["/api/admin/business-submissions", "recent"],
    queryFn: () => apiRequest("GET", "/api/admin/business-submissions?recent=true").then((r) => {
      if (!r.ok) throw new Error(`${r.status}`);
      return r.json();
    }),
    enabled: mode === "admin" && completed,
  });
  const gigsQuery = useQuery<any[]>({
    queryKey: ["/api/admin/gigs"],
    queryFn: () => apiRequest("GET", "/api/admin/gigs").then((r) => {
      if (!r.ok) throw new Error(`${r.status}`);
      return r.json();
    }),
    enabled: mode === "admin" && completed,
  });
  // Logos = Owner desk only.
  const logoQuery = useQuery<any[]>({
    queryKey: ["/api/admin/business-logo-requests", completed ? "recent" : "pending", user?.id],
    queryFn: () => apiRequest("GET", completed ? "/api/admin/business-logo-requests?recent=true" : "/api/admin/business-logo-requests").then((r) => {
      if (!r.ok) throw new Error(`${r.status}`);
      return r.json();
    }),
    enabled: mode === "owner" && !!user?.isPrimaryOwner,
  });
  const ownerQuery = useQuery<any[]>({
    queryKey: ["/api/admin/feedback", completed ? "resolved" : "open", user?.id],
    queryFn: () => adminFetch(completed ? "/api/admin/feedback?status=RESOLVED" : "/api/admin/feedback"),
    enabled: mode === "owner" && !!user?.isPrimaryOwner,
  });

  const raw = aggregateQuery.data?.raw;
  const subs = useAggregate ? (raw?.submissions ?? []) : (subsQuery.data ?? []);
  const giftingAdmin = useAggregate
    ? { posts: raw?.giftingPosts ?? [], reports: raw?.giftingReports ?? [] }
    : giftingQuery.data;
  const spotted = useAggregate ? (raw?.missedConnections ?? []) : (spottedQuery.data ?? []);
  const riverBratsReports = useAggregate ? (raw?.riverBrats ?? []) : (riverBratsQuery.data ?? []);
  const moderationReqs = useAggregate ? (raw?.moderation ?? []) : (moderationQuery.data ?? []);
  const promoterReqs = useAggregate ? (raw?.promoters ?? []) : [];
  const businessClaims = useAggregate ? (raw?.businessClaims ?? []) : (claimsQuery.data ?? []);
  const businessSubs = useAggregate ? (raw?.businessSubmissions ?? []) : (bizSubsQuery.data ?? []);
  const logoReqs = logoQuery.data ?? [];
  const gigs = useAggregate ? (raw?.gigs ?? []) : (gigsQuery.data ?? []);
  const ownerReports = ownerQuery.data ?? [];

  const failedSources = mode === "admin"
    ? useAggregate
      ? ([aggregateQuery.isError && "admin queue"].filter(Boolean) as string[])
      : ([
          subsQuery.isError && "submissions",
          giftingQuery.isError && "GIFTZ",
          gigsQuery.isError && "gig work",
          spottedQuery.isError && "MIZZED CONNECTION posts",
          riverBratsQuery.isError && "river brats",
          moderationQuery.isError && "moderation",
          claimsQuery.isError && "venue claims",
          bizSubsQuery.isError && "venue submissions",
        ].filter(Boolean) as string[])
    : ([
        aggregateQuery.isError && !completed && "shared escalations",
        ownerQuery.isError && "owner desk",
        logoQuery.isError && "logo requests",
      ].filter(Boolean) as string[]);

  const onQueueSuccess = () => {
    invalidateAdminQueue(qc);
    qc.invalidateQueries({queryKey: ["/api/admin/inbox-workflow"]});
    qc.invalidateQueries({queryKey: ["/api/admin/metrics"]});
  };
  const resolveOwnerDesk = useMutation({
    mutationFn: (row:QueueRow) =>
      apiRequest("POST", `/api/admin/feedback/${row.entityId}/resolve`, {source:row.deskSource}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/admin/feedback"] });
      qc.invalidateQueries({ queryKey: ["/api/admin/pending-count"] });
    },
  });

  const approveSub = useMutation({
    mutationFn: (id: number) =>
      apiRequest("POST", `/api/admin/submissions/${id}/approve`, {adminName: user?.displayName || user?.username || "admin"}),
    onSuccess: () => {
      onQueueSuccess();
      for (const url of ["/api/events","/api/events/mine/submitted","/api/events/unclaimed"]) {
        void qc.invalidateQueries({queryKey:[url]});
      }
    },
  });
  const declineSub = useMutation({
    mutationFn: (id: number) =>
      apiRequest("POST", `/api/admin/submissions/${id}/reject`, {reason: ""}),
    onSuccess: onQueueSuccess,
  });
  const resolveRiverBrats = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/admin/river-brats/reports/${id}/resolve`, {}),
    onSuccess: onQueueSuccess,
  });
  const resolveGiftingReport = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/admin/gifting/reports/${id}/resolve`, {}),
    onSuccess: onQueueSuccess,
  });
  const rejectGifting = useMutation({
    mutationFn: ({ id, reasonCode, note }: { id: number; reasonCode: string; note: string }) =>
      apiRequest("POST", `/api/admin/gifting/${id}/reject`, { reasonCode, note }),
    onSuccess: onQueueSuccess,
  });
  const approveSpotted = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/admin/missed-connections/${id}/approve`, {}),
    onSuccess: onQueueSuccess,
  });
  const removeSpotted = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/admin/missed-connections/${id}`),
    onSuccess: onQueueSuccess,
  });
  const rejectSpotted = useMutation({
    mutationFn: ({ id, reasonCode, note }: { id: number; reasonCode: string; note: string }) =>
      apiRequest("POST", `/api/admin/missed-connections/${id}/reject`, { reasonCode, note }),
    onSuccess: onQueueSuccess,
  });
  const resolveModeration = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/admin/moderation/${id}/resolve`, { status: "APPROVED" }),
    onSuccess: onQueueSuccess,
  });
  /** NEW PLACE rows: fix the listing in place, without leaving the queue. */
  const setPlaceType = useMutation({
    mutationFn: ({ placeId, type }: { placeId: number; type: string }) =>
      apiRequest("PATCH", `/api/admin/directory/${placeId}/type`, { type }),
    onSuccess: onQueueSuccess,
  });
  const assignPlaceOwner = useMutation({
    mutationFn: ({ placeId, username }: { placeId: number; username: string }) =>
      apiRequest("POST", `/api/admin/directory/${placeId}/owner`, { username }),
    onSuccess: onQueueSuccess,
  });
  const clearPlaceOwner = useMutation({
    mutationFn: (placeId: number) => apiRequest("DELETE", `/api/admin/directory/${placeId}/owner`),
    onSuccess: onQueueSuccess,
  });
  const adminName = user?.displayName || user?.username || "Admin";
  const approvePromoter = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/admin/promoter-requests/${id}/approve`, {}),
    onSuccess: onQueueSuccess,
  });
  const denyPromoter = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/admin/promoter-requests/${id}/deny`, {}),
    onSuccess: onQueueSuccess,
  });
  const approveClaim = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/admin/business-claims/${id}/approve`, { adminName }),
    onSuccess: onQueueSuccess,
  });
  const denyClaim = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/admin/business-claims/${id}/deny`, {}),
    onSuccess: onQueueSuccess,
  });
  const approveBizSub = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/admin/business-submissions/${id}/approve`, { adminName }),
    onSuccess: onQueueSuccess,
  });
  const denyBizSub = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/admin/business-submissions/${id}/deny`, {}),
    onSuccess: onQueueSuccess,
  });
  const approveLogo = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/admin/business-logo-requests/${id}/approve`, {}),
    onSuccess: onQueueSuccess,
  });
  const denyLogo = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/admin/business-logo-requests/${id}/deny`, {}),
    onSuccess: onQueueSuccess,
  });
  const approveGig = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/admin/gigs/${id}/status`, { status: "LIVE" }),
    onSuccess: onQueueSuccess,
  });
  const rejectGig = useMutation({
    mutationFn: ({ id, reasonCode, note }: { id: number; reasonCode: string; note: string }) =>
      apiRequest("POST", `/api/admin/gigs/${id}/reject`, { reasonCode, note }),
    onSuccess: onQueueSuccess,
  });

  const rows: QueueRow[] = useMemo(() => {
    const items: QueueRow[] = [];
    for (const s of subs) {
      // Standalone promoter applications render in the promoter queue (enriched there).
      if (!completed && s.type === "PROMOTER_APPLICATION") continue;
      const row = mapSubmission(s, completed);
      if (row) items.push(row);
    }
    for (const r of riverBratsReports) {
      const row = mapRiverBratsReport(r, completed);
      if (row) items.push(row);
    }
    for (const r of giftingAdmin?.reports || []) {
      const row = mapGiftingReport(r, completed);
      if (row) items.push(row);
    }
    for (const p of giftingAdmin?.posts || []) {
      const row = mapGiftingFlagged(p, completed);
      if (row) items.push(row);
    }
    for (const p of spotted) {
      const row = mapSpotted(p, completed);
      if (row) items.push(row);
    }
    for (const m of moderationReqs) {
      const row = mapModerationRequest(m, completed);
      if (row) items.push(row);
    }
    if (!completed) {
      for (const p of promoterReqs) items.push(mapPromoterRequest(p));
    }
    for (const c of businessClaims) {
      const row = mapBusinessClaim(c, completed);
      if (row) items.push(row);
    }
    for (const s of businessSubs) {
      const row = mapBusinessSubmission(s, completed);
      if (row) items.push(row);
    }
    // Logos intentionally omitted from shared admin queue (Owner only).
    for (const g of gigs) {
      const row = mapPendingGig(g, completed);
      if (row) items.push(row);
    }
    if (mode === "owner") {
      const escalated = completed ? [] : items.filter(row => aggregateQuery.data?.workflow?.some(w => w.kind === (row.kind === "promoter_request" ? "promoter" : row.kind === "spotted" ? "missed_connection" : row.kind) && w.entityId === row.entityId && w.status === "escalated"));
      const ownerItems = [...escalated, ...ownerReports.map(r => mapOwnerDeskItem(r, completed)).filter((r): r is QueueRow => !!r), ...logoReqs.map(r => mapLogoRequest(r, completed)).filter((r): r is QueueRow => !!r)];
      return completed ? sortCompletedRows(ownerItems) : ownerItems;
    }
    return completed ? sortCompletedRows(items) : items;
  }, [mode, completed, subs, riverBratsReports, giftingAdmin, spotted, moderationReqs, promoterReqs, businessClaims, businessSubs, logoReqs, gigs, ownerReports, aggregateQuery.data?.workflow]);

  const queueClaims =
    aggregateQuery.data?.claims
    ?? [] as Array<{ queueKind: string; entityId: number; assigneeUsername: string | null; assigneeUserId: number }>;

  const claimFor = useCallback((kind: QueueRowKind, entityId: number) => {
    const mapKind =
      kind === "promoter_request" ? "promoter"
        : kind === "spotted" ? "missed_connection"
          : kind === "gig_pending" ? "gig_pending"
            : kind;
    return queueClaims.find((c) => c.queueKind === mapKind && c.entityId === entityId);
  }, [queueClaims]);

  const claimKindFor = (kind: QueueRowKind) => {
    if (kind === "promoter_request") return "promoter";
    if (kind === "spotted") return "missed_connection";
    return kind;
  };

  const workflowFor = (row: QueueRow) => aggregateQuery.data?.workflow?.find(w => w.kind === claimKindFor(row.kind) && w.entityId === row.entityId);
  const rowsFiltered = rows.filter(row => {
    const claim = claimFor(row.kind, row.entityId);
    if (mode === "owner") {
      return (bucketFilter === "all" || bucketFilter === ownerFolder(row)) &&
        [row.title, row.meta, row.tag, row.note, row.replyEmail].join(" ").toLowerCase().includes(search.toLowerCase());
    }
    if (bucketFilter === "mine" && claim?.assigneeUserId !== user?.id) return false;
    if (bucketFilter !== "all" && bucketFilter !== "mine" && !ADMIN_QUEUE_BUCKETS.find(b => b.id === bucketFilter)?.kinds.includes(row.kind)) return false;
    if (workFilter === "unassigned" && claim) return false;
    if (["waiting", "escalated", "review"].includes(workFilter) && (workflowFor(row)?.status || "review") !== workFilter) return false;
    return `${row.title} ${row.meta} ${row.tag}`.toLowerCase().includes(search.toLowerCase());
  });
  const requestedCaseMissing = !!initialItem && focusedId === initialItem && !rows.some(row => row.id === initialItem);
  const focused = rowsFiltered.find(row => row.id === focusedId);
  useEffect(() => {
    if (focused && goBack.current?.offsetParent) goBack.current.focus();
  }, [focused?.id]);
  function returnToCases() {
    setFocusedId(null);
    requestAnimationFrame(() => selectedButton.current?.focus());
  }
  useEffect(() => {setWorkAction(null);setWorkReason("");}, [focused?.id]);
  const workflowMutation = useMutation({
    mutationFn: async ({row, status, reason}: {row: QueueRow; status: string; reason: string}) => apiRequest("POST", `/api/admin/inbox-workflow/${claimKindFor(row.kind)}/${row.entityId}`, {status, reason, version: workflowFor(row)?.version || 0}),
    onSuccess: () => { setWorkAction(null); setWorkReason(""); onQueueSuccess(); },
    onError: () => invalidateAdminQueue(qc),
  });
  const historyQuery = useQuery<Array<{status:string; reason:string; actor:string; updatedAt:string}>>({
    queryKey: ["/api/admin/inbox-workflow", focused?.kind, focused?.entityId],
    queryFn: () => adminFetch(`/api/admin/inbox-workflow/${claimKindFor(focused!.kind)}/${focused!.entityId}`),
    enabled: !!focused && !["owner_desk", "logo_request"].includes(focused.kind),
  });

  const bucketCounts = useMemo(() => {
    const base = rows;
    const counts: Record<string, number> = {
      all: base.length,
      mine: user?.id
        ? base.filter((r) => {
            const c = claimFor(r.kind, r.entityId);
            return c && c.assigneeUserId === user.id;
          }).length
        : 0,
    };
    if(mode==="owner") {
      for (const r of base) counts[ownerFolder(r)] = (counts[ownerFolder(r)] || 0) + 1;
      return counts;
    }
    for (const b of ADMIN_QUEUE_BUCKETS) {
      counts[b.id] = base.filter((r) => b.kinds.includes(r.kind)).length;
    }
    return counts;
  }, [rows, user, claimFor, mode]);

  const claimMutation = useMutation({
    mutationFn: async ({ kind, entityId, takeover }: { kind: string; entityId: number; takeover?: boolean }) => {
      const r = await apiRequest("POST", "/api/admin/queue-claims", { kind, entityId, takeover: !!takeover });
      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        throw new Error(err.error || "Claim failed");
      }
      return r.json();
    },
    onSuccess: () => invalidateAdminQueue(qc),
  });
  const releaseClaimMutation = useMutation({
    mutationFn: async ({ kind, entityId }: { kind: string; entityId: number }) => {
      const r = await apiRequest("DELETE", `/api/admin/queue-claims/${encodeURIComponent(kind)}/${entityId}`);
      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        throw new Error(err.error || "Release failed");
      }
      return r.json();
    },
    onSuccess: () => invalidateAdminQueue(qc),
  });

  const pending = approveSub.isPending || declineSub.isPending || resolveRiverBrats.isPending
    || resolveGiftingReport.isPending || rejectGifting.isPending || approveSpotted.isPending
    || removeSpotted.isPending || rejectSpotted.isPending || resolveOwnerDesk.isPending
    || resolveModeration.isPending || approvePromoter.isPending || denyPromoter.isPending
    || approveClaim.isPending || denyClaim.isPending || approveBizSub.isPending
    || denyBizSub.isPending || approveLogo.isPending || denyLogo.isPending
    || approveGig.isPending || rejectGig.isPending
    || setPlaceType.isPending || assignPlaceOwner.isPending || clearPlaceOwner.isPending
    || claimMutation.isPending || releaseClaimMutation.isPending || workflowMutation.isPending;
  const mutationError = [approveSub, declineSub, resolveRiverBrats, resolveGiftingReport, rejectGifting, approveSpotted, removeSpotted, rejectSpotted, resolveOwnerDesk, resolveModeration, approvePromoter, denyPromoter, approveClaim, denyClaim, approveBizSub, denyBizSub, approveLogo, denyLogo, approveGig, rejectGig, setPlaceType, assignPlaceOwner, clearPlaceOwner, claimMutation, releaseClaimMutation, workflowMutation].find(m => m.error)?.error;

  const btn = (label: string, color: string, onClick: () => void, outline = false) => (
    <button
      type="button"
      disabled={pending}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      style={{
        flex: 1,
        padding: "8px 14px",
        minHeight: 44,
        borderRadius: 999,
        border: outline ? `1.5px solid ${color}` : "none",
        background: outline ? "none" : color,
        color: outline ? color : "var(--z-black)",
        fontSize: 9.5,
        cursor: pending ? "wait" : "pointer",
        opacity: pending ? 0.6 : 1,
      }}
    >
      {label}
    </button>
  );

  /**
   * NEW PLACE rows announce a listing that already went live. The two things
   * that are almost always wrong on arrival are the category the member picked
   * and the fact that nobody owns it yet, so both are fixable here rather than
   * sending you to /admin to find the venue again.
   */
  const renderPlaceControls = (q: QueueRow) => {
    const place = q.place;
    if (!place) {
      return (
        <div
          style={{
            width: "100%",
            marginBottom: 10,
            padding: "9px 12px",
            borderRadius: 10,
            border: `1px solid ${C.border2}`,
            background: C.inset2,
            fontFamily: "var(--font-body)",
            fontSize: 10,
            letterSpacing: ".04em",
            color: C.faint,
            lineHeight: 1.5,
          }}
        >
          Listing not found in the directory. It may have been renamed or removed.
        </div>
      );
    }

    const typed = (ownerInputs[q.id] ?? "").trim().replace(/^@/, "");
    const submitterHandle = q.submitter?.username || "";
    const ownedBySubmitter =
      !!place.ownerId && !!q.submitter && place.ownerId === q.submitter.id;

    const label = (text: string) => (
      <span
        style={{
          fontFamily: MONO,
          fontSize: 9,
          letterSpacing: ".1em",
          textTransform: "uppercase",
          color: C.faint,
        }}
      >
        {text}
      </span>
    );

    return (
      <div
        style={{
          width: "100%",
          marginBottom: 10,
          padding: "11px 12px 12px",
          borderRadius: 12,
          border: `1px solid ${C.border2}`,
          background: C.inset2,
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          {label("This listing")}
          <a
            className="inbox-workspace__action-link"
            href={`/directory/${place.id}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            style={{
              fontSize: 9.5,
              color: C.cyan,
              textDecoration: "none",
            }}
          >
            OPEN <ArrowUpRight size={14} aria-hidden="true" />
          </a>
        </div>

        <div>
          {label("Category")}
          <select
            value={place.type}
            disabled={pending}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              e.stopPropagation();
              setPlaceType.mutate({ placeId: place.id, type: e.target.value });
            }}
            style={{
              display: "block",
              width: "100%",
              marginTop: 5,
              padding: "8px 10px",
              borderRadius: 9,
              border: `1px solid ${C.border3}`,
              background: C.inset,
              color: C.body,
              fontFamily: MONO,
              fontSize: 11,
              letterSpacing: ".04em",
              cursor: pending ? "wait" : "pointer",
            }}
          >
            {DIRECTORY_TYPES.map((t) => (
              <option key={t} value={t}>
                {DIRECTORY_TYPE_ADMIN_LABELS[t] || t}
              </option>
            ))}
          </select>
        </div>

        <div>
          {label("Owner")}
          <div style={{ marginTop: 4, fontSize: 12.5, color: place.ownerId ? C.body : C.faint }}>
            {place.ownerId
              ? `${place.ownerDisplayName || "Member"}${place.ownerUsername ? ` · @${place.ownerUsername}` : ""}`
              : "Nobody owns this yet"}
          </div>

          {submitterHandle && !place.ownerId && (
            <div
              style={{
                marginTop: 6,
                fontFamily: "var(--font-body)",
                fontSize: 9.5,
                letterSpacing: ".04em",
                lineHeight: 1.5,
                color: q.submitterClaimPending ? C.limeSoft : C.faint,
              }}
            >
              {q.submitterClaimPending
                ? `@${submitterHandle} says they run this and asked to manage it. Full claim is in Venue claims.`
                : `@${submitterHandle} said they were just adding it, not running it.`}
            </div>
          )}

          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            {submitterHandle && !ownedBySubmitter
              ? btn(
                  `ASSIGN TO @${submitterHandle}`.toUpperCase(),
                  C.green,
                  () => assignPlaceOwner.mutate({ placeId: place.id, username: submitterHandle }),
                  // Outlined unless they actually asked to run it, so handing a
                  // listing to a passer-by is never the loudest button here.
                  !q.submitterClaimPending,
                )
              : null}
            {place.ownerId
              ? btn("REMOVE OWNER", C.red, () => clearPlaceOwner.mutate(place.id), true)
              : null}
          </div>

          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <input
              value={ownerInputs[q.id] ?? ""}
              placeholder="Or assign another @handle"
              disabled={pending}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                const v = e.target.value;
                setOwnerInputs((p) => ({ ...p, [q.id]: v }));
              }}
              style={{
                flex: 1,
                minWidth: 0,
                padding: "8px 10px",
                borderRadius: 9,
                border: `1px solid ${C.border3}`,
                background: C.inset,
                color: C.body,
                fontFamily: MONO,
                fontSize: 11,
                letterSpacing: ".04em",
              }}
            />
            <button
              type="button"
              disabled={pending || !typed}
              onClick={(e) => {
                e.stopPropagation();
                if (!typed) return;
                assignPlaceOwner.mutate({ placeId: place.id, username: typed });
                setOwnerInputs((p) => ({ ...p, [q.id]: "" }));
              }}
              style={{
                padding: "8px 14px",
                borderRadius: 999,
                border: `1.5px solid ${typed ? C.green : C.border3}`,
                background: "none",
                color: typed ? C.green : C.dim,
                fontSize: 9.5,
                cursor: pending || !typed ? "default" : "pointer",
                opacity: pending ? 0.6 : 1,
              }}
            >
              ASSIGN
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderQueueRow = (q: QueueRow) => {
    const isOpen = true;
    const rejectKey = q.id;
    const claimNote = (() => {
      const c = claimFor(q.kind, q.entityId);
      return c?.assigneeUsername ? ` · claimed by @${c.assigneeUsername}` : "";
    })();
    return (
      <div key={q.id} className={`inbox-exp-queue-row${isOpen ? " is-open" : ""}`}>
        <div className="inbox-exp-queue-row__head">
          <div className="inbox-exp-queue-row__head-main">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="inbox-exp-row__foot" style={{ marginTop: 0, marginBottom: 6 }}>
              <span className="inbox-exp-tag" style={{ background: q.tagColor }}>
                {q.tag}
              </span>
            </div>
            <div className="inbox-exp-queue-row__title">{q.title}</div>
            <div className="inbox-exp-queue-row__meta">
              {q.meta}
              {q.outcome ? ` · ${q.outcome}` : ""}
              {claimNote}
            </div>
          </div>
          <span
            className="inbox-exp-queue-row__chev"
            style={{ "--inbox-exp-chev": accent } as CSSProperties}
          >
            <ChevronDown size={20} strokeWidth={2.4} />
          </span>
          </div>
        </div>
        {isOpen && (
          <div className="inbox-exp-queue-row__detail">
            {mode === "admin" && !q.readOnly && (
              <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
                {(() => {
                  const ck = claimKindFor(q.kind);
                  const c = claimFor(q.kind, q.entityId);
                  const mine = c && user?.id === c.assigneeUserId;
                  if (!c) {
                    return btn("ASSIGN TO ME", C.cyan, () =>
                      claimMutation.mutate({ kind: ck, entityId: q.entityId }),
                    );
                  }
                  if (mine) {
                    return btn("UNASSIGN ME", C.limeSoft, () =>
                      releaseClaimMutation.mutate({ kind: ck, entityId: q.entityId }),
                      true,
                    );
                  }
                  return user?.canManageTeam ? btn("TAKE OVER", C.orange, () =>
                    claimMutation.mutate({ kind: ck, entityId: q.entityId, takeover: true }),
                    true,
                  ) : <p className="inbox-workspace__note">An owner admin can reassign this case.</p>;
                })()}
              </div>
            )}
            {(() => {
              const contact = q.fields.filter(isContactField);
              return contact.length > 0 && !shownContacts[q.id] ? (
                <button type="button" className="inbox-workspace__note" style={{ display: "block", margin: "0 0 8px", padding: "7px 11px", border: `1px solid ${C.border2}`, borderRadius: 999, background: "transparent", color: C.body, fontSize: 10 }}
                  onClick={() => setShownContacts(prev => ({ ...prev, [q.id]: true }))}>
                  Show contact details
                </button>
              ) : null;
            })()}
            {q.fields.some(field => shownContacts[q.id] || !isContactField(field)) && (
              <div style={{ borderRadius: 12, overflow: "hidden", border: `1px solid ${C.border2}` }}>
                {q.fields.filter(field => shownContacts[q.id] || !isContactField(field)).map(([label, value], fi) => (
                  <div key={fi} style={{ display: "flex", gap: 10, padding: "9px 12px", background: C.inset2, borderTop: fi > 0 ? `1px solid ${C.divider}` : undefined }}>
                    <span style={{ fontFamily: MONO, fontSize: 9, letterSpacing: ".1em", color: C.faint, width: 66, flex: "none", textTransform: "uppercase", paddingTop: 1 }}>
                      {label}
                    </span>
                    <span style={{ fontSize: 13, color: C.body, flex: 1, lineHeight: 1.4 }}>{value}</span>
                  </div>
                ))}
              </div>
            )}
            {q.proofUrl && (
              <a href={q.proofUrl} target="_blank" rel="noopener noreferrer" style={{ display: "inline-block", marginTop: 10, color: C.cyan, textDecoration: "underline" }}>
                View application proof
              </a>
            )}
            {(q.note || q.body) && (
              <div style={{ marginTop: 10, background: C.inset, borderRadius: 12, padding: "11px 13px", fontSize: 12.5, color: C.muted, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>
                {q.body || q.note}
              </div>
            )}
            {q.eventClaim && <ClaimVenueEvidence id={q.entityId}/>}
            {q.attachments && q.attachments.length > 0 && (
              <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 8 }}>
                {q.attachments.map((url, ai) => (
                  <a
                    key={ai}
                    className="inbox-workspace__action-link"
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      fontSize: 10,
                      color: accent,
                      border: `1px solid ${C.border2}`,
                      borderRadius: 8,
                      padding: "6px 10px",
                      textDecoration: "none",
                    }}
                  >
                    Attachment {ai + 1} <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                ))}
              </div>
            )}
            {!q.readOnly && (workflowFor(q)?.status !== "escalated" || user?.isPrimaryOwner) && (
              <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                {q.kind === "submission" && !q.eventReview && (
                  <>
                    {btn(q.eventClaim ? "APPROVE THIS EVENT" : "APPROVE", C.green, () => approveSub.mutate(q.entityId))}
                    {btn("DECLINE", C.red, () => declineSub.mutate(q.entityId), true)}
                  </>
                )}
                {q.kind === "river_brats" && (
                  <>
                    {btn("RESOLVE REPORT", C.limeSoft, () => resolveRiverBrats.mutate(q.entityId))}
                    <div style={{ width: "100%", marginTop: 4 }}>
                      <AdminBoardReject
                        compact
                        reasonCode={rejectReasons[rejectKey] || "OFF_TOPIC"}
                        note={rejectNotes[rejectKey] || ""}
                        onReasonChange={(code) => setRejectReasons((p) => ({ ...p, [rejectKey]: code }))}
                        onNoteChange={(note) => setRejectNotes((p) => ({ ...p, [rejectKey]: note }))}
                        onReject={() => {
                          // Resolve report with board reason noted; no separate post-delete API on RB yet.
                          void apiRequest("POST", `/api/admin/river-brats/reports/${q.entityId}/resolve`, {
                            adminNotes: formatRejectNote(rejectReasons[rejectKey] || "OFF_TOPIC", rejectNotes[rejectKey] || ""),
                          }).then(() => onQueueSuccess());
                        }}
                        pending={pending}
                      />
                    </div>
                  </>
                )}
                {q.kind === "moderation" && q.modType === "NEW_DIRECTORY_LISTING" && renderPlaceControls(q)}
                {q.kind === "moderation" && btn("MARK REVIEWED", C.limeSoft, () => resolveModeration.mutate(q.entityId))}
                {q.kind === "promoter_request" && (
                  <>
                    {btn("APPROVE PROMOTER", C.green, () => approvePromoter.mutate(q.entityId))}
                    {btn("DENY", C.red, () => denyPromoter.mutate(q.entityId), true)}
                  </>
                )}
                {q.kind === "business_claim" && (
                  <>
                    {btn("APPROVE CLAIM", C.green, () => approveClaim.mutate(q.entityId))}
                    {btn("DENY", C.red, () => denyClaim.mutate(q.entityId), true)}
                  </>
                )}
                {q.kind === "business_submission" && (
                  <>
                    {btn("APPROVE VENUE", C.green, () => approveBizSub.mutate(q.entityId))}
                    {btn("DENY", C.red, () => denyBizSub.mutate(q.entityId), true)}
                  </>
                )}
                {q.kind === "logo_request" && (
                  <>
                    {btn("APPROVE LOGO", C.green, () => approveLogo.mutate(q.entityId))}
                    {btn("DENY", C.red, () => denyLogo.mutate(q.entityId), true)}
                  </>
                )}
                {q.kind === "gig_pending" && (
                  <>
                    {btn("SET LIVE", C.green, () => approveGig.mutate(q.entityId))}
                    <div style={{ width: "100%", marginTop: 4 }}>
                      <AdminBoardReject
                        compact
                        reasonCode={rejectReasons[rejectKey] || "OFF_TOPIC"}
                        note={rejectNotes[rejectKey] || ""}
                        onReasonChange={(code) => setRejectReasons((p) => ({ ...p, [rejectKey]: code }))}
                        onNoteChange={(note) => setRejectNotes((p) => ({ ...p, [rejectKey]: note }))}
                        onReject={() => rejectGig.mutate({
                          id: q.entityId,
                          reasonCode: rejectReasons[rejectKey] || "OFF_TOPIC",
                          note: rejectNotes[rejectKey] || "",
                        })}
                        pending={pending}
                      />
                    </div>
                  </>
                )}
                {q.kind === "gifting_report" && btn("RESOLVE REPORT", C.limeSoft, () => resolveGiftingReport.mutate(q.entityId))}
                {q.kind === "gifting_flagged" && (
                  <div style={{ width: "100%" }}>
                    <AdminBoardReject
                      compact
                      reasonCode={rejectReasons[rejectKey] || "OFF_TOPIC"}
                      note={rejectNotes[rejectKey] || ""}
                      onReasonChange={(code) => setRejectReasons((p) => ({ ...p, [rejectKey]: code }))}
                      onNoteChange={(note) => setRejectNotes((p) => ({ ...p, [rejectKey]: note }))}
                      onReject={() => rejectGifting.mutate({
                        id: q.entityId,
                        reasonCode: rejectReasons[rejectKey] || "OFF_TOPIC",
                        note: rejectNotes[rejectKey] || "",
                      })}
                      pending={pending}
                    />
                  </div>
                )}
                {q.kind === "spotted" && (
                  <>
                    {btn("RESOLVE / CLEAR", C.green, () => approveSpotted.mutate(q.entityId))}
                    <div style={{ width: "100%", marginTop: 4 }}>
                      <AdminBoardReject
                        compact
                        reasonCode={rejectReasons[rejectKey] || "OFF_TOPIC"}
                        note={rejectNotes[rejectKey] || ""}
                        onReasonChange={(code) => setRejectReasons((p) => ({ ...p, [rejectKey]: code }))}
                        onNoteChange={(note) => setRejectNotes((p) => ({ ...p, [rejectKey]: note }))}
                        onReject={() => rejectSpotted.mutate({
                          id: q.entityId,
                          reasonCode: rejectReasons[rejectKey] || "OFF_TOPIC",
                          note: rejectNotes[rejectKey] || "",
                        })}
                        pending={pending}
                      />
                    </div>
                  </>
                )}
                {q.kind === "owner_desk" && (
                  <>
                    {q.replyEmail
                      ? btn("REPLY BY EMAIL", C.purple, () => {
                          window.location.href = `mailto:${q.replyEmail}?subject=${encodeURIComponent(`Re: ${q.title}`)}`;
                        })
                      : null}
                    {q.management ? btn("REVIEW IN MANAGE",C.cyan,()=>{
                      const task=q.management!;
                      closeSheet();
                      navigate(manageHref(task.section), { state:{fromDrawer:true,workFocus:task.focus} });
                    },true) : btn("MARK DONE", C.green, () => resolveOwnerDesk.mutate(q), true)}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };


  const queueScopeClass =
    mode === "admin" ? "inbox-exp-admin" : mode === "owner" ? "inbox-exp-owner" : undefined;

  const loading = useAggregate ? aggregateQuery.isPending || (mode === "owner" && (ownerQuery.isPending || logoQuery.isPending)) : mode === "owner" ? ownerQuery.isPending || logoQuery.isPending : [subsQuery, giftingQuery, spottedQuery, riverBratsQuery, moderationQuery, claimsQuery, bizSubsQuery, gigsQuery].some(q => q.isPending && q.fetchStatus === "fetching");
  const workCount = (status: string) => rows.filter(r => (workflowFor(r)?.status || "review") === status).length;
  const resetFilters = () => {setFocusedId(null); setSearch(""); setBucketFilter("all"); setWorkFilter("all");};
  return (
    <div className={`${queueScopeClass} inbox-workspace`}>
      <div className="inbox-workspace__toolbar">
        <label className="inbox-workspace__search">
          <input aria-label="Find a case" type="search" value={search} onChange={e=>{setFocusedId(null); setSearch(e.target.value);}} placeholder="Find a case" />
        </label>
        <label>
          <select aria-label="Case category" value={bucketFilter} onChange={e=>{setFocusedId(null); setBucketFilter(e.target.value);}}>
            <option value="all">All categories ({rows.length})</option>
            {mode==="owner" ? Object.entries(ownerFolders).map(([id,label])=>
              <option key={id} value={id}>{label} ({bucketCounts[id] || 0})</option>) : <>
              {!completed && <option value="mine">Assigned to me ({bucketCounts.mine})</option>}
              {ADMIN_QUEUE_BUCKETS.map(b=><option key={b.id} value={b.id}>{b.label} ({bucketCounts[b.id] || 0})</option>)}
            </>}
          </select>
        </label>
        {!completed && mode==="admin" && <label>
          <select aria-label="Review status" value={workFilter} onChange={e=>{setFocusedId(null); setWorkFilter(e.target.value);}}>
            <option value="all">All statuses</option>
            <option value="review">Needs review ({workCount("review")})</option>
            <option value="waiting">Waiting ({workCount("waiting")})</option>
            <option value="escalated">Owner decision ({workCount("escalated")})</option>
            <option value="unassigned">Unassigned</option>
          </select>
        </label>}
      </div>
      {!completed && mode === "admin" && <div className="inbox-workspace__jumps" role="group" aria-label="Assignment filters">
        <button type="button" aria-pressed={bucketFilter === "mine"} onClick={() => {
          setFocusedId(null); setBucketFilter(bucketFilter === "mine" ? "all" : "mine"); setWorkFilter("all");
        }}>Assigned to me ({bucketCounts.mine || 0})</button>
        <button type="button" aria-pressed={workFilter === "unassigned"} onClick={() => {
          setFocusedId(null); setBucketFilter("all"); setWorkFilter(workFilter === "unassigned" ? "all" : "unassigned");
        }}>Unassigned</button>
      </div>}
      {failedSources.length > 0 && <div role="alert" className="inbox-exp-alert inbox-exp-alert--error">Could not load {failedSources.join(", ")}. This is not an empty queue. <button type="button" onClick={()=>{void qc.refetchQueries({type:"active"});}}>Retry</button></div>}
      {mutationError && !(focused?.eventReview && (mutationError===approveSub.error || mutationError===declineSub.error)) && <div role="alert" className="inbox-exp-alert inbox-exp-alert--error">{mutationError instanceof Error ? mutationError.message : "The action could not be saved. Please retry."}</div>}
      {loading ? <div className="inbox-exp-empty" role="status">Loading your workspace…</div> : requestedCaseMissing && !failedSources.length ? (
        <div className="inbox-workspace__empty" role="status">
          <h3>This case is no longer in this queue.</h3>
          <button type="button" onClick={resetFilters}>Show open cases</button>
        </div>
      ) : rowsFiltered.length === 0 ? <div className="inbox-workspace__empty"><h3>{failedSources.length ? "Some work is unavailable." : rows.length ? "No matching cases." : completed ? "No recent decisions." : "You're caught up."}</h3><p>{rows.length ? "Try another category or status." : "New work will appear here. No empty categories to work through."}</p>{rows.length > 0 && <button type="button" onClick={resetFilters}>Clear filters</button>}</div> : <div className="inbox-workspace__split" data-selected={!!focused}>
        <section className="inbox-workspace__queue" aria-label="Case list">
          <div className="inbox-workspace__queue-heading">
            {rowsFiltered.length} {completed ? "recent decision" : "open case"}{rowsFiltered.length === 1 ? "" : "s"}
          </div>
          {rowsFiltered.map(row=>{
            const assigned = claimFor(row.kind,row.entityId)?.assigneeUsername;
            const workflow = workflowFor(row);
            const escalation = mode === "owner" && workflow?.status === "escalated" && workflow.reason ? workflow : null;
            const hoursWaiting = escalation ? Math.max(0, Math.floor((Date.now() - new Date(escalation.updatedAt).getTime()) / 3600000)) : 0;
            return <button key={row.id} type="button" aria-pressed={focused?.id===row.id}
              className={focused?.id===row.id ? "is-selected" : ""}
              onClick={e=>{selectedButton.current=e.currentTarget; setFocusedId(row.id); setWorkAction(null); setWorkReason("");}}>
              <span className="inbox-workspace__case-kind">{row.tag}
                <small>{row.outcome || workflowFor(row)?.status || "Review"}</small>
              </span>
              <strong>{escalation ? escalation.reason : row.title}</strong>
              {escalation && <span>{row.title} · {hoursWaiting < 1 ? "Less than an hour waiting" : hoursWaiting + "h waiting"}</span>}
              <span>{row.meta} · {assigned ? "@"+assigned : mode==="owner" ? "Private" : "Unassigned"}</span>
            </button>;
          })}
        </section>
        {focused && <section className="inbox-workspace__detail" aria-label="Selected case">
          <button type="button" ref={goBack} className="inbox-workspace__return" onClick={returnToCases}>‹ Back to cases</button>
          {focused.eventReview && (workflowFor(focused)?.status !== "escalated" || user?.isPrimaryOwner) &&
            <EventReview event={focused.eventReview} pending={pending} back={returnToCases}
              approve={()=>approveSub.mutate(focused.entityId)} decline={()=>declineSub.mutate(focused.entityId)}
              error={approveSub.isError && approveSub.variables===focused.entityId
                ? parseApiError(approveSub.error,"Publication not confirmed. Check the queue and try again.")
                : declineSub.isError && declineSub.variables===focused.entityId ? "Decision not confirmed. Check the queue and try again." : undefined}/>}
          {focused.eventReview ? <details key={focused.id} className="inbox-workspace__history">
            <summary>Assignment and submission details</summary>{renderQueueRow(focused)}
          </details> : renderQueueRow(focused)}
          {focused.kind==="owner_desk" && focused.memberConversation && <ReportConversation key={focused.id} id={focused.entityId} owner/>}
          {!completed && !["owner_desk","logo_request"].includes(focused.kind) && <div className="inbox-workspace__workflow">
            {workflowFor(focused)?.reason && <p><b>{workflowFor(focused)?.status === "escalated" ? "Owner decision requested" : "Waiting on"}:</b> {workflowFor(focused)?.reason}</p>}
            {workflowFor(focused)?.status === "escalated" && !user?.isPrimaryOwner ? <p>Only the primary owner can decide or return this case to review.</p> : <>
            <div className="inbox-workspace__jumps"><button type="button" disabled={pending} onClick={()=>{setWorkAction("waiting");setWorkReason("");}}>Mark waiting</button><button type="button" disabled={pending} onClick={()=>{setWorkAction("escalated");setWorkReason("");}}>Escalate to owner</button>{workflowFor(focused)?.status && workflowFor(focused)?.status !== "review" && <button type="button" disabled={pending} onClick={()=>workflowMutation.mutate({row:focused,status:"review",reason:"Returned to review"})}>Return to review</button>}</div>
            {workAction && <form onSubmit={e=>{e.preventDefault();workflowMutation.mutate({row:focused,status:workAction,reason:workReason});}}><label>Reason and next step<textarea required maxLength={2000} value={workReason} onChange={e=>setWorkReason(e.target.value)} /></label><p>This records an internal handoff. It does not message the submitter.</p><div className="inbox-workspace__jumps"><button type="button" onClick={()=>setWorkAction(null)}>Cancel</button><button type="submit" disabled={pending || !workReason.trim()}>Save {workAction === "waiting" ? "waiting status" : "escalation"}</button></div></form>}</>}
          </div>}
          {historyQuery.isError && <p role="alert" className="inbox-workspace__note">Case history could not load.</p>}
          {!!historyQuery.data?.length && <details key={focused.id} className="inbox-workspace__history"><summary>Case history ({historyQuery.data.length})</summary>{historyQuery.data.map((entry,i)=><div key={i}><b>{entry.status} · @{entry.actor}</b><time>{ts(entry.updatedAt)}</time><p>{entry.reason}</p></div>)}</details>}
        </section>}
      </div>}
      <details className="inbox-workspace__access">
        <summary>Your access</summary>
        <p>{user?.isPrimaryOwner ? "You can review shared work, escalations and private owner messages."
          : user?.canManageTeam ? "You can manage the team and review shared cases."
          : "You can review shared cases. A team manager can reassign cases."} Personal messages stay private.</p>
        <p>{completed ? "History includes recent decisions only." : "Cases stay open until resolved."}</p>
      </details>
    </div>
  );
}
