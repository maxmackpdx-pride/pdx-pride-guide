import { TERMINAL_GIFTING } from "@shared/boardModeration";
import { confirmSheet } from "@/components/ConfirmSheet";
import { Sprout } from "lucide-react";
import { roomToast } from "@/lib/roomToast";
import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ActiveDrawer } from "@/components/home/DrawerHistory";
import { usePageSeo } from "@/hooks/usePageSeo";
import { useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest, parseApiError } from "@/lib/queryClient";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/hooks/use-toast";
import BoardLoadingState from "@/components/BoardLoadingState";
import { DAY_SORT_ORDER, EVENT_WEEK_DAYS } from "@shared/eventWeek";
import { publicHttpUrl } from "@shared/safeHttpUrl";
import { findSubmissionMatches, type SubmissionMatchCandidate } from "@shared/submissionMatch";
import UsernameAutocomplete from "@/components/UsernameAutocomplete";
import {
  Shield, CheckCircle, XCircle, Eye, EyeOff, Lock,
  ToggleLeft, ToggleRight, Pencil, X, Briefcase, Users, UserCircle, Search, RefreshCw,
} from "lucide-react";
import ImageUploader from "@/components/ImageUploader";
import AdminLoadError from "@/components/admin/AdminLoadError";
import AdminQSearchPairing from "@/components/admin/AdminQSearchPairing";
import AdminBoardReject from "@/components/admin/AdminBoardReject";
import { type BoardRejectTarget, type OwnerDeskItem } from "@/components/admin/admin-queue-types";
import AdminUserIdentity, { type AdminUserProfile } from "@/components/admin/AdminUserIdentity";
import { type AdminView } from "@/components/admin/AdminShell";
import HubV2Shell from "@/components/hub/HubV2Shell";
import { ADMIN_VIEW_META, type AdminViewKey } from "@/components/hub/HubShell";
import AdManager from "@/components/admin/ads/AdManager";
import type { HubSection } from "@/components/hub/types";
import AdminOverview, { AdminPushPanel, type AttentionItem, type QueueBreakdown } from "@/components/admin/AdminOverview";
import { useTheme } from "@/context/ThemeContext";
import { useInboxSheet, type InboxSheetOpenOpts } from "@/context/InboxSheetContext";
import { isMissingEventFlyer, eventPosterSrc } from "@/lib/eventPoster";
import { ADMISSION_OPTIONS } from "@shared/admission";
import {
  EVENT_TYPE_PICKER_LABELS,
  jsonTagToSubmitLabel,
  jsonTagsToSubmitLabels,
  submitLabelsToJsonTags,
} from "@shared/eventTypeTags";
import { Button, Badge } from "@/components/ds";
import "@/components/dashboard/dashboard.css";
import "@/components/admin/admin-panel.css";

interface Submission {
  id: number;
  type: string;
  eventId: number | null;
  title: string;
  description: string;
  venueName: string;
  address: string | null;
  neighborhood: string | null;
  dayOfWeek: string | null;
  dateStart: string;
  dateEnd: string;
  submitterName: string;
  submitterEmail: string;
  submitterOrg: string | null;
  claimReason: string | null;
  status: string;
  approvals: string;
  adminNotes: string | null;
  createdAt: string;
  submitterProfile?: AdminUserProfile | null;
}

interface AdminEvent {
  id: number;
  title: string;
  description: string;
  venueName: string;
  address: string | null;
  neighborhood: string | null;
  lat: number | null;
  lng: number | null;
  dayOfWeek: string;
  dateStart: string;
  dateEnd: string;
  ageRequirement: string;
  admission: string;
  ticketUrl: string | null;
  posterImageUrl: string | null;
  accentColor: string | null;
  eventTypes: string;
  isClaimable: boolean;
  isHouseParty: boolean;
  isPrivate: boolean;
  isSexPositive: boolean;
  nudityOk: boolean;
  status: string;
  source: string;
  submittedBy: string | null;
  claimedBy: string | null;
  submittedByProfile?: AdminUserProfile | null;
  claimedByProfile?: AdminUserProfile | null;
}

interface ModerationRequest {
  id: number;
  type: "CLAIM" | "REMOVE" | "FLAGGED_BY_OWNER";
  eventId: number;
  eventTitle?: string;
  proof: string;
  requesterEmail: string;
  requesterName: string;
  status: string;
  createdAt: string;
  adminNotes?: string;
}

interface PromoterRequest extends AdminUserProfile {
  id: number;
  eventId: number | null;
  eventTitle: string | null;
  claimReason: string | null;
  ticketUrl: string | null;
  submitterOrg: string | null;
  requestedAt: string;
  promoterStatus?: string;
}

interface TalentRequest extends AdminUserProfile {
  id: number;
  eventId: number;
  eventTitle: string;
  role: string;
  createdAt: string;
}

interface AdminGig {
  id: number;
  postType: "POSTING_GIG" | "LOOKING_FOR_WORK";
  title: string;
  name: string;
  contactEmail: string;
  description: string;
  skills: string | null;
  compensation: string | null;
  location: string | null;
  isRemote: boolean;
  status: string;
  createdAt: string;
  userId?: number | null;
  eventLink?: { eventId: number; occurrenceDate: string } | null;
  username?: string;
  displayName?: string | null;
  posterPhotoUrl?: string | null;
  avatarChoice?: number;
  posterAvatarRing?: string | null;
}

interface AdminUser extends AdminUserProfile {
  id: number;
  promoterStatus: string;
  subAdmin: boolean;
  googleLinked: boolean;
  status: string;
  createdAt: string;
  isOwner: boolean;
  communityStandardsVersion?: string | null;
  communityStandardsAgreedAt?: string | null;
  communityStandardsDeclinedAt?: string | null;
  accountStatus?: string | null;
  suspendReasonLabel?: string | null;
  suspendUntil?: string | null;
  shadowBanned?: boolean;
  shadowBanReasonLabel?: string | null;
  shadowBanUntil?: string | null;
}

type AdminTab = AdminView | "push";
type EventStatusFilter = "all" | "LIVE" | "HIDDEN" | "unclaimed" | "missing_flyer" | "user_submitted" | "has_checkins";
type EventSort =
  | "day_time"
  | "start_asc"
  | "start_desc"
  | "title_az"
  | "venue_az"
  | "unclaimed_first"
  | "missing_flyer_first"
  | "id_desc";

const EVENT_SORT_OPTIONS: Array<{ key: EventSort; label: string }> = [
  { key: "day_time", label: "Day · start time" },
  { key: "start_asc", label: "Start soonest" },
  { key: "start_desc", label: "Start latest" },
  { key: "title_az", label: "Title A to Z" },
  { key: "venue_az", label: "Venue A to Z" },
  { key: "unclaimed_first", label: "Unclaimed first" },
  { key: "missing_flyer_first", label: "Missing flyer first" },
  { key: "id_desc", label: "Newest id first" },
];

const ADMIN_VIEWS: AdminTab[] = ["overview", "events", "gigs", "promoters", "venue-claims", "users", "team", "ads", "push", "qsearch"];

function inboxSheetOptsFromLegacyTab(rawTab: string | null): InboxSheetOpenOpts | null {
  if (!rawTab) return null;
  if (rawTab === "queue" || rawTab === "inbox") return { view: "inbox", account: "admin" };
  if (rawTab === "analytics" || rawTab === "stats") return { view: "stats" };
  if (rawTab === "owner") return { view: "inbox", account: "owner" };
  return null;
}

interface SiteAdminMember extends AdminUserProfile {
  userId: number;
  source: "env" | "granted";
  protected: boolean;
  grantedAt: string;
  grantedByUsername: string | null;
  note: string | null;
  lastActivityAt?: string | null;
  lastActivityLabel?: string | null;
}

const SITE_ADMIN_GIG_TITLE = "Site Admins Needed: Zaylist";
const SITE_ADMIN_GIG_OWNER = "tucker_pdmax";
const adminFieldClass = "w-full px-3 py-2 text-white text-sm border border-white/20 bg-black focus:outline-none focus:border-yellow-400";

/** Stored eventTypes is a JSON string of canonical tags (e.g. '["KINK"]'). */
function parseStoredEventTypes(raw: string | null | undefined): string[] {
  try {
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === "string") : [];
  } catch {
    return [];
  }
}

/** Toggle one picker label in a stored eventTypes JSON string, keeping tags the picker does not know. */
function toggleStoredEventType(raw: string | null | undefined, label: string): string {
  const stored = parseStoredEventTypes(raw);
  const knownLabels = jsonTagsToSubmitLabels(stored);
  const unknownTags = stored.filter(t => jsonTagToSubmitLabel(t) === null);
  const nextLabels = knownLabels.includes(label)
    ? knownLabels.filter(l => l !== label)
    : [...knownLabels, label];
  return JSON.stringify([...submitLabelsToJsonTags(nextLabels), ...unknownTags]);
}

type AdminAccess = {
  canManageTeam: boolean;
  canViewUsers: boolean;
  canManageCatalog: boolean;
  canPush: boolean;
  isPrimaryOwner: boolean;
};

function allowedTab(tab: string | null, access: AdminAccess): AdminTab {
  if (!ADMIN_VIEWS.includes(tab as AdminTab)) return "overview";
  if (tab === "team" && !access.canManageTeam) return "overview";
  if (tab === "users" && !access.canViewUsers) return "overview";
  if (tab === "push" && !access.canPush) return "overview";
  if ((tab === "events" || tab === "gigs") && !access.canManageCatalog) return "overview";
  if ((tab === "qsearch" || tab === "ads") && !access.isPrimaryOwner) return "overview";
  return tab as AdminTab;
}

async function fetchAdminSession() {
  const response = await fetch("/api/admin/me", { credentials: "include" });
  return response.ok ? response.json() : null;
}

function adminPushErrorDescription(error: unknown) {
  const fallback = parseApiError(error, "Push test failed.");
  const message = error instanceof Error ? error.message : "";
  const match = message.match(/^\d{3}:\s*(\{[\s\S]*\})$/);
  if (!match) return fallback;

  try {
    const body = JSON.parse(match[1]) as { error?: string; hint?: string };
    return body.hint ? `${body.error || fallback} ${body.hint}` : fallback;
  } catch {
    return fallback;
  }
}

export default function Admin() {
  const {user} = useAuth();
  // Drop the previous account's drafts, directory results and selection on any permission change.
  const identity = [user?.id, user?.isAdmin, user?.isSuperAdmin, user?.isPrimaryOwner,
    user?.canManageTeam, user?.canViewUsers, user?.canPush, user?.canManageCatalog].join("/");
  return <AdminWorkspace key={identity} />;
}

function AdminWorkspace() {
  usePageSeo("Admin | Zaylist", "Site administration panel.");
  const { toast } = useToast();
  const { user, loading: authLoading, logout } = useAuth();
  const { openSheet } = useInboxSheet();
  const { calmMode, toggleCalmMode } = useTheme();
  const [, navigate] = useLocation();
  const [authenticated, setAuthenticated] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [adminName, setAdminName] = useState("Admin1");
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");


  const [boardRejectReasons, setBoardRejectReasons] = useState<Record<string, string>>({});
  const [boardRejectNotes, setBoardRejectNotes] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<Partial<AdminEvent>>({});
  const [assignHostByEvent, setAssignHostByEvent] = useState<Record<number, string>>({});
  const [assignOwnerByBusiness, setAssignOwnerByBusiness] = useState<Record<number, string>>({});
  const [directoryFilter, setDirectoryFilter] = useState("");
  const [directoryOwnerFilter, setDirectoryOwnerFilter] = useState<"all" | "owned" | "unowned">("all");
  const [editingGigId, setEditingGigId] = useState<number | null>(null);
  const [gigEditForm, setGigEditForm] = useState<Partial<AdminGig>>({});
  const [gigEventLinkEdit, setGigEventLinkEdit] = useState({ eventId: "", occurrenceDate: "" });
  const [eventSearch, setEventSearch] = useState("");
  const [eventStatusFilter, setEventStatusFilter] = useState<EventStatusFilter>("all");
  const [eventSort, setEventSort] = useState<EventSort>("day_time");
  /** Bulk catalog ops: dry-run preview then confirm (server caps batch size). */
  const [bulkEventIds, setBulkEventIds] = useState<number[]>([]);
  const [bulkAction, setBulkAction] = useState<"hide" | "claimable_on" | "claimable_off">("hide");
  const [bulkPreview, setBulkPreview] = useState<any>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [adminGlobalSearchQ, setAdminGlobalSearchQ] = useState("");
  const [adminGlobalSearchResults, setAdminGlobalSearchResults] = useState<any | null>(null);
  const [adminGlobalSearching, setAdminGlobalSearching] = useState(false);
  const [teamIdentifier, setTeamIdentifier] = useState("");
  const [teamNote, setTeamNote] = useState("");
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [isPrimaryOwner, setIsPrimaryOwner] = useState(false);
  const [canManageTeam, setCanManageTeam] = useState(false);
  const [canViewUsers, setCanViewUsers] = useState(false);
  const [canPush, setCanPush] = useState(false);
  const [canManageCatalog, setCanManageCatalog] = useState(false);
  const access = useMemo(() => ({canManageTeam, canViewUsers, canManageCatalog, canPush, isPrimaryOwner}),
    [canManageTeam, canViewUsers, canManageCatalog, canPush, isPrimaryOwner]);
  const [userSearchQ, setUserSearchQ] = useState("");
  const [userSearchResults, setUserSearchResults] = useState<Array<AdminUserProfile & { id: number; promoterStatus: string | null; subAdmin: boolean }>>([]);
  const [userSearching, setUserSearching] = useState(false);
  const [allUsersFilter, setAllUsersFilter] = useState("");
  const [fixUsernameTarget, setFixUsernameTarget] = useState<{ id: number; current: string } | null>(null);
  const [fixUsernameValue, setFixUsernameValue] = useState("");
  const [messageTarget, setMessageTarget] = useState<{
    username: string;
    displayName?: string | null;
    /** guide = shared Zaylist inbox; personal = logged-in admin’s own inbox. */
    as: "guide" | "personal";
  } | null>(null);
  const [messageBody, setMessageBody] = useState("");
  const [messageSending, setMessageSending] = useState(false);


  const applySession = useCallback((session: Partial<AdminAccess> & {
    isAdmin?: boolean; isSuperAdmin?: boolean; username?: string; displayName?: string | null;
  } | null) => {
    const granted = session?.isAdmin === true;
    setAuthenticated(granted);
    setAdminName(session?.displayName || session?.username || "Admin");
    setIsSuperAdmin(granted && !!session.isSuperAdmin);
    setIsPrimaryOwner(granted && !!session.isPrimaryOwner);
    setCanManageTeam(granted && !!session.canManageTeam);
    setCanViewUsers(granted && !!session.canViewUsers);
    setCanPush(granted && !!session.canPush);
    setCanManageCatalog(granted && !!session.canManageCatalog);
    setSessionReady(true);
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (user?.isAdmin) {
      applySession(user);
      return;
    }
    let cancelled = false;
    void fetchAdminSession().catch(() => null).then(session => {
      if (!cancelled) applySession(session);
    });
    return () => { cancelled = true; };
  }, [authLoading, user, applySession]);

  const activeDrawer = useContext(ActiveDrawer);
  const syncAdminTabFromUrl = useCallback(() => {
    // A Back into the Hub may already have changed the URL before unmount.
    if (!activeDrawer || !/^\/admin\/?$/.test(window.location.pathname)) return;
    const rawTab = new URLSearchParams(window.location.search).get("tab");
    if (rawTab === "owner" && !isPrimaryOwner) {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", "overview");
      window.history.replaceState(window.history.state, "", url.toString());
      setActiveTab("overview");
      return;
    }
    const sheetOpts = inboxSheetOptsFromLegacyTab(rawTab);
    if (sheetOpts) {
      setActiveTab("overview");
      const url = new URL(window.location.href);
      url.searchParams.set("tab", "overview");
      window.history.replaceState(window.history.state, "", url.toString());
      openSheet(sheetOpts);
      return;
    }
    const tab = allowedTab(rawTab, access);
    setActiveTab(tab);
    if (rawTab && rawTab !== tab) {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", "overview");
      window.history.replaceState(window.history.state, "", url.toString());
    }
  }, [activeDrawer, isPrimaryOwner, access, openSheet]);

  useEffect(() => {
    if (!authenticated) return;
    syncAdminTabFromUrl();
  }, [authenticated, syncAdminTabFromUrl]);

  // Stay on /admin for overview - never bounce to /dashboard?section=admin.
  // That path + HubV2's admin→/admin redirect caused a history.pushState storm.

  useEffect(() => {
    if (!authenticated) return;
    const onPopState = () => syncAdminTabFromUrl();
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [authenticated, syncAdminTabFromUrl]);

  useEffect(() => {
    if (!authenticated) return;
    queryClient.invalidateQueries({ queryKey: ["/api/admin/metrics"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/submissions"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/promoter-requests"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/talent-requests"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/gifting"] });
    if (isPrimaryOwner) {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/owner-desk"] });
    }
    queryClient.invalidateQueries({ queryKey: ["/api/admin/moderation"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/gigs"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/missed-connections"] });
  }, [authenticated, isPrimaryOwner]);

  const purgeQaMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/admin/users/purge-qa", {}),
    onSuccess: async (res) => {
      const data = await res.json();
      queryClient.invalidateQueries({ queryKey: ["/api/admin"] });
      toast({
        title: "QA accounts purged",
        description: data.deleted
          ? `Removed ${data.deleted}: ${(data.usernames || []).join(", ")}`
          : "No QA test accounts found.",
      });
    },
    onError: (err: unknown) => {
      toast({
        title: "Purge failed",
        description: parseApiError(err, "Could not purge QA accounts."),
        variant: "destructive",
      });
    },
  });

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    await apiRequest("POST", "/api/admin/login", { username, password })
      .then(response => response.json())
      .then(async () => {
        const session = await fetchAdminSession();
        if (!session?.isAdmin) throw new Error("Admin access required");
        applySession(session);
        setPasswordError(false);
      })
      .catch(() => setPasswordError(true));
  };

  const invalidateInboxQueries = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/admin/submissions"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/promoter-requests"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/talent-requests"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/moderation"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/gifting"] });
    if (isPrimaryOwner) {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/owner-desk"] });
    }
    queryClient.invalidateQueries({ queryKey: ["/api/admin/missed-connections"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/gigs"] });
    queryClient.invalidateQueries({ queryKey: ["/api/gigs"] });
    queryClient.invalidateQueries({ queryKey: ["/api/gifting"] });
    queryClient.invalidateQueries({ queryKey: ["/api/missed-connections"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/pending-count"] });
  };

  const { data: submissions = [], isLoading: subLoading, isError: subError, refetch: refetchSubs } = useQuery<Submission[]>({
    queryKey: ["/api/admin/submissions", "all"],
    queryFn: () => apiRequest("GET", "/api/admin/submissions?all=true").then(r => r.json()),
    enabled: authenticated,
  });

  const { data: events = [], isLoading: eventsLoading, isError: eventsError, refetch: refetchEvents } = useQuery<AdminEvent[]>({
    queryKey: ["/api/admin/events"],
    queryFn: () => apiRequest("GET", "/api/admin/events").then(r => r.json()),
    enabled: authenticated,
  });

  const { data: attendanceSummaries = {} } = useQuery<Record<string, { count: number }>>({
    queryKey: ["/api/events/attendance-summaries"],
    queryFn: () => apiRequest("GET", "/api/events/attendance-summaries").then(r => r.json()),
    enabled: authenticated && activeTab === "events",
    staleTime: 60_000,
  });

  const { data: modRequests = [], isLoading: modLoading, isError: modError, refetch: refetchMod } = useQuery<ModerationRequest[]>({
    queryKey: ["/api/admin/moderation", "all"],
    queryFn: () => apiRequest("GET", "/api/admin/moderation?all=true").then(r => r.json()),
    enabled: authenticated,
  });

  const { data: gigs = [], isLoading: gigsLoading, isError: gigsError, refetch: refetchGigs } = useQuery<AdminGig[]>({
    queryKey: ["/api/admin/gigs"],
    enabled: authenticated,
  });

  const { data: missedAdmin = [], isLoading: missedLoading, isError: missedError, refetch: refetchMissed } = useQuery<any[]>({
    queryKey: ["/api/admin/missed-connections"],
    queryFn: () => apiRequest("GET", "/api/admin/missed-connections").then(r => r.json()),
    enabled: authenticated,
  });

  const { data: giftingAdmin = { posts: [], reports: [] }, isLoading: giftingLoading, isError: giftingError, refetch: refetchGifting } = useQuery<any>({
    queryKey: ["/api/admin/gifting"],
    enabled: authenticated,
  });

  const { data: riverBratsReports = [], refetch: refetchRiverBratsReports } = useQuery<any[]>({
    queryKey: ["/api/admin/river-brats/reports"],
    queryFn: () => apiRequest("GET", "/api/admin/river-brats/reports").then(r => r.json()),
    enabled: authenticated,
  });

  const { data: ownerDesk = [], isLoading: ownerDeskLoading, isError: ownerDeskError, refetch: refetchOwnerDesk } = useQuery<OwnerDeskItem[]>({
    queryKey: ["/api/admin/owner-desk"],
    queryFn: () => apiRequest("GET", "/api/admin/owner-desk").then(r => r.json()),
    enabled: authenticated && isPrimaryOwner,
    refetchInterval: 90_000,
  });

  const ownerDeskCount = ownerDesk.filter(i => i.status === "OPEN").length;

  const { data: pendingAdmin, isError: queueUnavailable, refetch: reloadQueue } = useQuery<{ count: number; ownerCount?: number; breakdown?: QueueBreakdown }>({
    queryKey: ["/api/admin/pending-count", user?.id],
    queryFn: () => apiRequest("GET", "/api/admin/pending-count").then(r => r.json()),
    enabled: authenticated,
    refetchInterval: 90_000,
  });
  const pendingCount = pendingAdmin?.count;
  const ownerCount = isPrimaryOwner ? (pendingAdmin?.ownerCount ?? ownerDeskCount) : 0;

  const { data: pushStatus, isError: pushFailed, refetch: refetchPushStatus } = useQuery<{
    configured: boolean;
    totalActiveSubscriptions: number;
    myDeviceSubscriptions: number;
  }>({
    queryKey: ["/api/admin/push-status"],
    queryFn: () => apiRequest("GET", "/api/admin/push-status").then(r => r.json()),
    enabled: authenticated && canPush,
    refetchInterval: 120_000,
  });

  const testPushMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/push/test", {}),
    onSuccess: async (res) => {
      const data = await res.json();
      toast({ title: "Test push sent", description: `Delivered to ${data.sent} device(s).` });
      refetchPushStatus();
    },
    onError: (err: unknown) => {
      toast({ title: "Push test failed", description: adminPushErrorDescription(err), variant: "destructive" });
    },
  });

  const { data: promoterRequests = [], isLoading: promotersLoading, isError: promotersError, refetch: refetchPromoters } = useQuery<PromoterRequest[]>({
    queryKey: ["/api/admin/promoter-requests"],
    queryFn: () => apiRequest("GET", "/api/admin/promoter-requests").then(r => r.json()),
    enabled: authenticated,
  });

  const { data: talentRequests = [], isLoading: talentLoading, isError: talentError, refetch: refetchTalent } = useQuery<TalentRequest[]>({
    queryKey: ["/api/admin/talent-requests"],
    queryFn: () => apiRequest("GET", "/api/admin/talent-requests").then(r => r.json()),
    enabled: authenticated,
  });

  const { data: teamAdmins = [], isLoading: teamLoading, isError: teamError, refetch: refetchTeam } = useQuery<SiteAdminMember[]>({
    queryKey: ["/api/admin/team"],
    queryFn: () => apiRequest("GET", "/api/admin/team").then(r => r.json()),
    enabled: authenticated && canManageTeam,
  });

  const { data: businessClaims = [], isLoading: businessClaimsLoading, isError: businessClaimsError, refetch: refetchBusinessClaims } = useQuery<any[]>({
    queryKey: ["/api/admin/business-claims"],
    queryFn: () => apiRequest("GET", "/api/admin/business-claims").then(r => r.json()),
    enabled: authenticated,
  });

  const { data: businessSubmissions = [], isLoading: businessSubmissionsLoading, isError: businessSubmissionsError, refetch: refetchBusinessSubmissions } = useQuery<any[]>({
    queryKey: ["/api/admin/business-submissions"],
    queryFn: () => apiRequest("GET", "/api/admin/business-submissions").then(r => r.json()),
    enabled: authenticated,
  });

  const { data: businessLogoRequests = [], isLoading: businessLogoRequestsLoading, isError: businessLogoRequestsError, refetch: refetchBusinessLogoRequests } = useQuery<any[]>({
    queryKey: ["/api/admin/business-logo-requests"],
    queryFn: () => apiRequest("GET", "/api/admin/business-logo-requests").then(r => r.json()),
    enabled: authenticated && isPrimaryOwner,
  });

  type AdminDirectoryBusiness = {
    id: number;
    name: string;
    type: string;
    neighborhood: string | null;
    address: string | null;
    active: boolean;
    ownerId: number | null;
    ownerProfile: AdminUserProfile | null;
  };

  const {
    data: adminDirectory = [],
    isLoading: adminDirectoryLoading,
    isError: adminDirectoryError,
    refetch: refetchAdminDirectory,
  } = useQuery<AdminDirectoryBusiness[]>({
    queryKey: ["/api/admin/directory"],
    queryFn: () => apiRequest("GET", "/api/admin/directory").then(r => r.json()),
    enabled: authenticated && activeTab === "venue-claims",
  });

  const filteredAdminDirectory = useMemo(() => {
    const q = directoryFilter.trim().toLowerCase();
    return adminDirectory.filter((biz) => {
      if (directoryOwnerFilter === "owned" && !biz.ownerId) return false;
      if (directoryOwnerFilter === "unowned" && biz.ownerId) return false;
      if (!q) return true;
      const hay = `${biz.name} ${biz.type} ${biz.neighborhood || ""} ${biz.address || ""} ${biz.ownerProfile?.username || ""} ${biz.ownerProfile?.displayName || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [adminDirectory, directoryFilter, directoryOwnerFilter]);

  const { data: newUsersToday = [] } = useQuery<{ id: number; username: string; displayName: string | null; email: string; createdAt: string; photoUrl: string | null }[]>({
    queryKey: ["/api/admin/users/new-today"],
    queryFn: () => apiRequest("GET", "/api/admin/users/new-today").then(r => r.json()),
    enabled: authenticated && canViewUsers && activeTab === "users",
    staleTime: 60_000,
  });

  const { data: allUsers = [], isLoading: usersLoading, isError: usersError, refetch: refetchUsers } = useQuery<AdminUser[]>({
    queryKey: ["/api/admin/users"],
    queryFn: () => apiRequest("GET", "/api/admin/users").then(r => r.json()),
    enabled: authenticated && canViewUsers,
    staleTime: 0,
    refetchOnMount: "always",
  });

  const filteredAllUsers = useMemo(() => {
    const q = allUsersFilter.trim().toLowerCase();
    if (!q) return allUsers;
    return allUsers.filter(u =>
      (u.username || "").toLowerCase().includes(q)
      || (u.email || "").toLowerCase().includes(q)
      || (u.displayName || "").toLowerCase().includes(q)
    );
  }, [allUsers, allUsersFilter]);

  const filteredEvents = useMemo(() => {
    const eventSearchQuery = eventSearch.trim().toLowerCase();
    const filtered = events.filter(ev => {
      if (eventStatusFilter === "LIVE" && ev.status !== "LIVE") return false;
      if (eventStatusFilter === "HIDDEN" && ev.status !== "HIDDEN") return false;
      if (eventStatusFilter === "unclaimed" && ev.claimedBy) return false;
      if (eventStatusFilter === "missing_flyer" && !isMissingEventFlyer(ev.posterImageUrl)) return false;
      if (eventStatusFilter === "user_submitted" && ev.source !== "user_submitted") return false;
      if (eventStatusFilter === "has_checkins" && !((attendanceSummaries[ev.id] ?? attendanceSummaries[String(ev.id)])?.count > 0)) return false;
      if (!eventSearchQuery) return true;
      const haystack = `${ev.title} ${ev.venueName} ${ev.dayOfWeek} ${ev.status} ${ev.neighborhood || ""} ${ev.claimedBy || ""}`.toLowerCase();
      return haystack.includes(eventSearchQuery);
    });

    const startMs = (ev: AdminEvent) => {
      const t = new Date(ev.dateStart).getTime();
      return Number.isFinite(t) ? t : 0;
    };
    const missingFlyer = (ev: AdminEvent) => (isMissingEventFlyer(ev.posterImageUrl) ? 0 : 1);
    const unclaimed = (ev: AdminEvent) => (ev.claimedBy ? 1 : 0);

    return [...filtered].sort((a, b) => {
      switch (eventSort) {
        case "start_asc":
          return startMs(a) - startMs(b);
        case "start_desc":
          return startMs(b) - startMs(a);
        case "title_az":
          return String(a.title || "").localeCompare(String(b.title || ""), undefined, { sensitivity: "base" });
        case "venue_az":
          return String(a.venueName || "").localeCompare(String(b.venueName || ""), undefined, { sensitivity: "base" });
        case "unclaimed_first": {
          const u = unclaimed(a) - unclaimed(b);
          if (u !== 0) return u;
          return startMs(a) - startMs(b);
        }
        case "missing_flyer_first": {
          const m = missingFlyer(a) - missingFlyer(b);
          if (m !== 0) return m;
          return startMs(a) - startMs(b);
        }
        case "id_desc":
          return (b.id || 0) - (a.id || 0);
        case "day_time":
        default: {
          const dayA = DAY_SORT_ORDER[a.dayOfWeek ?? ""] ?? 99;
          const dayB = DAY_SORT_ORDER[b.dayOfWeek ?? ""] ?? 99;
          if (dayA !== dayB) return dayA - dayB;
          return startMs(a) - startMs(b);
        }
      }
    });
  }, [events, eventStatusFilter, eventSearch, eventSort, attendanceSummaries]);

  /** Possible duplicates for the open edit form (same engine as submit queue). */
  const editDuplicateMatches = useMemo((): SubmissionMatchCandidate[] => {
    if (editingId == null) return [];
    const title = String(editForm.title || "").trim();
    const venueName = String(editForm.venueName || "").trim();
    if (!title && !venueName) return [];
    return findSubmissionMatches(
      {
        title,
        venueName,
        address: editForm.address || null,
        dateStart: editForm.dateStart || "",
        dateEnd: editForm.dateEnd || "",
        ticketUrl: editForm.ticketUrl || null,
      },
      events.map(ev => ({
        id: ev.id,
        title: ev.title,
        venueName: ev.venueName,
        address: ev.address,
        dateStart: ev.dateStart,
        dateEnd: ev.dateEnd,
        status: ev.status,
        ticketUrl: ev.ticketUrl,
      })),
      { excludeEventId: editingId, limit: 6, minScore: 32 },
    );
  }, [
    editingId,
    editForm.title,
    editForm.venueName,
    editForm.address,
    editForm.dateStart,
    editForm.dateEnd,
    editForm.ticketUrl,
    events,
  ]);

  const approveMutation = useMutation({
    mutationFn: ({ id }: { id: number }) =>
      apiRequest("POST", `/api/admin/submissions/${id}/approve`, { adminName }),
    onSuccess: () => {
      invalidateInboxQueries();
      queryClient.invalidateQueries({ queryKey: ["/api/admin/metrics"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/events/unclaimed"] });
      toast({ title: "Approved", description: "Submission approved successfully." });
    },
    onError: (err: any) => {
      toast(roomToast("admin", "didn't go through", err?.message || "Could not approve submission."));
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) =>
      apiRequest("POST", `/api/admin/submissions/${id}/reject`, { adminName, reason }),
    onSuccess: () => {
      invalidateInboxQueries();
      toast({ title: "Rejected", description: "Submission rejected." });
    },
    onError: () => {
      toast(roomToast("admin", "didn't go through", "Could not reject submission."));
    },
  });

  const mergeSubmissionMutation = useMutation({
    mutationFn: ({ submissionId, eventId }: { submissionId: number; eventId: number }) =>
      apiRequest("POST", `/api/admin/submissions/${submissionId}/merge`, { adminName, eventId }),
    onSuccess: () => {
      invalidateInboxQueries();
      queryClient.invalidateQueries({ queryKey: ["/api/admin/metrics"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/events/unclaimed"] });
      toast({ title: "Merged", description: "Submission merged into the existing event. Promoter attached as host." });
    },
    onError: (err: any) => {
      toast(roomToast("admin", "didn't go through", err?.message || "Could not merge submission."));
    },
  });

  const claimableMutation = useMutation({
    mutationFn: ({ id, isClaimable }: { id: number; isClaimable: boolean }) =>
      apiRequest("PATCH", `/api/admin/events/${id}/claimable`, { isClaimable }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/events"] });
      toast({ title: "Updated", description: "Claimable status updated." });
    },
  });

  const assignHostMutation = useMutation({
    mutationFn: async ({ id, username }: { id: number; username: string }) => {
      const res = await apiRequest("POST", `/api/admin/events/${id}/host`, { username });
      return res.json() as Promise<AdminEvent>;
    },
    onSuccess: (updated, vars) => {
      if (updated?.id) {
        queryClient.setQueryData<AdminEvent[]>(["/api/admin/events"], old =>
          old?.map(ev => (ev.id === updated.id ? { ...ev, ...updated } : ev)),
        );
      }
      void queryClient.refetchQueries({ queryKey: ["/api/admin/events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/events"] });
      setAssignHostByEvent(prev => {
        const next = { ...prev };
        delete next[vars.id];
        return next;
      });
      toast({ title: "Promoter assigned", description: "They now host this event and were notified." });
    },
    onError: (err) => {
      toast(roomToast("admin", "didn't go through", parseApiError(err, "Could not assign promoter.")));
    },
  });

  const unassignHostMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("DELETE", `/api/admin/events/${id}/host`);
      return res.json() as Promise<AdminEvent>;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<AdminEvent[]>(["/api/admin/events"], old =>
        old?.map(ev => (ev.id === updated.id ? { ...ev, ...updated } : ev)),
      );
      void queryClient.refetchQueries({ queryKey: ["/api/admin/events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/events"] });
      toast({ title: "Promoter removed", description: "Event is back in the claimable pool." });
    },
    onError: (err) => {
      toast(roomToast("admin", "didn't go through", parseApiError(err, "Could not remove promoter.")));
    },
  });

  const editEventMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<AdminEvent> }) =>
      apiRequest("PUT", `/api/admin/events/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/events"] });
      setEditingId(null);
      setEditForm({});
      toast({ title: "Event updated", description: "Changes are live." });
    },
    onError: () => {
      toast(roomToast("admin", "didn't save", "Could not save changes."));
    },
  });

  const resolveModerationMutation = useMutation({
    mutationFn: ({ id, action, note }: { id: number; action: "approve" | "reject"; note?: string }) =>
      apiRequest("POST", `/api/admin/moderation/${id}/resolve`, {
        status: action === "approve" ? "APPROVED" : "REJECTED",
        adminNotes: note,
        adminName,
      }),
    onSuccess: (_, { action }) => {
      invalidateInboxQueries();
      queryClient.invalidateQueries({ queryKey: ["/api/events"] });
      toast({ title: action === "approve" ? "Request Approved" : "Request Rejected" });
    },
    onError: () => {
      toast(roomToast("admin", "didn't go through", "Could not resolve request."));
    },
  });

  const dismissStaleTestsMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/admin/moderation/dismiss-stale-tests", {}),
    onSuccess: async (res) => {
      const data = await res.json();
      invalidateInboxQueries();
      toast({ title: "Stale test requests dismissed", description: `${data.dismissed ?? 0} item(s) cleared.` });
    },
    onError: () => toast({ title: "Could not dismiss test requests", variant: "destructive" }),
  });

  const editGigMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<AdminGig> & { eventId?: number; occurrenceDate?: string } }) =>
      apiRequest("PUT", `/api/admin/gigs/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/gigs"] });
      queryClient.invalidateQueries({ queryKey: ["/api/gigs"] });
      setEditingGigId(null);
      setGigEditForm({});
      toast({ title: "Gig post updated", description: "Changes are live on GIGZ." });
    },
    onError: (error: unknown) => {
      toast(roomToast("admin", "didn't save", parseApiError(error, "Could not save gig post.")));
    },
  });

  const updateGiftingStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      apiRequest("POST", `/api/admin/gifting/${id}/status`, { status }),
    onSuccess: () => {
      invalidateInboxQueries();
      queryClient.invalidateQueries({ queryKey: ["/api/gifting"] });
      toast({ title: "GIFTZ post updated" });
    },
  });

  const resolveGiftingReportMutation = useMutation({
    mutationFn: ({ id, adminNotes }: { id: number; adminNotes?: string }) =>
      apiRequest("POST", `/api/admin/gifting/reports/${id}/resolve`, { adminNotes }),
    onSuccess: () => {
      invalidateInboxQueries();
      toast({ title: "Report resolved" });
    },
  });

  const resolveRiverBratsReportMutation = useMutation({
    mutationFn: ({ id, adminNotes }: { id: number; adminNotes?: string }) =>
      apiRequest("POST", `/api/admin/river-brats/reports/${id}/resolve`, { adminNotes }),
    onSuccess: () => {
      refetchRiverBratsReports();
      toast({ title: "River Brats report resolved" });
    },
  });

  const resolveOwnerDeskMutation = useMutation({
    mutationFn: ({ id, source }: { id: number; source: "desk" | "feedback" }) =>
      apiRequest("POST", `/api/admin/owner-desk/${id}/resolve`, { source }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/owner-desk"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/pending-count"] });
      toast({ title: "Owner item resolved" });
    },
  });

  const rejectBoardPostMutation = useMutation({
    mutationFn: ({ board, id, reasonCode, note }: { board: BoardRejectTarget; id: number; reasonCode: string; note?: string }) =>
      apiRequest("POST", `/api/admin/${board}/${id}/reject`, { reasonCode, note }),
    onSuccess: () => {
      invalidateInboxQueries();
      toast({ title: "Sent back to poster", description: "They will see the reason in their inbox." });
    },
    onError: (err: unknown) => {
      toast({ title: "Could not send back", description: parseApiError(err, "Reject failed."), variant: "destructive" });
    },
  });

  const approveSpottedMutation = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/admin/missed-connections/${id}/approve`, {}),
    onSuccess: () => {
      invalidateInboxQueries();
      toast({ title: "Approved", description: "Post stays live and is cleared from the queue." });
    },
    onError: (err: unknown) => {
      toast({ title: "Could not approve", description: parseApiError(err, "Approve failed."), variant: "destructive" });
    },
  });

  const removeSpottedMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/admin/missed-connections/${id}`),
    onSuccess: () => {
      invalidateInboxQueries();
      toast({ title: "Post removed", description: "It is gone from the public board." });
    },
    onError: (err: unknown) => {
      toast({ title: "Could not remove", description: parseApiError(err, "Remove failed."), variant: "destructive" });
    },
  });

  const approvePromoterMutation = useMutation({
    mutationFn: (userId: number) => apiRequest("POST", `/api/admin/promoter-requests/${userId}/approve`, {}),
    onSuccess: () => {
      invalidateInboxQueries();
      toast({ title: "Promoter approved", description: "User can now submit new events." });
    },
    onError: () => toast(roomToast("admin", "didn't go through", "Could not approve promoter.")),
  });

  const denyPromoterMutation = useMutation({
    mutationFn: (userId: number) => apiRequest("POST", `/api/admin/promoter-requests/${userId}/deny`, {}),
    onSuccess: () => {
      invalidateInboxQueries();
      toast({ title: "Promoter denied" });
    },
    onError: () => toast(roomToast("admin", "didn't go through", "Could not deny promoter.")),
  });

  const approveTalentMutation = useMutation({
    mutationFn: (talentId: number) => apiRequest("POST", `/api/admin/talent-requests/${talentId}/approve`, {}),
    onSuccess: () => {
      invalidateInboxQueries();
      toast({ title: "Talent approved", description: "Lineup tag is now live." });
    },
    onError: () => toast(roomToast("admin", "didn't go through", "Could not approve talent.")),
  });

  const denyTalentMutation = useMutation({
    mutationFn: (talentId: number) => apiRequest("POST", `/api/admin/talent-requests/${talentId}/reject`, {}),
    onSuccess: () => {
      invalidateInboxQueries();
      toast({ title: "Talent request denied" });
    },
    onError: () => toast(roomToast("admin", "didn't go through", "Could not deny talent.")),
  });

  const grantAdminMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/admin/team", { identifier: teamIdentifier.trim(), note: teamNote.trim() || undefined }),
    onSuccess: async () => {
      setTeamIdentifier("");
      setTeamNote("");
      queryClient.invalidateQueries({ queryKey: ["/api/admin/team"] });
      toast({ title: "Site admin added", description: "They can open /admin while logged into their site account." });
    },
    onError: (err: unknown) => {
      toast(roomToast("admin", "didn't go through", parseApiError(err, "Could not add site admin.")));
    },
  });

  const setPromoterStatusMutation = useMutation({
    mutationFn: ({ userId, status }: { userId: number; status: string }) =>
      apiRequest("POST", `/api/admin/users/${userId}/set-promoter-status`, { status }),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/promoter-requests"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      setUserSearchResults(prev => prev.map(u => u.id === vars.userId ? { ...u, promoterStatus: vars.status } : u));
      toast({ title: `Status set to ${vars.status}` });
    },
    onError: () => toast(roomToast("admin", "didn't go through", "Could not update status.")),
  });

  const setUsernameMutation = useMutation({
    mutationFn: ({ userId, username }: { userId: number; username: string }) =>
      apiRequest("POST", `/api/admin/users/${userId}/set-username`, { username }),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      setUserSearchResults(prev => prev.map(u => u.id === vars.userId ? { ...u, username: vars.username } : u));
      setFixUsernameTarget(null);
      setFixUsernameValue("");
      toast({ title: "Username updated", description: `Set to @${vars.username}` });
    },
    onError: () => toast(roomToast("admin", "didn't go through", "Could not update username.")),
  });

  const setSubAdminMutation = useMutation({
    mutationFn: ({ userId, grant }: { userId: number; grant: boolean }) =>
      apiRequest("POST", `/api/admin/users/${userId}/set-sub-admin`, { grant }),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      setUserSearchResults(prev => prev.map(u => u.id === vars.userId ? { ...u, subAdmin: vars.grant } : u));
      toast({ title: vars.grant ? "Sub-admin granted" : "Sub-admin revoked" });
    },
    onError: () => toast(roomToast("admin", "didn't go through", "Could not update sub-admin status.")),
  });

  const businessClaimMutation = useMutation({
    mutationFn: ({ id, action }: { id: number; action: "approve" | "deny" }) =>
      apiRequest("POST", `/api/admin/business-claims/${id}/${action}`, { adminName }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/business-claims"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/directory"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin"] });
      toast({ title: "Venue claim updated" });
    },
    onError: (err: Error) => toast(roomToast("admin", "didn't save", err.message)),
  });

  const businessSubmissionMutation = useMutation({
    mutationFn: ({ id, action }: { id: number; action: "approve" | "deny" }) =>
      apiRequest("POST", `/api/admin/business-submissions/${id}/${action}`, { adminName }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/business-submissions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/directory"] });
      queryClient.invalidateQueries({ queryKey: ["/api/directory"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/events/ingest/sources"] });
      toast({ title: "New venue submission updated" });
    },
    onError: (err: Error) => toast(roomToast("admin", "didn't save", err.message)),
  });

  const businessLogoRequestMutation = useMutation({
    mutationFn: ({ id, action }: { id: number; action: "approve" | "deny" }) =>
      apiRequest("POST", `/api/admin/business-logo-requests/${id}/${action}`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/business-logo-requests"] });
      queryClient.invalidateQueries({ queryKey: ["/api/directory"] });
      toast({ title: "Logo request updated" });
    },
    onError: (err: Error) => toast(roomToast("admin", "didn't save", err.message)),
  });

  const assignVenueOwnerMutation = useMutation({
    mutationFn: async ({ id, username }: { id: number; username: string }) => {
      const res = await apiRequest("POST", `/api/admin/directory/${id}/owner`, { username });
      return res.json() as Promise<AdminDirectoryBusiness>;
    },
    onSuccess: (updated, vars) => {
      if (updated?.id) {
        queryClient.setQueryData<AdminDirectoryBusiness[]>(["/api/admin/directory"], (old) =>
          old?.map((b) => (b.id === updated.id ? { ...b, ...updated } : b)),
        );
      }
      void queryClient.refetchQueries({ queryKey: ["/api/admin/directory"] });
      queryClient.invalidateQueries({ queryKey: ["/api/directory"] });
      setAssignOwnerByBusiness((prev) => {
        const next = { ...prev };
        delete next[vars.id];
        return next;
      });
      toast({ title: "Owner assigned", description: "They now own this directory venue and were notified." });
    },
    onError: (err) => {
      toast(roomToast("admin", "didn't go through", parseApiError(err, "Could not assign owner.")));
    },
  });

  const unassignVenueOwnerMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("DELETE", `/api/admin/directory/${id}/owner`);
      return res.json() as Promise<AdminDirectoryBusiness>;
    },
    onSuccess: (updated) => {
      if (updated?.id) {
        queryClient.setQueryData<AdminDirectoryBusiness[]>(["/api/admin/directory"], (old) =>
          old?.map((b) => (b.id === updated.id ? { ...b, ...updated } : b)),
        );
      }
      void queryClient.refetchQueries({ queryKey: ["/api/admin/directory"] });
      queryClient.invalidateQueries({ queryKey: ["/api/directory"] });
      toast({ title: "Owner removed", description: "Venue is unassigned and open for claims again." });
    },
    onError: (err) => {
      toast(roomToast("admin", "didn't go through", parseApiError(err, "Could not remove owner.")));
    },
  });

  async function handleUserSearch() {
    const raw = userSearchQ.trim();
    if (!raw) return;
    // "@user" must match username "user" - server and client both strip leading @
    const q = raw.toLowerCase().replace(/^@+/, "");
    setUserSearching(true);
    await (async () => {
      const r = await apiRequest("GET", `/api/admin/users/search?q=${encodeURIComponent(q)}`);
      const data = await r.json();
      if (!r.ok) {
        throw new Error(data?.error || data?.message || "Search failed");
      }
      const rows = Array.isArray(data) ? data : [];
      setUserSearchResults(rows);
      if (rows.length === 0) {
        toast({ title: "No users found", description: `Nothing matched “${raw}”. Try username without @, email, or display name.` });
      }
      return;
    })()
      .catch((apiErr: unknown) => {
        // Client-side fallback when list is already loaded (owner-admin promoters tab)
        if (allUsers.length > 0) {
          const local = allUsers
            .filter(u => {
              const uname = String(u.username || "").toLowerCase().replace(/^@+/, "");
              const email = String(u.email || "").toLowerCase();
              const display = String(u.displayName || "").toLowerCase();
              return uname.includes(q) || email.includes(q) || display.includes(q);
            })
            .slice(0, 25)
            .map(u => ({
              id: u.id,
              username: u.username,
              displayName: u.displayName,
              email: u.email,
              photoUrl: u.photoUrl,
              avatarChoice: u.avatarChoice,
              avatarRing: u.avatarRing,
              promoterStatus: u.promoterStatus,
              subAdmin: u.subAdmin,
            }));
          setUserSearchResults(local as typeof userSearchResults);
          if (local.length === 0) {
            toast({ title: "No users found", description: `Nothing matched “${raw}”.` });
          }
          return;
        }
        throw apiErr;
      })
      .catch((err: unknown) => {
        setUserSearchResults([]);
        toast({
          title: "Search failed",
          description: parseApiError(err, "Could not search users. Owner-admin access is required."),
          variant: "destructive",
        });
      })
      .finally(() => {
        setUserSearching(false);
      });
  }

  const revokeAdminMutation = useMutation({
    mutationFn: (userId: number) => apiRequest("DELETE", `/api/admin/team/${userId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/team"] });
      toast({ title: "Site admin removed" });
    },
    onError: (err: unknown) => {
      toast(roomToast("admin", "didn't go through", parseApiError(err, "Could not remove site admin.")));
    },
  });

  const startEdit = (ev: AdminEvent) => {
    setEditingId(ev.id);
    setEditForm({ ...ev });
  };

  const setAssignHostForEvent = (eventId: number, username: string) => {
    setAssignHostByEvent(prev => ({ ...prev, [eventId]: username }));
  };

  const setAssignOwnerForBusiness = (businessId: number, username: string) => {
    setAssignOwnerByBusiness(prev => ({ ...prev, [businessId]: username }));
  };

  const handleEditSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId) return;
    editEventMutation.mutate({ id: editingId, data: editForm });
  };

  const editTypeLabels = jsonTagsToSubmitLabels(parseStoredEventTypes(editForm.eventTypes));
  const editUnknownTypeTags = parseStoredEventTypes(editForm.eventTypes)
    .filter(t => jsonTagToSubmitLabel(t) === null);

  const startGigEdit = (gig: AdminGig) => {
    setEditingGigId(gig.id);
    setGigEditForm({ ...gig });
    setGigEventLinkEdit({ eventId: "", occurrenceDate: "" });
  };

  const handleGigEditSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGigId) return;
    const { eventId, occurrenceDate } = gigEventLinkEdit;
    if (eventId || occurrenceDate) {
      if (!eventId || !occurrenceDate) {
        toast(roomToast("admin", "didn't save", "Enter both the event ID and Pacific date."));
        return;
      }
      editGigMutation.mutate({ id: editingGigId, data: { ...gigEditForm, eventId: Number(eventId), occurrenceDate } });
    } else {
      editGigMutation.mutate({ id: editingGigId, data: gigEditForm });
    }
  };

  const pendingSubs = submissions.filter(s => s.status.toUpperCase() === "PENDING" && s.type !== "PROMOTER_APPLICATION");
  const pendingMod = modRequests.filter(r => r.status.toUpperCase() === "PENDING");
  // Talent / gigs / gifting posts go live without admin approval.
  // Only gifting *reports* (and flagged posts with reportCount) need eyes.
  const pendingGiftingFlagged = (giftingAdmin.posts || []).filter((p: any) => Number(p.reportCount || 0) > 0 && !TERMINAL_GIFTING.has(String(p.status).toUpperCase()));
  const pendingGiftingReports = (giftingAdmin.reports || []).filter((r: any) => r.status === "PENDING");
  const pendingPromoters = promoterRequests;
  const venueClaimsPendingCount = businessClaims.length + businessSubmissions.length + businessLogoRequests.length;

  const overviewAttention = useMemo(() => {
    const items: AttentionItem[] = [];
    for (const s of pendingSubs.slice(0, 6)) {
      items.push({
        key: `sub-${s.id}`,
        bucket: "events",
        title: s.title || "Untitled submission",
        subtitle: `${s.type} · ${s.submitterName || s.submitterEmail}`,
        kindLabel: s.type === "CLAIM" ? "Claim" : "Submission",
        color: "#FF1FA0",
      });
    }
    for (const p of pendingPromoters.slice(0, 4)) {
      items.push({
        key: `promo-${p.id}`,
        bucket: "promoters",
        title: p.displayName || p.username || p.email || "Promoter request",
        subtitle: p.eventTitle ? `Claiming ${p.eventTitle}` : "Promoter application",
        kindLabel: "Promoter",
        color: "#FF1FA0",
      });
    }
    for (const m of pendingMod.slice(0, 4)) {
      items.push({
        key: `mod-${m.id}`,
        bucket: "moderation",
        title: m.eventTitle || `Moderation ${m.type}`,
        subtitle: `${m.type} · ${m.requesterName || m.requesterEmail}`,
        kindLabel: "Moderation",
        color: "#FF8C00",
      });
    }
    for (const g of pendingGiftingFlagged.slice(0, 3)) {
      items.push({
        key: `gp-${g.id}`,
        bucket: "gifting",
        title: g.title || "GIFTZ post",
        subtitle: `${g.reportCount || 0} report(s)`,
        kindLabel: "GIFTZ report",
        color: "#9D66FF",
      });
    }
    for (const claim of businessClaims.slice(0, 3)) {
      items.push({
        key: `bclaim-${claim.id}`,
        bucket: "venue_claims",
        title: claim.businessName || "Venue claim",
        subtitle: `@${claim.username || claim.email || "unknown"}: ${claim.claimReason || "Claim request"}`,
        kindLabel: "Venue claim",
        color: "#19E3FF",
      });
    }
    for (const sub of businessSubmissions.slice(0, 2)) {
      items.push({
        key: `bsub-${sub.id}`,
        bucket: "new_venues",
        title: sub.name || "New venue",
        subtitle: `${sub.type || "Business"} · ${sub.neighborhood || sub.address || "No location"}`,
        kindLabel: "New venue",
        color: "#FF7B00",
      });
    }
    for (const req of (isPrimaryOwner ? businessLogoRequests : []).slice(0, 2)) {
      items.push({
        key: `logo-${req.id}`,
        bucket: "owner",
        title: req.businessName || "Logo change",
        subtitle: "Pending logo approval",
        kindLabel: "Logo request",
        color: "#FF1FA0",
      });
    }
    return items.slice(0, 8);
  }, [pendingSubs, pendingPromoters, pendingMod, pendingGiftingFlagged, businessClaims, businessSubmissions, businessLogoRequests, isPrimaryOwner]);

  // Site admins (owner + sub-admin + team grants) appear alongside approved promoters.
  const siteAdminUserIds = useMemo(
    () => new Set(teamAdmins.map(m => m.userId)),
    [teamAdmins],
  );
  const approvedPromoters = useMemo(() => {
    const rows = allUsers.filter(
      u =>
        u.promoterStatus === "approved"
        || u.isOwner
        || u.subAdmin
        || siteAdminUserIds.has(u.id),
    );
    // Admins first, then alpha by username
    return [...rows].sort((a, b) => {
      const aAdmin = a.isOwner || a.subAdmin || siteAdminUserIds.has(a.id) ? 0 : 1;
      const bAdmin = b.isOwner || b.subAdmin || siteAdminUserIds.has(b.id) ? 0 : 1;
      if (aAdmin !== bAdmin) return aAdmin - bAdmin;
      return String(a.username || "").localeCompare(String(b.username || ""));
    });
  }, [allUsers, siteAdminUserIds]);
  const pendingPromoterUsers = useMemo(
    () => canViewUsers ? allUsers.filter(u => u.promoterStatus === "pending") : [],
    [allUsers, canViewUsers],
  );

  /** Display name of the admin currently logged in (never hardcode Tucker). */
  const signedInAdminLabel = useMemo(() => {
    const display = String(user?.displayName || "").trim();
    if (display) return display;
    const uname = String(user?.username || "").trim().replace(/^@/, "");
    if (uname) return uname;
    return "You";
  }, [user?.displayName, user?.username]);

  const openMessageTo = (
    target: { username?: string | null; displayName?: string | null },
    as: "guide" | "personal" = "guide",
  ) => {
    const uname = String(target.username || "").trim().replace(/^@/, "");
    if (!uname || uname === user?.username) return;
    setMessageTarget({ username: uname, displayName: target.displayName, as });
    setMessageBody("");
  };

  const sendAdminMessage = async () => {
    if (!messageTarget || messageSending) return;
    const body = messageBody.trim();
    if (!body) return;
    setMessageSending(true);
    await (async () => {
      if (messageTarget.as === "personal") {
        // Logged-in admin’s personal DM - replies land in *their* Personal inbox only.
        await apiRequest("POST", `/api/users/${encodeURIComponent(messageTarget.username)}/message`, { body });
        toast({
          title: "Message sent",
          description: `Sent as ${signedInAdminLabel}. @${messageTarget.username} replies go to your personal inbox.`,
        });
      } else {
        // Shared guide-admin sender - replies land in floating inbox → Admin → Inbox.
        await apiRequest("POST", "/api/admin/messages", {
          username: messageTarget.username,
          body,
        });
        toast({
          title: "Message sent",
          description: `Sent as Zaylist. @${messageTarget.username} can reply to the shared admin inbox.`,
        });
      }
      setMessageTarget(null);
      setMessageBody("");
    })()
      .catch((err: unknown) => {
        toast({ title: "Could not send", description: parseApiError(err, "Message failed"), variant: "destructive" });
      })
      .finally(() => {
        setMessageSending(false);
      });
  };

  /** Guide MESSAGE (shared admin inbox). */
  const messageButton = (target: { username?: string | null; displayName?: string | null }) => {
    const uname = String(target.username || "").trim().replace(/^@/, "");
    if (!uname || uname === user?.username) return null;
    return (
      <button
        type="button"
        onClick={() => openMessageTo(target, "guide")}
        className="zay-action pdx-glass-rebind display text-xs px-3 py-1 border"
        data-testid={`admin-message-${uname}`}
        title="Send as Zaylist - replies go to shared Admin inbox"
      >
        MESSAGE
      </button>
    );
  };

  /**
   * Personal DM from the *logged-in* admin (Promoters, My Team, etc.).
   * Label uses their name so no one appears to message “as Tucker”.
   */
  const personalMessageButton = (target: { username?: string | null; displayName?: string | null }) => {
    const uname = String(target.username || "").trim().replace(/^@/, "");
    if (!uname || uname === user?.username) return null;
    return (
      <button
        type="button"
        onClick={() => openMessageTo(target, "personal")}
        className="zay-action pdx-glass-rebind display text-xs px-3 py-1 border"
        data-testid={`admin-message-personal-${uname}`}
        title={`Send as ${signedInAdminLabel} - replies go to your personal inbox`}
      >
        MESSAGE FROM {signedInAdminLabel.toUpperCase()}
      </button>
    );
  };

  const formatTeamActivityLine = (member: SiteAdminMember) => {
    if (!member.lastActivityAt || !member.lastActivityLabel) return null;
    const when = new Date(member.lastActivityAt);
    const whenLabel = Number.isNaN(when.getTime())
      ? member.lastActivityAt
      : when.toLocaleString(undefined, {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });
    return `${member.lastActivityLabel} · ${whenLabel}`;
  };

  const runAdminGlobalSearch = async () => {
    const q = adminGlobalSearchQ.trim();
    if (!q) return;
    setAdminGlobalSearching(true);
    await (async () => {
      const res = await fetch(`/api/admin/search?q=${encodeURIComponent(q)}&limit=20`, { credentials: "include" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Search failed");
      setAdminGlobalSearchResults(data);
    })()
      .catch((err: unknown) => {
        toast({ title: "Search failed", description: parseApiError(err, "Could not search"), variant: "destructive" });
      })
      .finally(() => {
        setAdminGlobalSearching(false);
      });
  };

  const { data: adminActivityLog, isError: activityUnavailable } = useQuery<
    Array<{ id: number; action: string; targetLabel?: string | null; actorUsername?: string | null; createdAt: string }>
  >({
    queryKey: ["/api/admin/activity", 80],
    queryFn: () => apiRequest("GET", "/api/admin/activity?limit=80").then(r => r.json()),
    enabled: authenticated && activeTab === "overview",
  });

  const { data: teamQueueClaims = [] } = useQuery<
    Array<{ queueKind: string; entityId: number; assigneeUsername: string | null; assigneeDisplayName: string | null; claimedAt: string }>
  >({
    queryKey: ["/api/admin/queue-claims"],
    queryFn: () => fetch("/api/admin/queue-claims", { credentials: "include" }).then(r => (r.ok ? r.json() : [])),
    enabled: authenticated && canManageTeam && activeTab === "team",
  });

  if (authLoading || !sessionReady) {
    return (
      <div className="dash-page" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", padding: 24 }}>
        <BoardLoadingState label="Loading admin" />
      </div>
    );
  }

  // Legacy password gate - only when not already signed in as a site admin
  if (!authenticated) {
    if (user) {
      return (
        <div className="dash-page" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", padding: 24 }}>
          <div className="w-full max-w-sm" style={{ background: "#0b0b0b", border: "2px solid rgba(255,255,255,0.15)", borderRadius: 16, padding: 32, textAlign: "center" }}>
            <h1 className="dash-anton dash-admin-title">Admin access needed</h1>
            <p className="dash-mono" style={{ fontSize: 11, color: "var(--dash-muted)", marginTop: 12, textTransform: "none", letterSpacing: "0.04em" }}>
              You&apos;re signed in as @{user.username}, but this account doesn&apos;t have admin access.
            </p>
          </div>
        </div>
      );
    }

    return (
      <div className="dash-page" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", padding: 24 }}>
        <div className="w-full max-w-sm" style={{ background: "#0b0b0b", border: "2px solid #D4FF00", borderRadius: 16, padding: 32 }}>
          <div style={{ textAlign: "center", marginBottom: 32 }}>
            <Lock size={28} style={{ color: "#D4FF00", margin: "0 auto 16px" }} />
            <h1 className="dash-anton dash-admin-title">Admin</h1>
            <p className="dash-mono" style={{ fontSize: 11, color: "var(--dash-muted)", marginTop: 6 }}>Zaylist</p>
          </div>
          <form onSubmit={handleLogin} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <label className="dash-mono" style={{ fontSize: 10, color: "var(--dash-muted)", display: "block", marginBottom: 8 }}>Username</label>
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                style={{ width: "100%", padding: "12px 14px", background: "#000", border: "1px solid rgba(255,255,255,0.2)", color: "#fff", fontSize: 14 }}
                placeholder="Username"
                autoComplete="username"
              />
            </div>
            <div>
              <label className="dash-mono" style={{ fontSize: 10, color: "#D4FF00", display: "block", marginBottom: 8 }}>Approval signature</label>
              <input
                type="text"
                value={adminName}
                onChange={e => setAdminName(e.target.value)}
                style={{ width: "100%", padding: "10px 12px", background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.2)", color: "#fff", fontSize: 14 }}
                placeholder="Tucker"
              />
              <p className="dash-mono" style={{ fontSize: 9, color: "var(--dash-muted)", marginTop: 6 }}>Shown on approvals, not your login username</p>
            </div>
            <div>
              <label className="dash-mono" style={{ fontSize: 10, color: "#D4FF00", display: "block", marginBottom: 8 }}>Password</label>
              <div style={{ position: "relative" }}>
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={e => { setPassword(e.target.value); setPasswordError(false); }}
                  style={{
                    width: "100%", padding: "10px 36px 10px 12px", background: "rgba(0,0,0,0.4)",
                    border: passwordError ? "1px solid #FF0000" : "1px solid rgba(255,255,255,0.2)",
                    color: "#fff", fontSize: 14,
                  }}
                  placeholder="Password"
                />
                <button
                  type="button"
                  style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", color: "rgba(255,255,255,0.4)", cursor: "pointer" }}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
              {passwordError && <p style={{ color: "#FF0000", fontSize: 12, marginTop: 4 }}>Incorrect password</p>}
            </div>
            <button type="submit" className="dash-btn dash-btn-lime active" style={{ width: "100%", marginTop: 8 }}>
              Enter
            </button>
          </form>
        </div>
      </div>
    );
  }

  const renderPromoterControls = (u: Pick<AdminUser, "id" | "promoterStatus" | "subAdmin" | "isOwner">) => {
    if (u.isOwner) return null;
    if (u.id == null) return null;
    if (!canViewUsers) return null;
    if (!u.promoterStatus || u.promoterStatus === "none") return (
      <Button type="button" size="sm" accent="lime" disabled={setPromoterStatusMutation.isPending}
        onClick={() => setPromoterStatusMutation.mutate({ userId: u.id, status: "approved" })}>
        Add promoter
      </Button>
    );
    const userId = u.id;
    return (
      <div className="flex gap-2 flex-wrap">
        {u.promoterStatus !== "approved" && (
          <Button type="button" size="sm" accent="lime" onClick={() => setPromoterStatusMutation.mutate({ userId, status: "approved" })}>
            APPROVE
          </Button>
        )}
        {u.promoterStatus !== "pending" && (
          <Button type="button" size="sm" accent="cyan" onClick={() => setPromoterStatusMutation.mutate({ userId, status: "pending" })}>
            SET PENDING
          </Button>
        )}
        {u.promoterStatus !== "none" && (
          <Button type="button" size="sm" variant="ghost" onClick={() => setPromoterStatusMutation.mutate({ userId, status: "none" })}>
            RESET
          </Button>
        )}
        {isSuperAdmin && (
          <Button type="button" size="sm" accent="pink" onClick={() => setSubAdminMutation.mutate({ userId, grant: !u.subAdmin })}>
            {u.subAdmin ? "REVOKE SUB-ADMIN" : "GRANT SUB-ADMIN"}
          </Button>
        )}
      </div>
    );
  };

  const inboxLoading =
    subLoading || modLoading || giftingLoading || missedLoading || promotersLoading || talentLoading;
  const inboxError =
    subError || modError || giftingError || missedError || promotersError || talentError;
  const refetchInbox = () => {
    refetchSubs();
    refetchMod();
    refetchGifting();
    refetchMissed();
    refetchPromoters();
    refetchTalent();
  };

  const gigBoardRejectKey = (id: number) => `gig-${id}`;

  const refreshAdminData = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/admin"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/pending-count"] });
    refetchInbox();
    if (canViewUsers) refetchUsers();
    if (canManageCatalog) {
      refetchEvents();
      refetchGigs();
    }
    if (canManageTeam) refetchTeam();
    if (canPush) refetchPushStatus();
    refetchBusinessClaims();
    refetchBusinessSubmissions();
    if (isPrimaryOwner) refetchBusinessLogoRequests();
    refetchAdminDirectory();
  };

  const setAdminTab = (requested: AdminTab) => {
    const tab = allowedTab(requested, access);
    setActiveTab(tab);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    window.history.replaceState(window.history.state, "", url.toString());
  };

  const openAdminSheet = (opts: InboxSheetOpenOpts) => {
    openSheet(opts);
  };

  const openInboxFromOverview = (bucket?: string) => {
    openAdminSheet({
      view: "inbox", account: "admin",
      queueFolder: bucket === "guide" ? "inbox" : "active",
      queueBucket: bucket === "guide" ? undefined : bucket,
    });
  };

  const openStatsFromOverview = () => {
    openAdminSheet({ view: "stats" });
  };

  const handleOverviewMetricClick = (tab: string, metricKey: string) => {
    if (metricKey === "userSubmittedEvents") {
      setEventStatusFilter("user_submitted");
      setAdminTab("events");
      return;
    }
    if (metricKey === "attendances") {
      setEventStatusFilter("has_checkins");
      setAdminTab("events");
      return;
    }
    if (metricKey === "newUsersToday") {
      setAdminTab("users");
      setTimeout(() => document.getElementById("new-users-today")?.scrollIntoView({ behavior: "smooth" }), 100);
      return;
    }
    if (tab === "stats" || tab === "analytics") {
      openStatsFromOverview();
      return;
    }
    if (tab === "inbox" || tab === "queue") {
      openAdminSheet({ view: "inbox", account: "admin" });
      return;
    }
    const next = (ADMIN_VIEWS.includes(tab as AdminTab) ? tab : "overview") as AdminTab;
    setAdminTab(next);
  };

  const userCount = allUsers.length;
  const missingFlyerCount = events.filter(ev => isMissingEventFlyer(ev.posterImageUrl)).length;
  const userSubmittedCount = events.filter(ev => ev.source === "user_submitted").length;
  const unclaimedCount = events.filter(ev => !ev.claimedBy).length;

  const viewMeta = ADMIN_VIEW_META[activeTab as AdminViewKey] ?? ADMIN_VIEW_META.overview;

  /** Map /admin tabs → hub sections so member/admin share one left rail. */
  const hubSectionFromTab = (tab: AdminTab): HubSection => {
    const map: Record<string, HubSection> = {
      overview: "admin",
      events: "tbl-events",
      users: "tbl-users",
      gigs: "tbl-werk",
      promoters: "tbl-promoters",
      "venue-claims": "tbl-claims",
      team: "tbl-team",
      ads: "tbl-ads",
    };
    return map[tab] || "admin";
  };

  const tabFromHubSection = (section: HubSection): AdminTab | null => {
    if (section === "admin") return "overview";
    const map: Partial<Record<HubSection, AdminTab>> = {
      "tbl-events": "events",
      "tbl-users": "users",
      "tbl-werk": "gigs",
      "tbl-promoters": "promoters",
      "tbl-claims": "venue-claims",
      "tbl-team": "team",
      "tbl-ads": "ads",
    };
    return map[section] ?? null;
  };

  return (
    <div className="dash-page hub-admin-unified">
      <HubV2Shell
        section={hubSectionFromTab(activeTab)}
        onSectionChange={(section) => {
          const tab = tabFromHubSection(section);
          if (tab) {
            setAdminTab(tab);
            return;
          }
          // Member sections → leave admin tools for member hub
          if (section === "feed" || section === "profile" || section === "events" || section === "people" || section === "settings") {
            navigate(section === "feed" ? "/dashboard" : `/dashboard?section=${section}`);
          }
        }}
        isAdmin
        isPrimaryOwner={isPrimaryOwner}
        canManageTeam={canManageTeam}
        canManageCatalog={canManageCatalog}
        canViewUsers={canViewUsers}
        chromeMode="admin"
        hideMobileDrawer
        pendingCount={pendingCount}
        calmMode={calmMode}
        onToggleCalm={toggleCalmMode}
        onLogout={async () => { try { await logout(); navigate("/"); } catch {} }}
        rightRail={null}
        mainToolbar={(
          <nav className="admin-tools-line" aria-label="Admin shortcuts">
            <button type="button" onClick={() => navigate("/hub?tab=admin")} aria-label="Back to Hub admin">‹ Hub</button>
            <select
              aria-label="Admin tools"
              value={activeTab}
              onChange={event => {
                const key = event.target.value;
                const sheet = inboxSheetOptsFromLegacyTab(key);
                if (sheet) {
                  if (key !== "owner" || isPrimaryOwner) openAdminSheet(sheet);
                } else setAdminTab(key as AdminTab);
              }}
            >
              <optgroup label="Inbox">
                <option value="overview">Review desk</option>
                <option value="inbox">Admin queue</option>
                {isPrimaryOwner && <option value="owner">Owner inbox</option>}
                <option value="venue-claims">{isPrimaryOwner ? "Venue claims & logos" : "Venue claims"}</option>
              </optgroup>
              <optgroup label="People">
                {canManageTeam && <option value="team">Site team</option>}
                <option value="promoters">{canViewUsers ? "Promoters" : "Promoter requests"}</option>
                {canViewUsers && <option value="users">All users</option>}
              </optgroup>
              {(canManageCatalog || canPush || isPrimaryOwner) && <optgroup label="Publishing">
                {canManageCatalog && <option value="events">All events</option>}
                {canManageCatalog && <option value="gigs">Gigz</option>}
                {canPush && <option value="push">Push notifications</option>}
                {isPrimaryOwner && <option value="ads">Ad manager</option>}
                {isPrimaryOwner && <option value="qsearch">QSearch access</option>}
              </optgroup>}
              <optgroup label="Insights">
                <option value="stats">Stats</option>
              </optgroup>
            </select>
            <button type="button" onClick={refreshAdminData} aria-label="Refresh admin data">
              <RefreshCw size={17} aria-hidden />
            </button>
          </nav>
        )}
      >
        <div className="admin-panel-body">
          <div className="reveal" style={{ marginBottom: 18 }}>
            <h1 className="h1">{activeTab === "overview" ? "Review desk" : activeTab === "push" ? (isPrimaryOwner ? "Broadcast" : "Device status") : viewMeta.title}</h1>
            {activeTab === "overview" && <>
            <div className="flex gap-2 flex-wrap mt-4 items-center">
              <input
                type="search"
                value={adminGlobalSearchQ}
                onChange={e => setAdminGlobalSearchQ(e.target.value)}
                onKeyDown={e => e.key === "Enter" && void runAdminGlobalSearch()}
                aria-label="Search users, events and review cases"
                placeholder="Search users, events, queue…"
                className={adminFieldClass}
                style={{ maxWidth: 320, flex: 1, minWidth: 180 }}
                data-testid="admin-global-search"
              />
              <button
                type="button"
                className="zay-action pdx-glass-rebind display text-xs px-4 py-2 border"
                disabled={adminGlobalSearching || !adminGlobalSearchQ.trim()}
                onClick={() => void runAdminGlobalSearch()}
              >
                {adminGlobalSearching ? "…" : "SEARCH"}
              </button>
            </div>
            {adminGlobalSearchResults && (
              <div className="mt-3 p-3 border border-white/10 space-y-2" style={{ background: "#0a0a0a" }}>
                {(adminGlobalSearchResults.users || []).slice(0, 6).map((u: any) => (
                  <div key={`u-${u.id}`} className="flex flex-wrap items-center justify-between gap-2 text-sm text-white/80">
                    <span>@{u.username}{u.displayName ? ` · ${u.displayName}` : ""}</span>
                    <span className="flex gap-2">
                      {messageButton(u)}
                      <a href={`/u/${encodeURIComponent(u.username)}`} target="_blank" rel="noopener noreferrer" className="display text-xs px-2 py-1 border" style={{ borderColor: "#19E3FF", color: "#19E3FF" }}>VIEW PUBLIC</a>
                    </span>
                  </div>
                ))}
                {(adminGlobalSearchResults.events || []).slice(0, 6).map((ev: any) => (
                  <div key={`e-${ev.id}`} className="flex flex-wrap items-center justify-between gap-2 text-sm text-white/80">
                    <span>{ev.title} · {ev.status}</span>
                    <a href={`/events?event=${ev.id}`} target="_blank" rel="noopener noreferrer" className="display text-xs px-2 py-1 border" style={{ borderColor: "#19E3FF", color: "#19E3FF" }}>VIEW PUBLIC</a>
                  </div>
                ))}
                {(adminGlobalSearchResults.queue || []).slice(0, 6).map((q: any, i: number) => (
                  <button
                    key={`q-${q.kind}-${q.id}-${i}`}
                    type="button"
                    className="block w-full text-left text-sm text-white/70 hover:text-white"
                    onClick={() => openAdminSheet({ view: "inbox", account: "admin", queueFolder: "active",
                      queueBucket: q.kind === "promoter" ? "promoters" : "events",
                      queueItem: (q.kind === "promoter" ? "promo-" : "sub-") + q.id,
                    })}
                  >
                    Queue · {q.kind}: {q.title}
                  </button>
                ))}
                {!adminGlobalSearchResults.users?.length && !adminGlobalSearchResults.events?.length && !adminGlobalSearchResults.queue?.length && (
                  <p className="text-white/40 text-xs m-0">No matches.</p>
                )}
              </div>
            )}
            </>}
          </div>
          {activeTab === "qsearch" && isPrimaryOwner && <AdminQSearchPairing />}
          {activeTab === "push" && canPush && (
            pushFailed ? <AdminLoadError label="push settings" onRetry={() => refetchPushStatus()} /> :
            !pushStatus ? <p role="status">Checking push service…</p> :
            <AdminPushPanel
              isPrimaryOwner={isPrimaryOwner}
              pushStatus={pushStatus}
              onRefreshPush={() => refetchPushStatus()}
              onSendTestPush={() => testPushMutation.mutate()}
              testPushPending={testPushMutation.isPending}
            />
          )}
        {/* ── OVERVIEW ── */}
        {activeTab === "overview" && (
          <>
          <AdminOverview
            pendingCount={pendingCount}
            attentionItems={overviewAttention}
            queueUnavailable={queueUnavailable}
            onRetryQueue={() => void reloadQueue()}
            showMetrics={false}
            isPrimaryOwner={isPrimaryOwner}
            ownerCount={ownerCount}
            onOpenInbox={openInboxFromOverview}
            onOpenOwner={() => openAdminSheet({ view: "inbox", account: "owner" })}
            onReviewItem={item => openAdminSheet({
              view: "inbox", account: item.bucket === "owner" ? "owner" : "admin",
              queueFolder: "active", queueBucket: item.bucket === "owner" ? undefined : item.bucket, queueItem: item.key,
            })}
            onMetricClick={handleOverviewMetricClick}
            breakdown={pendingAdmin?.breakdown}
          />
          <section className="staff-reading admin-activity-log" aria-label="Activity log" data-testid="admin-activity-log">
            <h2 className="admin-shell__section-label">Activity log</h2>
            <p className="text-xs mb-3">
              Append-only admin actions (approves, denials, claims, guide messages). Open the floating inbox for queue work.
            </p>
            {!adminActivityLog ? <p role="status">{activityUnavailable ? "Activity history is unavailable." : "Loading recent decisions…"}</p> : adminActivityLog.length === 0 ? (
              <p className="text-xs m-0">No recent actions.</p>
            ) : (
              <ul className="m-0 p-0 list-none space-y-2 max-h-[360px] overflow-y-auto">
                {adminActivityLog.map(a => (
                  <li key={a.id} className="text-sm pt-2">
                    <span style={{ color: "var(--staff-accent)", fontFamily: "var(--font-mono, monospace)", fontSize: 11 }}>{a.action}</span>
                    {a.targetLabel ? ` · ${a.targetLabel}` : ""}
                    <div className="text-xs mt-0.5">
                      {a.actorUsername ? `@${a.actorUsername}` : "admin"}
                      {a.createdAt ? ` · ${new Date(a.createdAt).toLocaleString()}` : ""}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              className="admin-shell__ghost-btn"
              onClick={() => openSheet({ view: "inbox", account: "admin" })}
            >
              OPEN QUEUE
            </button>
          </section>
          </>
        )}

        {/* ── MANAGE EVENTS ── */}
        {activeTab === "events" && canManageCatalog && (
          <div>
            <p className="text-white/40 text-sm mb-4">
              {events.length} events total · assign unclaimed listings to promoters from each row · edit opens full fields.
            </p>
            <div className="flex flex-wrap gap-3 mb-4 items-end">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/35" />
                <input
                  type="search"
                  value={eventSearch}
                  onChange={e => setEventSearch(e.target.value)}
                  placeholder="Search title, venue, day, status..."
                  className={adminFieldClass}
                  style={{ paddingLeft: 34 }}
                  data-testid="admin-events-search"
                />
              </div>
              <div className="min-w-[200px]">
                <label className="display text-[10px] text-white/40 block mb-1" htmlFor="admin-events-sort">
                  SORT BY
                </label>
                <select
                  id="admin-events-sort"
                  value={eventSort}
                  onChange={e => setEventSort(e.target.value as EventSort)}
                  className={adminFieldClass}
                  data-testid="admin-events-sort"
                >
                  {EVENT_SORT_OPTIONS.map(opt => (
                    <option key={opt.key} value={opt.key}>{opt.label}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 mb-6">
              {([
                { key: "all" as EventStatusFilter, label: `All (${events.length})` },
                { key: "unclaimed" as EventStatusFilter, label: `Unclaimed${unclaimedCount > 0 ? ` (${unclaimedCount})` : ""}` },
                { key: "LIVE" as EventStatusFilter, label: "Live" },
                { key: "HIDDEN" as EventStatusFilter, label: "Hidden" },
                { key: "missing_flyer" as EventStatusFilter, label: `No flyer${missingFlyerCount > 0 ? ` (${missingFlyerCount})` : ""}` },
                { key: "user_submitted" as EventStatusFilter, label: `User submitted${userSubmittedCount > 0 ? ` (${userSubmittedCount})` : ""}` },
                { key: "has_checkins" as EventStatusFilter, label: `Has check-ins` },
              ]).map(filter => (
                <button
                  key={filter.key}
                  type="button"
                  onClick={() => setEventStatusFilter(filter.key)}
                  className={`dash-admin-tab ${eventStatusFilter === filter.key ? "active" : ""}`}
                  style={{
                    borderBottom: eventStatusFilter === filter.key ? "2px solid #D4FF00" : "2px solid transparent",
                    marginBottom: 0,
                    padding: "8px 12px",
                    fontSize: 10,
                  }}
                >
                  {filter.label}
                </button>
              ))}
            </div>
            {bulkEventIds.length > 0 && (
              <div
                className="mb-4 p-3 border border-[#FF1FA0]/40 flex flex-wrap items-center gap-3"
                style={{ background: "rgba(255,31,160,0.06)" }}
                data-testid="admin-bulk-events-toolbar"
              >
                <span className="display text-xs text-[#FF1FA0]">{bulkEventIds.length} selected</span>
                <select
                  value={bulkAction}
                  onChange={e => {
                    setBulkAction(e.target.value as typeof bulkAction);
                    setBulkPreview(null);
                  }}
                  className={adminFieldClass}
                  style={{ maxWidth: 180 }}
                >
                  <option value="hide">Hide (HIDDEN)</option>
                  <option value="claimable_on">Claimable on</option>
                  <option value="claimable_off">Claimable off</option>
                </select>
                <button
                  type="button"
                  disabled={bulkBusy}
                  className="zay-action pdx-glass-rebind display text-xs px-3 py-1 border"
                  onClick={async () => {
                    setBulkBusy(true);
                    await (async () => {
                      const res = await apiRequest("POST", "/api/admin/events/bulk/preview", {
                        ids: bulkEventIds,
                        action: bulkAction,
                      });
                      const data = await res.json();
                      if (!res.ok) throw new Error(data.error || "Preview failed");
                      setBulkPreview(data);
                      toast({ title: "Bulk preview ready", description: data.impact });
                    })()
                      .catch((err: unknown) => {
                        toast({ title: "Preview failed", description: parseApiError(err, "Bulk preview failed"), variant: "destructive" });
                      })
                      .finally(() => {
                        setBulkBusy(false);
                      });
                  }}
                >
                  PREVIEW
                </button>
                <button
                  type="button"
                  disabled={bulkBusy || !bulkPreview}
                  className="display text-xs px-3 py-1 border"
                  style={{ borderColor: "#D4FF00", color: "#D4FF00", opacity: bulkPreview ? 1 : 0.4 }}
                  onClick={async () => {
                    setBulkBusy(true);
                    await (async () => {
                      const res = await apiRequest("POST", "/api/admin/events/bulk/execute", {
                        ids: bulkEventIds,
                        action: bulkAction,
                        confirm: true,
                      });
                      const data = await res.json();
                      if (!res.ok) throw new Error(data.error || "Bulk failed");
                      toast({
                        title: `Updated ${data.count || 0} events`,
                        description: data.skipped?.length ? `${data.skipped.length} skipped` : undefined,
                      });
                      setBulkEventIds([]);
                      setBulkPreview(null);
                      queryClient.invalidateQueries({ queryKey: ["/api/admin/events"] });
                      queryClient.invalidateQueries({ queryKey: ["/api/admin/activity"] });
                    })()
                      .catch((err: unknown) => {
                        toast({ title: "Bulk failed", description: parseApiError(err, "Bulk execute failed"), variant: "destructive" });
                      })
                      .finally(() => {
                        setBulkBusy(false);
                      });
                  }}
                >
                  CONFIRM
                </button>
                <button
                  type="button"
                  className="display text-xs px-3 py-1 border border-white/20 text-white/50"
                  onClick={() => {
                    setBulkEventIds([]);
                    setBulkPreview(null);
                  }}
                >
                  CLEAR
                </button>
                {bulkPreview?.impact && (
                  <p className="text-white/45 text-xs w-full m-0">{bulkPreview.impact}</p>
                )}
              </div>
            )}
            {eventsError ? (
              <AdminLoadError label="events" onRetry={() => refetchEvents()} />
            ) : eventsLoading ? (
              <div className="space-y-3">{[1,2,3,4,5].map(i => <div key={i} className="h-16 bg-white/5 animate-pulse border border-white/10" />)}</div>
            ) : events.length === 0 ? (
              <p className="text-white/30 text-center py-12">No events to review yet. New submissions will land here.</p>
            ) : filteredEvents.length === 0 ? (
              <p className="text-white/30 text-center py-12">No events match the current search and filters.</p>
            ) : (
              <div className="space-y-2">
                <p className="text-white/35 text-xs mb-2">
                  Showing {filteredEvents.length} of {events.length} events
                  {unclaimedCount > 0 ? ` · ${unclaimedCount} unclaimed` : ""}
                  {" · "}sorted: {EVENT_SORT_OPTIONS.find(o => o.key === eventSort)?.label || eventSort}
                </p>
                {filteredEvents.map(ev => {
                  const assignDraft = assignHostByEvent[ev.id] ?? "";
                  const posterSrc = eventPosterSrc(ev.posterImageUrl);
                  const checkInCount = (attendanceSummaries[ev.id] ?? attendanceSummaries[String(ev.id)])?.count ?? 0;
                  return (
                  <div key={ev.id} className="border border-white/10" style={{ background: "#111" }}>
                    {/* Row */}
                    <div className="p-4 flex items-center justify-between gap-4 flex-wrap">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <input
                          type="checkbox"
                          checked={bulkEventIds.includes(ev.id)}
                          onChange={() => {
                            setBulkEventIds(prev =>
                              prev.includes(ev.id) ? prev.filter(id => id !== ev.id) : [...prev, ev.id],
                            );
                            setBulkPreview(null);
                          }}
                          aria-label={`Select ${ev.title}`}
                          className="flex-shrink-0"
                          data-testid={`admin-event-select-${ev.id}`}
                        />
                        <div
                          className="flex-shrink-0 border border-white/15 bg-black/50 overflow-hidden"
                          style={{ width: 48, height: 64 }}
                        >
                          {posterSrc ? (
                            <img src={posterSrc} alt="" className="w-full h-full object-cover" onError={e => { e.currentTarget.style.display = "none"; }} />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-white/25 text-[9px] uppercase tracking-wide px-1 text-center">
                              No flyer
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                        <p className="display text-base text-white truncate">{ev.title}</p>
                        <p className="text-white/40 text-xs mt-0.5">
                          {ev.venueName} · {ev.dayOfWeek} · {new Date(ev.dateStart).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                        </p>
                        {isMissingEventFlyer(ev.posterImageUrl) && (
                          <p className="text-white/35 text-[10px] mt-1 uppercase tracking-wide">Missing flyer</p>
                        )}
                        {ev.source === "user_submitted" && (
                          <p className="text-[#00FFFF]/80 text-[10px] mt-1 uppercase tracking-wide">Community submitted</p>
                        )}
                        {checkInCount > 0 && (
                          <p className="text-[#D4FF00]/80 text-[10px] mt-1 uppercase tracking-wide">{checkInCount} check-in{checkInCount === 1 ? "" : "s"}</p>
                        )}
                        {(ev.submittedByProfile || ev.claimedByProfile) && (
                          <div className="mt-2 space-y-1">
                            {ev.submittedByProfile && (
                              <AdminUserIdentity profile={ev.submittedByProfile} size={28} />
                            )}
                            {ev.claimedByProfile && (
                              <div className="flex items-center gap-2">
                                <span className="text-white/30 text-[10px] uppercase tracking-wide">Host</span>
                                <AdminUserIdentity profile={ev.claimedByProfile} size={28} />
                              </div>
                            )}
                          </div>
                        )}
                        {!ev.claimedBy && (
                          <Badge variant="outline" color="orange" size="sm" className="mt-2">
                            UNCLAIMED
                          </Badge>
                        )}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 flex-wrap">
                        <Badge
                          variant="outline"
                          color={ev.status === "LIVE" ? "lime" : "neutral"}
                          size="sm"
                        >
                          {ev.status}
                        </Badge>
                        <a
                          href={`/events?event=${ev.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="display text-xs px-3 py-1 border transition-all"
                          style={{ borderColor: "#19E3FF", color: "#19E3FF" }}
                          data-testid={`admin-event-public-${ev.id}`}
                        >
                          VIEW PUBLIC
                        </a>
                        {ev.source === "user_submitted" && (
                          <span className="sticker text-xs" style={{ color: "#00FFFF", borderColor: "#00FFFF" }}>
                            COMMUNITY
                          </span>
                        )}
                        <button
                          onClick={() => claimableMutation.mutate({ id: ev.id, isClaimable: !ev.isClaimable })}
                          className="flex items-center gap-1 text-sm transition-all"
                          style={{ color: ev.isClaimable ? "#D4FF00" : "#444" }}
                        >
                          {ev.isClaimable ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
                          <span className="display text-xs">{ev.isClaimable ? "CLAIMABLE" : "CLAIM OFF"}</span>
                        </button>
                        <button
                          onClick={() => editingId === ev.id ? setEditingId(null) : startEdit(ev)}
                          className="flex items-center gap-1 display text-xs px-3 py-1 border transition-all"
                          style={{
                            borderColor: editingId === ev.id ? "#00FFFF" : "#333",
                            color: editingId === ev.id ? "#00FFFF" : "#666",
                            background: "transparent",
                          }}
                        >
                          {editingId === ev.id ? <><X size={11} /> CANCEL</> : <><Pencil size={11} /> EDIT</>}
                        </button>
                      </div>
                    </div>

                    {!ev.claimedBy && (
                      <div
                        className="border-t border-white/10 px-4 py-3 flex flex-wrap items-center gap-2"
                        style={{ background: "rgba(255, 140, 0, 0.06)" }}
                      >
                        <span className="display text-[10px] text-white/45 shrink-0">ASSIGN PROMOTER</span>
                        <div className="flex-1 min-w-[200px] max-w-sm">
                          <UsernameAutocomplete
                            value={assignDraft}
                            onChange={val => setAssignHostForEvent(ev.id, val)}
                            placeholder="@username"
                            inputStyle={{ width: "100%", padding: "8px 12px", fontSize: 14, color: "#fff", background: "#000", border: "1px solid rgba(255,255,255,0.2)" }}
                          />
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          accent="cyan"
                          disabled={!assignDraft.trim() || (assignHostMutation.isPending && assignHostMutation.variables?.id === ev.id)}
                          onClick={() => assignHostMutation.mutate({ id: ev.id, username: assignDraft })}
                        >
                          {assignHostMutation.isPending && assignHostMutation.variables?.id === ev.id ? "ASSIGNING..." : "ASSIGN"}
                        </Button>
                      </div>
                    )}

                    {ev.claimedBy && (
                      <div className="border-t border-white/10 px-4 py-2 flex items-center gap-3 flex-wrap" style={{ background: "#0a0a0a" }}>
                        <span className="text-white/35 text-[10px] uppercase tracking-wide">Host</span>
                        <span className="text-sm" style={{ color: "#D4FF00" }}>
                          @{ev.claimedByProfile?.username || ev.claimedBy}
                          {ev.claimedByProfile?.displayName ? ` · ${ev.claimedByProfile.displayName}` : ""}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          accent="pink"
                          disabled={unassignHostMutation.isPending && unassignHostMutation.variables === ev.id}
                          onClick={() => {
                            void confirmSheet({ kicker: "ADMIN · UN-CLAIM", title: `Remove @${ev.claimedBy} from "${ev.title}"?`,
                              body: "They lose host tools for this event and it becomes claimable again. They are not told automatically.",
                              confirmLabel: "Remove host", cancelLabel: "Keep host", destructive: true,
                            }).then(ok => { if (ok) unassignHostMutation.mutate(ev.id); });
                          }}
                        >
                          {unassignHostMutation.isPending && unassignHostMutation.variables === ev.id ? "REMOVING..." : "UNASSIGN"}
                        </Button>
                      </div>
                    )}

                    {/* Inline edit form */}
                    {editingId === ev.id && (
                      <form onSubmit={handleEditSave} className="border-t border-white/10 p-5 space-y-4" style={{ background: "#0b0b0b" }}>
                        {editDuplicateMatches.length > 0 && (
                          <div
                            className="p-4 border space-y-2"
                            style={{ borderColor: "rgba(255, 123, 0, 0.55)", background: "rgba(255, 123, 0, 0.08)" }}
                            data-testid="admin-edit-duplicates"
                          >
                            <p className="display text-xs" style={{ color: "#FF7B00", letterSpacing: "0.1em" }}>
                              POSSIBLE DUPLICATES · {editDuplicateMatches.length}
                            </p>
                            <p className="text-white/45 text-xs">
                              Same matcher as submit queue. High confidence usually means same night / venue.
                            </p>
                            <ul className="space-y-2">
                              {editDuplicateMatches.map(m => {
                                const confColor =
                                  m.confidence === "high" ? "#FF4D4D"
                                    : m.confidence === "medium" ? "#FF7B00"
                                      : "#C8C4BB";
                                return (
                                  <li
                                    key={m.eventId}
                                    className="flex flex-wrap items-center justify-between gap-2 text-sm border border-white/10 px-3 py-2"
                                    style={{ background: "#0a0a0a" }}
                                  >
                                    <div className="min-w-0">
                                      <div className="text-white font-medium truncate">{m.title}</div>
                                      <div className="text-white/40 text-xs">
                                        {m.venueName}
                                        {m.dateStart ? ` · ${String(m.dateStart).slice(0, 16).replace("T", " ")}` : ""}
                                        {m.status ? ` · ${m.status}` : ""}
                                        {m.reasons?.length ? ` · ${m.reasons.slice(0, 2).join(", ")}` : ""}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2 flex-shrink-0">
                                      <span className="display text-[10px] px-2 py-0.5 border" style={{ borderColor: confColor, color: confColor }}>
                                        {m.confidence.toUpperCase()} · {m.score}
                                      </span>
                                      <button
                                        type="button"
                                        className="display text-[10px] px-2 py-1 border border-white/25 text-white/60 hover:border-[#00FFFF] hover:text-[#00FFFF]"
                                        onClick={() => {
                                          const other = events.find(x => x.id === m.eventId);
                                          if (other) startEdit(other);
                                          else toast({ title: "Not in list", description: `Event #${m.eventId} not in current catalog page.`, variant: "destructive" });
                                        }}
                                      >
                                        OPEN #{m.eventId}
                                      </button>
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">TITLE</label>
                            <input value={editForm.title || ""} onChange={e => setEditForm(f => ({ ...f, title: e.target.value }))}
                              className="w-full px-3 py-2 text-white text-sm border border-white/20 bg-black focus:outline-none focus:border-yellow-400" />
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">VENUE NAME</label>
                            <input value={editForm.venueName || ""} onChange={e => setEditForm(f => ({ ...f, venueName: e.target.value }))}
                              className="w-full px-3 py-2 text-white text-sm border border-white/20 bg-black focus:outline-none focus:border-yellow-400" />
                          </div>
                          <div className="md:col-span-2">
                            <label className="display text-xs text-white/40 block mb-1">ADDRESS</label>
                            <input value={editForm.address || ""} onChange={e => setEditForm(f => ({ ...f, address: e.target.value }))}
                              className="w-full px-3 py-2 text-white text-sm border border-white/20 bg-black focus:outline-none focus:border-yellow-400" />
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">NEIGHBORHOOD</label>
                            <input value={editForm.neighborhood || ""} onChange={e => setEditForm(f => ({ ...f, neighborhood: e.target.value }))}
                              className="w-full px-3 py-2 text-white text-sm border border-white/20 bg-black focus:outline-none focus:border-yellow-400" />
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">DAY</label>
                            <select value={editForm.dayOfWeek || ""} onChange={e => setEditForm(f => ({ ...f, dayOfWeek: e.target.value }))}
                              className="w-full px-3 py-2 text-white text-sm border border-white/20 bg-black focus:outline-none focus:border-yellow-400">
                              {EVENT_WEEK_DAYS.map(d => <option key={d} value={d}>{d}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">START TIME</label>
                            <input type="datetime-local" value={editForm.dateStart?.slice(0,16) || ""}
                              onChange={e => setEditForm(f => ({ ...f, dateStart: e.target.value + ":00" }))}
                              className="w-full px-3 py-2 text-white text-sm border border-white/20 bg-black focus:outline-none focus:border-yellow-400" />
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">END TIME</label>
                            <input type="datetime-local" value={editForm.dateEnd?.slice(0,16) || ""}
                              onChange={e => setEditForm(f => ({ ...f, dateEnd: e.target.value + ":00" }))}
                              className="w-full px-3 py-2 text-white text-sm border border-white/20 bg-black focus:outline-none focus:border-yellow-400" />
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">ADMISSION</label>
                            <select value={editForm.admission || "FREE"} onChange={e => setEditForm(f => ({ ...f, admission: e.target.value }))}
                              className="w-full px-3 py-2 text-white text-sm border border-white/20 bg-black focus:outline-none focus:border-yellow-400">
                              {ADMISSION_OPTIONS.map(opt => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">AGE REQUIREMENT</label>
                            <select value={editForm.ageRequirement || "ALL_AGES"} onChange={e => setEditForm(f => ({ ...f, ageRequirement: e.target.value }))}
                              className="w-full px-3 py-2 text-white text-sm border border-white/20 bg-black focus:outline-none focus:border-yellow-400">
                              {["ALL_AGES","18_PLUS","21_PLUS"].map(a => <option key={a} value={a}>{a}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">TICKET URL</label>
                            <input value={editForm.ticketUrl || ""} onChange={e => setEditForm(f => ({ ...f, ticketUrl: e.target.value || null }))}
                              placeholder="https://..." className="w-full px-3 py-2 text-white text-sm border border-white/20 bg-black focus:outline-none focus:border-yellow-400" />
                          </div>
                          <div className="md:col-span-2">
                            <label className="display text-xs text-white/40 block mb-1">EVENT FLYER / POSTER</label>
                            <ImageUploader
                              key={`poster-${editingId}`}
                              endpoint="/api/admin/upload/poster"
                              fieldName="poster"
                              currentUrl={editForm.posterImageUrl || ""}
                              onUploaded={url => setEditForm(f => ({ ...f, posterImageUrl: url || null }))}
                              label="UPLOAD FLYER"
                            />
                            {editForm.posterImageUrl && (
                              <p className="text-white/35 text-xs mt-2 break-all">{editForm.posterImageUrl}</p>
                            )}
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">STATUS</label>
                            <select value={editForm.status || "LIVE"} onChange={e => setEditForm(f => ({ ...f, status: e.target.value }))}
                              className="w-full px-3 py-2 text-white text-sm border border-white/20 bg-black focus:outline-none focus:border-yellow-400">
                              {["LIVE","HIDDEN","CANCELLED"].map(s => <option key={s} value={s}>{s}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">ACCENT COLOR (CARD)</label>
                            <select value={editForm.accentColor || ""} onChange={e => setEditForm(f => ({ ...f, accentColor: e.target.value || null }))}
                              className="w-full px-3 py-2 text-white text-sm border border-white/20 bg-black focus:outline-none focus:border-yellow-400">
                              <option value="">AUTO (POSTER / DAY COLOR)</option>
                              <option value="#0066FF">BLUE #0066FF</option>
                              <option value="#00FFFF">CYAN #00FFFF</option>
                              <option value="#FF1FA0">MAGENTA #FF1FA0</option>
                              <option value="#D4FF00">ACID YELLOW #D4FF00</option>
                              <option value="#7B00FF">VIOLET #7B00FF</option>
                              <option value="#FF7B00">SAFETY ORANGE #FF7B00</option>
                              <option value="#FF0000">RED #FF0000</option>
                              <option value="#2BFF00">ACID GREEN #2BFF00</option>
                              <option value="#FFDD00">AFTERZ YELLOW #FFDD00</option>
                              <option value="#FF5F6D">CORAL #FF5F6D</option>
                            </select>
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">LAT / LNG</label>
                            <div className="flex gap-2">
                              <input type="number" step="any" value={editForm.lat ?? ""} onChange={e => setEditForm(f => ({ ...f, lat: Number(e.target.value) }))}
                                placeholder="45.52..." className="w-full px-3 py-2 text-white text-sm border border-white/20 bg-black focus:outline-none focus:border-yellow-400" />
                              <input type="number" step="any" value={editForm.lng ?? ""} onChange={e => setEditForm(f => ({ ...f, lng: Number(e.target.value) }))}
                                placeholder="-122.67..." className="w-full px-3 py-2 text-white text-sm border border-white/20 bg-black focus:outline-none focus:border-yellow-400" />
                            </div>
                          </div>
                          <div className="flex gap-6 items-center">
                            <label className="display text-xs text-white/40 flex items-center gap-2 cursor-pointer">
                              <input type="checkbox" checked={!!editForm.isSexPositive} onChange={e => setEditForm(f => ({ ...f, isSexPositive: e.target.checked }))} />
                              SEX POSITIVE
                            </label>
                            <label className="display text-xs text-white/40 flex items-center gap-2 cursor-pointer">
                              <input type="checkbox" checked={!!editForm.nudityOk} onChange={e => setEditForm(f => ({ ...f, nudityOk: e.target.checked }))} />
                              NUDITY OK
                            </label>
                          </div>
                          <div className="md:col-span-2">
                            <label className="display text-xs text-white/40 block mb-1">EVENT TYPES</label>
                            <div className="flex flex-wrap gap-2">
                              {EVENT_TYPE_PICKER_LABELS.map(t => {
                                const active = editTypeLabels.includes(t);
                                return (
                                  <button key={t} type="button"
                                    onClick={() => setEditForm(f => ({ ...f, eventTypes: toggleStoredEventType(f.eventTypes, t) }))}
                                    className={`display uppercase text-[10px] px-2 py-1 border ${active ? "border-yellow-400 text-yellow-400" : "border-white/25 text-white/60 hover:border-yellow-400 hover:text-yellow-400"}`}>
                                    {t}
                                  </button>
                                );
                              })}
                            </div>
                            {editUnknownTypeTags.length > 0 && (
                              <p className="text-white/35 text-xs mt-2">Also tagged: {editUnknownTypeTags.join(", ")} (kept as-is)</p>
                            )}
                          </div>
                          <div className="md:col-span-2">
                            <label className="display text-xs text-white/40 block mb-1">DESCRIPTION</label>
                            <textarea rows={3} value={editForm.description || ""} onChange={e => setEditForm(f => ({ ...f, description: e.target.value }))}
                              className="w-full px-3 py-2 text-white text-sm border border-white/20 bg-black focus:outline-none focus:border-yellow-400 resize-y" />
                          </div>
                          <div className="md:col-span-2 border-t border-white/10 pt-4">
                            <label className="display text-xs text-white/40 block mb-1">PROMOTER (PRIMARY HOST)</label>
                            {ev.claimedBy ? (
                              <div className="flex items-center gap-3 flex-wrap">
                                <span className="text-sm" style={{ color: "#D4FF00" }}>
                                  @{ev.claimedByProfile?.username || ev.claimedBy}
                                  {ev.claimedByProfile?.displayName ? ` · ${ev.claimedByProfile.displayName}` : ""}
                                </span>
                                <Button type="button" size="sm" accent="pink"
                                  disabled={unassignHostMutation.isPending && unassignHostMutation.variables === ev.id}
                                  onClick={() => {
                                    void confirmSheet({ kicker: "ADMIN · UN-CLAIM", title: `Remove @${ev.claimedBy} from "${ev.title}"?`,
                                      body: "They lose host tools for this event and it becomes claimable again. They are not told automatically.",
                                      confirmLabel: "Remove host", cancelLabel: "Keep host", destructive: true,
                                    }).then(ok => { if (ok) unassignHostMutation.mutate(ev.id); });
                                  }}>
                                  {unassignHostMutation.isPending && unassignHostMutation.variables === ev.id ? "REMOVING..." : "UNASSIGN"}
                                </Button>
                              </div>
                            ) : (
                              <p className="text-white/35 text-xs">
                                Use the assign row above this form: promoter becomes host, gets approved, and claimable turns off.
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex gap-3 flex-wrap pt-2">
                          <button type="submit" disabled={editEventMutation.isPending}
                            className="zay-action zay-action--solid pdx-glass-rebind display text-sm px-6 py-2 disabled:opacity-50"
                            >
                            {editEventMutation.isPending ? "SAVING..." : "SAVE CHANGES"}
                          </button>
                          <button type="button" onClick={() => setEditingId(null)}
                            className="zay-action pdx-glass-rebind display text-sm px-6 py-2 border"
                            >
                            CANCEL
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );})}
              </div>
            )}
          </div>
        )}

        {/* ── GIG WORK ── */}
        {activeTab === "gigs" && canManageCatalog && (
          <div>
            <p className="text-white/40 text-sm mb-6">
              Edit gig board posts, including your site admin volunteer listing. Changes go live immediately and are not overwritten on server restart.
            </p>
            {gigsError ? (
              <AdminLoadError label="GIGZ posts" onRetry={() => refetchGigs()} />
            ) : gigsLoading ? (
              <div className="space-y-3">{[1, 2, 3].map(i => <div key={i} className="h-16 bg-white/5 animate-pulse border border-white/10" />)}</div>
            ) : gigs.length === 0 ? (
              <p className="text-white/30 text-center py-12">No GIGZ posts yet.</p>
            ) : (
              <div className="space-y-2">
                {gigs.map(gig => (
                  <div key={gig.id} className="border border-white/10" style={{ background: "#111" }}>
                    <div className="p-4 flex items-center justify-between gap-4 flex-wrap">
                      <div className="flex-1 min-w-0">
                        {gig.username && (
                          <AdminUserIdentity
                            profile={{
                              username: gig.username,
                              displayName: gig.displayName,
                              photoUrl: gig.posterPhotoUrl,
                              avatarChoice: gig.avatarChoice,
                              avatarRing: gig.posterAvatarRing,
                              email: gig.contactEmail,
                            }}
                            showEmail
                            size={36}
                            className="mb-2"
                          />
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="display text-base text-white truncate">{gig.title}</p>
                          {(gig.title === SITE_ADMIN_GIG_TITLE || gig.username === SITE_ADMIN_GIG_OWNER) && (
                            <span className="sticker text-xs" style={{ color: "#FF1FA0", borderColor: "#FF1FA0" }}>
                              {gig.username === SITE_ADMIN_GIG_OWNER ? `@${SITE_ADMIN_GIG_OWNER}` : "YOUR POST"}
                            </span>
                          )}
                        </div>
                        <p className="text-white/40 text-xs mt-0.5">
                          {gig.postType === "LOOKING_FOR_WORK" ? "Looking for work" : "Posting gig"}
                          {gig.compensation ? ` · ${gig.compensation}` : ""}
                          {gig.location ? ` · ${gig.location}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 flex-wrap">
                        <Badge
                          variant="outline"
                          color={gig.status === "LIVE" ? "lime" : "neutral"}
                          size="sm"
                        >
                          {gig.status}
                        </Badge>
                        <button
                          type="button"
                          onClick={() => editingGigId === gig.id ? setEditingGigId(null) : startGigEdit(gig)}
                          className="flex items-center gap-1 display text-xs px-3 py-1 border transition-all"
                          style={{
                            borderColor: editingGigId === gig.id ? "#00FFFF" : "#333",
                            color: editingGigId === gig.id ? "#00FFFF" : "#666",
                            background: "transparent",
                          }}
                        >
                          {editingGigId === gig.id ? <><X size={11} /> CANCEL</> : <><Pencil size={11} /> EDIT</>}
                        </button>
                      </div>
                    </div>

                    {gig.status !== "REJECTED" && gig.status !== "REMOVED" && (
                      <div className="px-4 pb-4 border-t border-white/10 pt-4">
                        <p className="text-white/65 text-sm whitespace-pre-wrap mb-3">{gig.description}</p>
                        <AdminBoardReject
                          reasonCode={boardRejectReasons[gigBoardRejectKey(gig.id)] || "OFF_TOPIC"}
                          note={boardRejectNotes[gigBoardRejectKey(gig.id)] || ""}
                          onReasonChange={code => {
                            const key = gigBoardRejectKey(gig.id);
                            setBoardRejectReasons(prev => ({ ...prev, [key]: code }));
                          }}
                          onNoteChange={note => {
                            const key = gigBoardRejectKey(gig.id);
                            setBoardRejectNotes(prev => ({ ...prev, [key]: note }));
                          }}
                          onReject={() => rejectBoardPostMutation.mutate({
                            board: "gigs",
                            id: gig.id,
                            reasonCode: boardRejectReasons[gigBoardRejectKey(gig.id)] || "OFF_TOPIC",
                            note: boardRejectNotes[gigBoardRejectKey(gig.id)] || "",
                          })}
                          pending={rejectBoardPostMutation.isPending}
                        />
                      </div>
                    )}

                    {editingGigId === gig.id && (
                      <form onSubmit={handleGigEditSave} className="border-t border-white/10 p-5 space-y-4" style={{ background: "#0b0b0b" }}>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">POST TYPE</label>
                            <select value={gigEditForm.postType || "POSTING_GIG"} onChange={e => setGigEditForm(f => ({ ...f, postType: e.target.value as AdminGig["postType"] }))}
                              className={adminFieldClass}>
                              <option value="POSTING_GIG">Posting gig</option>
                              <option value="LOOKING_FOR_WORK">Looking for work</option>
                            </select>
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">STATUS</label>
                            <select value={gigEditForm.status || "LIVE"} onChange={e => setGigEditForm(f => ({ ...f, status: e.target.value }))}
                              className={adminFieldClass}>
                              {["LIVE", "PENDING", "REJECTED", "REMOVED"].map(s => <option key={s} value={s}>{s}</option>)}
                            </select>
                          </div>
                          <div className="md:col-span-2">
                            <label className="display text-xs text-white/40 block mb-1">TITLE</label>
                            <input value={gigEditForm.title || ""} onChange={e => setGigEditForm(f => ({ ...f, title: e.target.value }))}
                              className={adminFieldClass} />
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">CONTACT NAME</label>
                            <input value={gigEditForm.name || ""} onChange={e => setGigEditForm(f => ({ ...f, name: e.target.value }))}
                              className={adminFieldClass} />
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">CONTACT EMAIL</label>
                            <input type="email" value={gigEditForm.contactEmail || ""} onChange={e => setGigEditForm(f => ({ ...f, contactEmail: e.target.value }))}
                              className={adminFieldClass} />
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">COMPENSATION</label>
                            <input value={gigEditForm.compensation || ""} onChange={e => setGigEditForm(f => ({ ...f, compensation: e.target.value }))}
                              placeholder="e.g. Volunteer: community help" className={adminFieldClass} />
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">LOCATION</label>
                            <input value={gigEditForm.location || ""} onChange={e => setGigEditForm(f => ({ ...f, location: e.target.value }))}
                              placeholder="Portland / Remote" className={adminFieldClass} />
                          </div>
                          <div>
                            <label className="display text-xs text-white/40 block mb-1">OWNER USER ID</label>
                            <input type="number" min="1" value={gigEditForm.userId ?? ""} onChange={e => setGigEditForm(f => ({ ...f, userId: e.target.value === "" ? null : Number(e.target.value) }))}
                              placeholder="Account that posted this gig" className={adminFieldClass} />
                          </div>
                          <fieldset className="md:col-span-2">
                            <legend className="display text-xs text-white/60 mb-1">LINK TO AN EVENT OCCURRENCE</legend>
                            <p className="text-xs text-white/60 mb-2">
                              {gigEditForm.eventLink
                                ? `Linked to event #${gigEditForm.eventLink.eventId} on ${gigEditForm.eventLink.occurrenceDate} Pacific.`
                                : "Not linked to an event."} Leave both fields blank to keep the current link. The gig owner must host the event.
                            </p>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <label className="text-xs text-white/60">Event ID
                                <input type="number" min="1" step="1" value={gigEventLinkEdit.eventId} onChange={e => setGigEventLinkEdit(f => ({ ...f, eventId: e.target.value }))} className={adminFieldClass} />
                              </label>
                              <label className="text-xs text-white/60">Occurrence date (Pacific)
                                <input type="date" value={gigEventLinkEdit.occurrenceDate} onChange={e => setGigEventLinkEdit(f => ({ ...f, occurrenceDate: e.target.value }))} className={adminFieldClass} />
                              </label>
                            </div>
                          </fieldset>
                          <div className="md:col-span-2">
                            <label className="display text-xs text-white/40 block mb-1">SKILLS</label>
                            <input value={gigEditForm.skills || ""} onChange={e => setGigEditForm(f => ({ ...f, skills: e.target.value }))}
                              className={adminFieldClass} />
                          </div>
                          <div className="flex items-center">
                            <label className="display text-xs text-white/40 flex items-center gap-2 cursor-pointer">
                              <input type="checkbox" checked={!!gigEditForm.isRemote} onChange={e => setGigEditForm(f => ({ ...f, isRemote: e.target.checked }))} />
                              REMOTE OK
                            </label>
                          </div>
                          <div className="md:col-span-2">
                            <label className="display text-xs text-white/40 block mb-1">DESCRIPTION</label>
                            <textarea rows={8} value={gigEditForm.description || ""} onChange={e => setGigEditForm(f => ({ ...f, description: e.target.value }))}
                              className={`${adminFieldClass} resize-y`} />
                          </div>
                        </div>
                        <div className="flex gap-3 flex-wrap pt-2">
                          <button type="submit" disabled={editGigMutation.isPending}
                            className="zay-action zay-action--solid pdx-glass-rebind display text-sm px-6 py-2 disabled:opacity-50"
                            >
                            {editGigMutation.isPending ? "SAVING..." : "SAVE CHANGES"}
                          </button>
                          <button type="button" onClick={() => setEditingGigId(null)}
                            className="zay-action pdx-glass-rebind display text-sm px-6 py-2 border"
                            >
                            CANCEL
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── TEAM ── */}
        {activeTab === "promoters" && (
          <div className="space-y-6">
            {canViewUsers && <details className="admin-inline-row admin-promoter-override">
              <summary>Add or manage a promoter</summary>
              <p className="text-white/70 text-sm mb-3">Find an account by username, email or display name.</p>
              <div className="flex gap-2 flex-wrap">
                <input
                  className="flex-1 min-w-[200px] bg-black border border-white/20 px-3 py-2.5 text-white text-sm placeholder:text-white/30 focus:outline-none focus:border-[#FF7B00]"
                  placeholder="@username, email, or name..."
                  value={userSearchQ}
                  onChange={e => setUserSearchQ(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && void handleUserSearch()}
                  data-testid="promoter-override-search"
                  aria-label="Search for a promoter"
                />
                <button
                  type="button"
                  onClick={() => void handleUserSearch()}
                  disabled={userSearching || !userSearchQ.trim()}
                  className="zay-action pdx-glass-rebind zay-action--solid display text-xs px-5 py-2.5 border flex items-center gap-2 disabled:opacity-40"
                >
                  <Search size={12} /> {userSearching ? "..." : "SEARCH"}
                </button>
              </div>
              {userSearchResults.length > 0 && (
                <div className="mt-4">
                  {userSearchResults.map(u => (
                    <details key={u.id} className="admin-inline-row admin-member-row">
                      <summary>
                        <AdminUserIdentity profile={u} size={36} />
                        <span className="admin-member-role">{u.promoterStatus === "approved" ? "Promoter" : "Member"}</span>
                      </summary>
                      <div className="admin-member-detail">
                        <div className="min-w-0">
                          {u.email && <p className="text-sm break-all">{u.email}</p>}
                        <p className="text-sm mt-2" style={{ color: u.promoterStatus === "approved" ? "#D4FF00" : u.promoterStatus === "pending" ? "#00FFFF" : "#FF0000" }}>
                          promoter: {u.promoterStatus || "none"}
                          {u.subAdmin && <span style={{ color: "#FF1FA0" }}> · SUB-ADMIN</span>}
                        </p>
                      </div>
                      <div className="flex gap-2 flex-wrap">
                        {messageButton(u)}
                        {personalMessageButton(u)}
                        {u.username && (
                          <a
                            href={`/u/${encodeURIComponent(u.username)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="display text-xs px-3 py-1 border"
                            style={{ borderColor: "#19E3FF", color: "#19E3FF" }}
                          >
                            VIEW PUBLIC
                          </a>
                        )}
                        {u.promoterStatus !== "approved" && (
                          <button type="button" onClick={() => setPromoterStatusMutation.mutate({ userId: u.id, status: "approved" })}
                            className="zay-action pdx-glass-rebind display text-xs px-3 py-1 border" >APPROVE</button>
                        )}
                        {u.promoterStatus !== "pending" && (
                          <button type="button" onClick={() => setPromoterStatusMutation.mutate({ userId: u.id, status: "pending" })}
                            className="zay-action pdx-glass-rebind display text-xs px-3 py-1 border" >SET PENDING</button>
                        )}
                        {u.promoterStatus !== "none" && u.promoterStatus !== null && (
                          <button type="button" onClick={() => setPromoterStatusMutation.mutate({ userId: u.id, status: "none" })}
                            className="display text-xs px-3 py-1 border border-white/30 text-white/40">RESET</button>
                        )}
                        {isSuperAdmin && (
                          <button type="button" onClick={() => setSubAdminMutation.mutate({ userId: u.id, grant: !u.subAdmin })}
                            className="display text-xs px-3 py-1 border"
                            style={{ borderColor: "#FF1FA0", color: u.subAdmin ? "#FF1FA0" : "#FF1FA088" }}>
                            {u.subAdmin ? "REVOKE SUB-ADMIN" : "GRANT SUB-ADMIN"}
                          </button>
                        )}
                        {isSuperAdmin && (
                          <button type="button" onClick={() => {
                              if (u.id == null) return;
                              const current = u.username || "";
                              setFixUsernameTarget({ id: u.id, current });
                              setFixUsernameValue(current);
                            }}
                            className="display text-xs px-3 py-1 border border-white/20 text-white/40">
                            FIX USERNAME
                          </button>
                        )}
                      </div>
                      {fixUsernameTarget?.id === u.id && (
                        <div className="flex gap-2 mt-2 items-center w-full">
                          <input
                            value={fixUsernameValue}
                            onChange={e => setFixUsernameValue(e.target.value)}
                            placeholder="new username"
                            className="display text-xs px-2 py-1 border border-white/20 bg-black text-white"
                            style={{ width: 160 }}
                          />
                          <button
                            type="button"
                            onClick={() => setUsernameMutation.mutate({ userId: u.id, username: fixUsernameValue })}
                            disabled={!fixUsernameValue.trim() || setUsernameMutation.isPending}
                            className="zay-action pdx-glass-rebind display text-xs px-3 py-1 border"
                          >SAVE</button>
                          <button type="button" onClick={() => setFixUsernameTarget(null)} className="display text-xs px-2 py-1 text-white/40">CANCEL</button>
                        </div>
                      )}
                    </div>
                    </details>
                  ))}
                </div>
              )}
            </details>}

            {(canViewUsers && usersError) || promotersError ? (
              <AdminLoadError
                label="promoters"
                onRetry={() => {
                  if (canViewUsers) refetchUsers();
                  refetchPromoters();
                }}
              />
            ) : (canViewUsers && usersLoading) || promotersLoading ? (
              <div className="space-y-3">{[1, 2, 3].map(i => <div key={i} className="h-20 bg-white/5 animate-pulse border border-white/10" />)}</div>
            ) : (
              <>
                {canViewUsers && <div>
                  <p className="display text-sm mb-3" style={{ color: "#D4FF00" }}>
                    PROMOTERS &amp; ADMINS · {approvedPromoters.length}
                  </p>
                  {approvedPromoters.length === 0 ? (
                    <p className="text-white/30 text-sm">No approved promoters or admins yet. Use search above to grant status.</p>
                  ) : (
                    <div>
                      {approvedPromoters.map(u => {
                        const isAdminRow = u.isOwner || u.subAdmin || siteAdminUserIds.has(u.id);
                        const isApprovedPromoter = u.promoterStatus === "approved";
                        return (
                        <details key={u.id} className="admin-inline-row admin-member-row">
                      <summary>
                        <AdminUserIdentity profile={u} size={36} />
                        <span className="admin-member-role">{isAdminRow ? "Admin" : "Promoter"}</span>
                      </summary>
                      <div className="admin-member-detail">
                        <div className="min-w-0">
                          {u.email && <p className="text-sm break-all">{u.email}</p>}
                            <p className="text-sm mt-2" style={{ color: isApprovedPromoter ? "#D4FF00" : "#D4FF00" }}>
                              {isApprovedPromoter ? "promoter: approved" : "promoter: none"}
                              {u.isOwner && <span style={{ color: "#D4FF00" }}> · SITE ADMIN</span>}
                              {u.subAdmin && !u.isOwner && <span style={{ color: "#FF1FA0" }}> · SUB-ADMIN</span>}
                              {isAdminRow && !u.isOwner && !u.subAdmin && (
                                <span style={{ color: "#D4FF00" }}> · SITE ADMIN</span>
                              )}
                              {u.createdAt && (
                                <span className="text-white/35"> · joined {new Date(u.createdAt).toLocaleDateString()}</span>
                              )}
                            </p>
                          </div>
                          <div className="flex gap-2 flex-wrap">
                            {messageButton(u)}
                            {personalMessageButton(u)}
                            {u.username && (
                              <a
                                href={`/u/${encodeURIComponent(u.username)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="display text-xs px-3 py-1 border"
                                style={{ borderColor: "#19E3FF", color: "#19E3FF" }}
                              >
                                VIEW PUBLIC
                              </a>
                            )}
                            {!u.isOwner && isApprovedPromoter && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setPromoterStatusMutation.mutate({ userId: u.id, status: "pending" })}
                                  className="zay-action pdx-glass-rebind display text-xs px-3 py-1 border"
                                >
                                  SET PENDING
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPromoterStatusMutation.mutate({ userId: u.id, status: "none" })}
                                  className="display text-xs px-3 py-1 border border-white/30 text-white/40"
                                >
                                  REVOKE
                                </button>
                              </>
                            )}
                            {!u.isOwner && !isApprovedPromoter && (
                              <button
                                type="button"
                                onClick={() => setPromoterStatusMutation.mutate({ userId: u.id, status: "approved" })}
                                className="zay-action pdx-glass-rebind display text-xs px-3 py-1 border"
                              >
                                GRANT PROMOTER
                              </button>
                            )}
                            {isSuperAdmin && !u.isOwner && (
                              <button
                                type="button"
                                onClick={() => setSubAdminMutation.mutate({ userId: u.id, grant: !u.subAdmin })}
                                className="display text-xs px-3 py-1 border"
                                style={{ borderColor: "#FF1FA0", color: u.subAdmin ? "#FF1FA0" : "#FF1FA088" }}
                              >
                                {u.subAdmin ? "REVOKE SUB-ADMIN" : "GRANT SUB-ADMIN"}
                              </button>
                            )}
                          </div>
                        </div>
                    </details>
                        );
                      })}
                    </div>
                  )}
                </div>}

                {/* Pending requests */}
                <div>
                  <p className="display text-sm mb-3" style={{ color: "#00FFFF" }}>
                    PENDING REQUESTS · {Math.max(pendingPromoterUsers.length, pendingPromoters.length)}
                  </p>
                  {pendingPromoters.length === 0 && pendingPromoterUsers.length === 0 ? (
                    <p className="text-white/30 text-sm">No pending promoter applications.</p>
                  ) : (
                    <div className="space-y-2">
                      {(pendingPromoters.length > 0 ? pendingPromoters : pendingPromoterUsers).map(u => {
                        const uid = u.id as number;
                        const proofUrl = "ticketUrl" in u ? publicHttpUrl(u.ticketUrl) : null;
                        return (
                        <div
                          key={uid}
                          className="p-4 border border-white/10 flex items-center justify-between gap-4 flex-wrap"
                          style={{ background: "#0b0b0b" }}
                        >
                          <div className="min-w-0 flex-1">
                            <AdminUserIdentity profile={u} showEmail size={40} />
                            <p className="text-xs mt-2 ml-[52px] text-white/45">
                              {"eventTitle" in u && u.eventTitle
                                ? `Claiming: ${u.eventTitle}`
                                : "Promoter application"}
                              {"submitterOrg" in u && u.submitterOrg ? ` · ${u.submitterOrg}` : ""}
                              {"claimReason" in u && u.claimReason ? (
                                <span className="block mt-1 text-white/35 line-clamp-2">{String(u.claimReason)}</span>
                              ) : null}
                              {proofUrl && <a className="block mt-2 underline text-white/80" href={proofUrl} target="_blank" rel="noopener noreferrer">View application proof</a>}
                            </p>
                          </div>
                          <div className="flex gap-2 flex-wrap">
                            {messageButton(u)}
                            {personalMessageButton(u)}
                            <button
                              type="button"
                              onClick={() => approvePromoterMutation.mutate(uid)}
                              disabled={approvePromoterMutation.isPending}
                              className="zay-action pdx-glass-rebind display text-xs px-3 py-1 border"
                            >
                              APPROVE
                            </button>
                            <button
                              type="button"
                              onClick={() => denyPromoterMutation.mutate(uid)}
                              disabled={denyPromoterMutation.isPending}
                              className="display text-xs px-3 py-1 border border-white/30 text-white/40"
                            >
                              DENY
                            </button>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {activeTab === "venue-claims" && (
          <div className="space-y-8">
            <div>
              <p className="display text-sm mb-3" style={{ color: "#19E3FF" }}>VENUE CLAIMS ({businessClaims.length})</p>
              {businessClaimsError ? (
                <p className="text-xs" style={{ color: "#FF0000" }}>Could not load venue claims.</p>
              ) : businessClaimsLoading ? (
                <p className="text-white/30 text-xs">Loading…</p>
              ) : businessClaims.length === 0 ? (
                <p className="text-white/30 text-xs">No pending venue claims.</p>
              ) : (
                <div className="space-y-2">
                  {businessClaims.map((claim: any) => (
                    <div key={claim.id} className="p-4 border border-white/10 flex items-center justify-between gap-4 flex-wrap" style={{ background: "#0b0b0b" }}>
                      <div className="min-w-0 flex-1">
                        <p className="text-white text-sm font-semibold">{claim.businessName}</p>
                        <p className="text-white/50 text-xs mt-1">@{claim.username || claim.email}: {claim.claimReason}</p>
                      </div>
                      <div className="flex gap-2 flex-wrap">
                        {claim.businessId != null && (
                          <a
                            href={`/directory?place=${claim.businessId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="display text-xs px-3 py-1 border"
                            style={{ borderColor: "#19E3FF", color: "#19E3FF" }}
                          >
                            VIEW PUBLIC
                          </a>
                        )}
                        <button
                          onClick={() => businessClaimMutation.mutate({ id: claim.id, action: "approve" })}
                          disabled={businessClaimMutation.isPending}
                          className="zay-action pdx-glass-rebind display text-xs px-3 py-1 border"
                        >APPROVE</button>
                        <button
                          onClick={() => businessClaimMutation.mutate({ id: claim.id, action: "deny" })}
                          disabled={businessClaimMutation.isPending}
                          className="display text-xs px-3 py-1 border border-white/30 text-white/40"
                        >DENY</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="display text-sm mb-3" style={{ color: "#FF7B00" }}>NEW VENUE SUBMISSIONS ({businessSubmissions.length})</p>
              {businessSubmissionsError ? (
                <p className="text-xs" style={{ color: "#FF0000" }}>Could not load new venue submissions.</p>
              ) : businessSubmissionsLoading ? (
                <p className="text-white/30 text-xs">Loading…</p>
              ) : businessSubmissions.length === 0 ? (
                <p className="text-white/30 text-xs">No pending new-venue submissions.</p>
              ) : (
                <div className="space-y-2">
                  {businessSubmissions.map((sub: any) => (
                    <div key={sub.id} className="p-4 border border-white/10" style={{ background: "#0b0b0b" }}>
                      <div className="flex items-center justify-between gap-4 flex-wrap">
                        <div className="min-w-0 flex-1">
                          <p className="text-white text-sm font-semibold">{sub.name} <span className="text-white/40 font-normal">· {sub.type}</span></p>
                          <p className="text-white/50 text-xs mt-1">{sub.address || "No address given"} {sub.neighborhood ? `· ${sub.neighborhood}` : ""}</p>
                          {sub.buildingName && <p>Building · {sub.buildingName}</p>}
                          {sub.entrance && <p>Entrance · {sub.entrance}</p>}
                          <p className="text-white/50 text-xs mt-1">{sub.description}</p>
                          {sub.logoImageUrl && (
                            <img src={sub.logoImageUrl} alt="Candidate logo" style={{ height: 48, marginTop: 8, borderRadius: 4, border: "1px solid #333" }} />
                          )}
                        </div>
                        <div className="flex gap-2 flex-wrap">
                          <button
                            onClick={() => businessSubmissionMutation.mutate({ id: sub.id, action: "approve" })}
                            disabled={businessSubmissionMutation.isPending}
                            className="zay-action pdx-glass-rebind display text-xs px-3 py-1 border"
                          >APPROVE</button>
                          <button
                            onClick={() => businessSubmissionMutation.mutate({ id: sub.id, action: "deny" })}
                            disabled={businessSubmissionMutation.isPending}
                            className="display text-xs px-3 py-1 border border-white/30 text-white/40"
                          >DENY</button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {isPrimaryOwner && <div>
              <p className="display text-sm mb-3" style={{ color: "#FF1FA0" }}>LOGO REQUESTS ({businessLogoRequests.length})</p>
              {businessLogoRequestsError ? (
                <p className="text-xs" style={{ color: "#FF0000" }}>Could not load logo requests.</p>
              ) : businessLogoRequestsLoading ? (
                <p className="text-white/30 text-xs">Loading…</p>
              ) : businessLogoRequests.length === 0 ? (
                <p className="text-white/30 text-xs">No pending logo requests.</p>
              ) : (
                <div className="space-y-2">
                  {businessLogoRequests.map((req: any) => (
                    <div key={req.id} className="p-4 border border-white/10 flex items-center justify-between gap-4 flex-wrap" style={{ background: "#0b0b0b" }}>
                      <div className="min-w-0 flex-1 flex items-center gap-3">
                        <img src={req.imageUrl} alt="Candidate logo" style={{ height: 56, width: 56, objectFit: "contain", borderRadius: 4, border: "1px solid #333", background: "#000" }} />
                        <p className="text-white text-sm font-semibold">{req.businessName}</p>
                      </div>
                      <div className="flex gap-2 flex-wrap">
                        <button
                          onClick={() => businessLogoRequestMutation.mutate({ id: req.id, action: "approve" })}
                          disabled={businessLogoRequestMutation.isPending}
                          className="zay-action pdx-glass-rebind display text-xs px-3 py-1 border"
                        >APPROVE AS-IS</button>
                        <button
                          onClick={() => businessLogoRequestMutation.mutate({ id: req.id, action: "deny" })}
                          disabled={businessLogoRequestMutation.isPending}
                          className="display text-xs px-3 py-1 border border-white/30 text-white/40"
                        >DENY</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>}

            <div>
              <p className="display text-sm mb-2" style={{ color: "#D4FF00" }}>
                FULL DIRECTORY ({adminDirectory.length})
              </p>
              <p className="text-white/40 text-xs mb-3">
                Every place in the Directory. Assign a member as owner the same way you assign event hosts -
                they get listing control and a guide inbox notice.
              </p>
              <div className="flex flex-wrap gap-2 mb-3 items-center">
                <input
                  className="flex-1 min-w-[200px] max-w-md bg-black border border-white/20 px-3 py-2 text-white text-sm placeholder:text-white/30 focus:outline-none focus:border-white/50"
                  placeholder="Filter by name, type, neighborhood, owner…"
                  value={directoryFilter}
                  onChange={(e) => setDirectoryFilter(e.target.value)}
                />
                <div className="flex gap-1 flex-wrap">
                  {(
                    [
                      ["all", "All"],
                      ["unowned", "Unowned"],
                      ["owned", "Owned"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setDirectoryOwnerFilter(key)}
                      className="display text-[10px] px-3 py-1.5 border"
                      style={{
                        borderColor: directoryOwnerFilter === key ? "#D4FF00" : "#333",
                        color: directoryOwnerFilter === key ? "#D4FF00" : "#666",
                        background: "transparent",
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {adminDirectoryError ? (
                <p className="text-xs" style={{ color: "#FF0000" }}>Could not load directory.</p>
              ) : adminDirectoryLoading ? (
                <p className="text-white/30 text-xs">Loading directory…</p>
              ) : filteredAdminDirectory.length === 0 ? (
                <p className="text-white/30 text-xs">No venues match this filter.</p>
              ) : (
                <div className="space-y-2">
                  <p className="text-white/35 text-xs mb-1">
                    Showing {filteredAdminDirectory.length} of {adminDirectory.length}
                    {" · "}
                    {adminDirectory.filter((b) => !b.ownerId).length} unowned
                  </p>
                  {filteredAdminDirectory.map((biz) => {
                    const assignDraft = assignOwnerByBusiness[biz.id] ?? "";
                    return (
                      <div key={biz.id} className="border border-white/10" style={{ background: "#111" }}>
                        <div className="p-4 flex items-center justify-between gap-4 flex-wrap">
                          <div className="min-w-0 flex-1">
                            <p className="text-white text-sm font-semibold">{biz.name}</p>
                            <p className="text-white/40 text-xs mt-0.5">
                              {biz.type}
                              {biz.neighborhood ? ` · ${biz.neighborhood}` : ""}
                              {biz.address ? ` · ${biz.address}` : ""}
                            </p>
                            {!biz.ownerId && (
                              <Badge variant="outline" color="orange" size="sm" className="mt-2">
                                UNOWNED
                              </Badge>
                            )}
                          </div>
                          <a
                            href={`/directory?place=${biz.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="display text-xs px-3 py-1 border transition-all"
                            style={{ borderColor: "#19E3FF", color: "#19E3FF" }}
                          >
                            VIEW PUBLIC
                          </a>
                        </div>

                        {!biz.ownerId ? (
                          <div
                            className="border-t border-white/10 px-4 py-3 flex flex-wrap items-center gap-2"
                            style={{ background: "rgba(212, 255, 0, 0.05)" }}
                          >
                            <span className="display text-[10px] text-white/45 shrink-0">ASSIGN OWNER</span>
                            <div className="flex-1 min-w-[200px] max-w-sm">
                              <UsernameAutocomplete
                                value={assignDraft}
                                onChange={(val) => setAssignOwnerForBusiness(biz.id, val)}
                                placeholder="@username"
                                inputStyle={{
                                  width: "100%",
                                  padding: "8px 12px",
                                  fontSize: 14,
                                  color: "#fff",
                                  background: "#000",
                                  border: "1px solid rgba(255,255,255,0.2)",
                                }}
                              />
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              accent="cyan"
                              disabled={
                                !assignDraft.trim() ||
                                (assignVenueOwnerMutation.isPending &&
                                  assignVenueOwnerMutation.variables?.id === biz.id)
                              }
                              onClick={() =>
                                assignVenueOwnerMutation.mutate({ id: biz.id, username: assignDraft })
                              }
                            >
                              {assignVenueOwnerMutation.isPending &&
                              assignVenueOwnerMutation.variables?.id === biz.id
                                ? "ASSIGNING..."
                                : "ASSIGN"}
                            </Button>
                          </div>
                        ) : (
                          <div
                            className="border-t border-white/10 px-4 py-2 flex items-center gap-3 flex-wrap"
                            style={{ background: "#0a0a0a" }}
                          >
                            <span className="text-white/35 text-[10px] uppercase tracking-wide">Owner</span>
                            {biz.ownerProfile ? (
                              <AdminUserIdentity profile={biz.ownerProfile} size={28} />
                            ) : (
                              <span className="text-sm" style={{ color: "#D4FF00" }}>
                                user #{biz.ownerId}
                              </span>
                            )}
                            <div className="flex-1 min-w-[160px] max-w-xs">
                              <UsernameAutocomplete
                                value={assignDraft}
                                onChange={(val) => setAssignOwnerForBusiness(biz.id, val)}
                                placeholder="Reassign @username"
                                inputStyle={{
                                  width: "100%",
                                  padding: "6px 10px",
                                  fontSize: 13,
                                  color: "#fff",
                                  background: "#000",
                                  border: "1px solid rgba(255,255,255,0.15)",
                                }}
                              />
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              accent="cyan"
                              disabled={
                                !assignDraft.trim() ||
                                (assignVenueOwnerMutation.isPending &&
                                  assignVenueOwnerMutation.variables?.id === biz.id)
                              }
                              onClick={() =>
                                assignVenueOwnerMutation.mutate({ id: biz.id, username: assignDraft })
                              }
                            >
                              REASSIGN
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              accent="pink"
                              disabled={
                                unassignVenueOwnerMutation.isPending &&
                                unassignVenueOwnerMutation.variables === biz.id
                              }
                              onClick={() => {
                                const who =
                                  biz.ownerProfile?.username ||
                                  biz.ownerProfile?.displayName ||
                                  String(biz.ownerId);
                                void confirmSheet({
                                  kicker: "ADMIN · VENUE OWNER",
                                  title: `Remove @${who} as owner of "${biz.name}"?`,
                                  body: "They lose the venue dashboard and the listing goes back to unowned.",
                                  confirmLabel: "Remove owner", cancelLabel: "Keep owner", destructive: true,
                                }).then(ok => { if (ok) unassignVenueOwnerMutation.mutate(biz.id); });
                              }}
                            >
                              {unassignVenueOwnerMutation.isPending &&
                              unassignVenueOwnerMutation.variables === biz.id
                                ? "REMOVING..."
                                : "UNASSIGN"}
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === "users" && canViewUsers && (
          <div>
            {newUsersToday.length > 0 && (
              <div id="new-users-today" style={{ marginBottom: 28, padding: 16, border: "1px solid #D4FF0033", background: "#0a0f00" }}>
                <p className="display text-sm" style={{ color: "#D4FF00", marginBottom: 12 }}>
                  <Sprout size={16} aria-hidden="true" /> NEW TODAY: {newUsersToday.length} {newUsersToday.length === 1 ? "person" : "people"} joined
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {newUsersToday.map(u => (
                    <div key={u.id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <div style={{ width: 36, height: 36, borderRadius: "50%", background: "#1a1a1a", border: "1px solid #D4FF0044", overflow: "hidden", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "#D4FF00", fontFamily: "var(--font-display)", fontSize: 14 }}>
                        {u.photoUrl ? <img src={u.photoUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (u.displayName || u.username).slice(0, 1).toUpperCase()}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ color: "#fff", fontSize: 13, fontWeight: 600 }}>{u.displayName || u.username}</div>
                        <div style={{ color: "#666", fontSize: 11 }}>@{u.username} · {u.email} · {new Date(u.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 16 }}>
              <p className="text-white/40 text-sm" style={{ margin: 0 }}>
                Every registered account on Zaylist. Search by username, email, or display name.
              </p>
              {isSuperAdmin && (
                <button
                  type="button"
                  className="zay-action pdx-glass-rebind zay-action--destructive display text-xs px-4 py-2 border"
                  disabled={purgeQaMutation.isPending}
                  onClick={() => purgeQaMutation.mutate()}
                >
                  {purgeQaMutation.isPending ? "PURGING…" : "PURGE QA TEST ACCOUNTS"}
                </button>
              )}
            </div>
            <div className="flex gap-2 mb-4 max-w-xl">
              <input
                className="flex-1 bg-black border border-white/20 px-3 py-2 text-white text-sm placeholder:text-white/30 focus:outline-none focus:border-white/50"
                placeholder="Filter users..."
                value={allUsersFilter}
                onChange={e => setAllUsersFilter(e.target.value)}
              />
              {allUsersFilter && (
                <button
                  type="button"
                  onClick={() => setAllUsersFilter("")}
                  className="display text-xs px-4 py-2 border border-white/30 text-white/60"
                >
                  CLEAR
                </button>
              )}
            </div>

            {usersError ? (
              <AdminLoadError label="users" onRetry={() => refetchUsers()} />
            ) : usersLoading ? (
              <div className="space-y-3">{[1, 2, 3, 4].map(i => <div key={i} className="h-20 bg-white/5 animate-pulse border border-white/10" />)}</div>
            ) : filteredAllUsers.length === 0 ? (
              <p className="text-white/30">{allUsersFilter ? "No users match that filter." : "No registered users yet."}</p>
            ) : (
              <div className="space-y-2">
                <p className="text-white/30 text-xs mb-2">
                  Showing {filteredAllUsers.length}{allUsersFilter ? ` of ${allUsers.length}` : ""} users · newest first
                </p>
                {filteredAllUsers.map(u => (
                  <details key={u.id} className="admin-inline-row admin-member-row">
                      <summary>
                        <AdminUserIdentity profile={u} size={36} />
                        <span className="admin-member-role">{u.isOwner || u.subAdmin ? "Admin" : u.promoterStatus === "approved" ? "Promoter" : u.status}</span>
                      </summary>
                      <div className="admin-member-detail">
                        <div className="min-w-0">
                          {u.email && <p className="text-sm break-all">{u.email}</p>}
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        {u.isOwner && (
                          <span className="sticker text-xs" style={{ color: "#D4FF00", borderColor: "#D4FF00" }}>SITE ADMIN</span>
                        )}
                        {u.subAdmin && (
                          <span className="sticker text-xs" style={{ color: "#FF1FA0", borderColor: "#FF1FA0" }}>SUB-ADMIN</span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-3 mt-2 text-sm">
                        {u.promoterStatus && u.promoterStatus !== "none" && (
                          <span style={{ color: u.promoterStatus === "approved" ? "#D4FF00" : u.promoterStatus === "pending" ? "#00FFFF" : "#FF0000" }}>
                            promoter: {u.promoterStatus}
                          </span>
                        )}
                        <span className="text-white/35">id: {u.id}</span>
                        {u.googleLinked && <span className="text-white/35">Google linked</span>}
                        <span className="text-white/35">status: {u.status}</span>
                        {u.createdAt && (
                          <span className="text-white/35">joined {new Date(u.createdAt).toLocaleString()}</span>
                        )}
                        {/* Community Standards status readout disconnected for now —
                            it was informational only (never gated admin promotion),
                            but the red "not agreed" label read like a block. */}
                        {(u.accountStatus === "suspended" || u.status === "suspended") && (
                          <span style={{ color: "#FF8C00" }}>
                            suspended
                            {u.suspendReasonLabel ? `: ${u.suspendReasonLabel}` : ""}
                            {u.suspendUntil
                              ? ` until ${new Date(u.suspendUntil).toLocaleString()}`
                              : " (no end)"}
                          </span>
                        )}
                        {u.shadowBanned && (
                          <span style={{ color: "#B06BFF" }}>
                            shadow ban
                            {u.shadowBanReasonLabel ? `: ${u.shadowBanReasonLabel}` : ""}
                            {u.shadowBanUntil
                              ? ` until ${new Date(u.shadowBanUntil).toLocaleString()}`
                              : " (no end)"}
                          </span>
                        )}
                        {(u.accountStatus === "deleted" || u.status === "deleted") && (
                          <span style={{ color: "#FF0000" }}>deleted</span>
                        )}
                      </div>
                    </div>
                    {renderPromoterControls(u)}
                  </div>
                    </details>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "team" && canManageTeam && (
          <div className="admin-team-list">
            {isPrimaryOwner && <button type="button" className="admin-inline-link" onClick={() => setAdminTab("qsearch")}>QSearch agent access ›</button>}
            <details className="admin-inline-row">
              <summary>Queue assignments · {teamQueueClaims.length}</summary>
              {teamQueueClaims.length === 0 ? (
                <p className="text-white/30 text-xs m-0">No active queue claims.</p>
              ) : (
                <ul className="m-0 p-0 list-none space-y-2">
                  {teamQueueClaims.map(c => (
                    <li key={`${c.queueKind}-${c.entityId}`} className="text-sm text-white/75 flex flex-wrap gap-2 justify-between border-t border-white/10 pt-2">
                      <span>
                        <span style={{ color: "#19E3FF" }}>{c.queueKind}</span>
                        {` #${c.entityId}`}
                      </span>
                      <span className="text-white/45 text-xs">
                        @{c.assigneeUsername || "?"}
                        {c.claimedAt ? ` · ${new Date(c.claimedAt).toLocaleString()}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                className="zay-action pdx-glass-rebind display text-xs px-3 py-1 border mt-3"
                onClick={() => openSheet({ view: "inbox", account: "admin" })}
              >
                OPEN QUEUE
              </button>
            </details>
            <details className="admin-inline-row">
              <summary>Add site admin</summary>
              <form
                className="border border-white/10 p-5 space-y-4 max-w-xl"
                style={{ background: "#111" }}
                onSubmit={e => {
                  e.preventDefault();
                  if (!teamIdentifier.trim()) return;
                  grantAdminMutation.mutate();
                }}
              >
                <div>
                  <label className="display text-xs text-white/40 block mb-1">USERNAME OR EMAIL</label>
                  <UsernameAutocomplete
                    value={teamIdentifier}
                    onChange={setTeamIdentifier}
                    placeholder="@username or email@example.com"
                    inputStyle={{ width: "100%" }}
                    className={adminFieldClass}
                  />
                </div>
                <div>
                  <label className="display text-xs text-white/40 block mb-1">NOTE (OPTIONAL)</label>
                  <input
                    value={teamNote}
                    onChange={e => setTeamNote(e.target.value)}
                    placeholder="e.g. Pride weekend moderation"
                    className={adminFieldClass}
                  />
                </div>
                <button
                  type="submit"
                  disabled={grantAdminMutation.isPending || !teamIdentifier.trim()}
                  className="zay-action zay-action--solid pdx-glass-rebind display text-sm px-6 py-2 disabled:opacity-50"
                >
                  {grantAdminMutation.isPending ? "ADDING..." : "GRANT ADMIN ACCESS"}
                </button>
              </form>
            </details>

            {teamError ? (
              <AdminLoadError label="site admins" onRetry={() => refetchTeam()} />
            ) : teamLoading ? (
              <div className="space-y-3">{[1, 2].map(i => <div key={i} className="h-16 bg-white/5 animate-pulse border border-white/10" />)}</div>
            ) : teamAdmins.length === 0 ? (
              <p className="text-white/30">No site admins yet. Add someone who already has a registered account.</p>
            ) : (
              <div>
                {teamAdmins.map(member => {
                  const activityLine = formatTeamActivityLine(member);
                  return (
                  <details key={member.userId} className="admin-inline-row admin-member-row">
                      <summary>
                        <AdminUserIdentity profile={{ ...member, id: member.userId }} size={36} />
                        <span className="admin-member-role">{member.protected ? "Protected" : "Site admin"}</span>
                      </summary>
                      <div className="admin-member-detail">
                        <div className="min-w-0">
                          {member.email && <p className="text-sm break-all">{member.email}</p>}
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        {member.protected && (
                          <span className="sticker text-xs" style={{ color: "#D4FF00", borderColor: "#D4FF00" }}>
                            SITE ADMIN
                          </span>
                        )}
                        {!member.protected && member.note && (
                          <span className="text-white/45 text-[11px] leading-snug">{member.note}</span>
                        )}
                      </div>
                      {activityLine && (
                        <p
                          className="mt-2 text-sm leading-snug"
                          style={{ color: "#19E3FF" }}
                          title="Last admin or promoter activity"
                        >
                          {activityLine}
                        </p>
                      )}
                      <p className="text-white/70 text-sm mt-1.5 leading-snug">
                        {member.protected
                          ? "Protected site admin"
                          : `Granted${member.grantedByUsername ? ` by @${member.grantedByUsername}` : ""}`}
                        {" · "}
                        {new Date(member.grantedAt).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex gap-2 flex-wrap items-center">
                      {personalMessageButton(member)}
                      {!member.protected && (
                        <button
                          type="button"
                          onClick={() => revokeAdminMutation.mutate(member.userId)}
                          disabled={revokeAdminMutation.isPending}
                          className="zay-action pdx-glass-rebind zay-action--destructive display text-xs px-4 py-2 border-2"
                        >
                          REMOVE
                        </button>
                      )}
                    </div>
                  </div>
                    </details>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === "ads" && isPrimaryOwner && <AdManager />}

        </div>
      </HubV2Shell>

      {messageTarget && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.8)" }}
          role="dialog"
          aria-modal="true"
          aria-label={
            messageTarget.as === "personal"
              ? `Message @${messageTarget.username} as ${signedInAdminLabel}`
              : `Message @${messageTarget.username} as Zaylist`
          }
          onClick={() => !messageSending && setMessageTarget(null)}
        >
          <div
            className="w-full max-w-md border border-white/15 p-5"
            style={{ background: "#0b0b0b" }}
            onClick={e => e.stopPropagation()}
          >
            <p
              className="display text-sm"
              style={{ color: messageTarget.as === "personal" ? "#D4FF00" : "#19E3FF" }}
            >
              {messageTarget.as === "personal"
                ? `MESSAGE FROM ${signedInAdminLabel.toUpperCase()}`
                : "MESSAGE AS ZAYLIST"}
            </p>
            <h2 className="text-white text-lg mt-1 mb-1">
              @{messageTarget.username}
              {messageTarget.displayName ? (
                <span className="text-white/40 text-sm font-normal"> · {messageTarget.displayName}</span>
              ) : null}
            </h2>
            <p className="text-white/40 text-xs mb-3">
              {messageTarget.as === "personal"
                ? `Sends from your personal account (${signedInAdminLabel}). Their reply lands in your Personal inbox - not shared admin.`
                : "Sends as Zaylist. Their reply lands in shared Admin · Inbox."}
            </p>
            <textarea
              value={messageBody}
              onChange={e => setMessageBody(e.target.value)}
              rows={5}
              placeholder="Write a note… lands in their Hub inbox."
              className="w-full bg-black border border-white/20 px-3 py-2 text-white text-sm placeholder:text-white/30 focus:outline-none focus:border-white/50"
              autoFocus
            />
            <div className="flex gap-2 justify-end mt-4">
              <button
                type="button"
                className="display text-xs px-4 py-2 border border-white/25 text-white/50"
                onClick={() => setMessageTarget(null)}
                disabled={messageSending}
              >
                CANCEL
              </button>
              <button
                type="button"
                className="display text-xs px-4 py-2 border"
                style={
                  messageTarget.as === "personal"
                    ? { borderColor: "#D4FF00", color: "#000", background: "#D4FF00" }
                    : { borderColor: "#19E3FF", color: "#000", background: "#19E3FF" }
                }
                onClick={() => void sendAdminMessage()}
                disabled={messageSending || !messageBody.trim()}
              >
                {messageSending
                  ? "SENDING…"
                  : messageTarget.as === "personal"
                    ? `SEND AS ${signedInAdminLabel.toUpperCase()}`
                    : "SEND AS GUIDE"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
