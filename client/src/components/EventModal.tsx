import { EventHostNotice } from "./events/EventHostNotice";
import { confirmSheet } from "@/components/ConfirmSheet";
import {pacificCalendarDate} from '@shared/missedConnections';
import { useResponsivePoster } from "@/lib/useResponsivePoster";
import { restoreOriginalPoster, POSTER_DETAIL_SIZES } from "@/lib/responsivePoster";
import { CardArtworkGlass } from "./CardArtworkGlass";
import { useSavedEvents } from "@/hooks/useSavedEvents";
import { ResourceCardMotif } from "./resources/ResourceCardMotif";
import "./RoomDoorways.css";
import { dayAccentToken, dayTextToken, dayInkToken, dayComplementToken } from "@/lib/dsColors";
import { roomToast } from "@/lib/roomToast";
import { ArrowRight } from "lucide-react";
import { ArrowUpRight } from "lucide-react";
import { Check } from "lucide-react";
import { Button } from "@/components/ds";
import DetailActions from "./DetailActions";
import { useState, useEffect, useRef } from "react";
import { CardDetails } from "./cards/CardAPI";
import { OpenCardMeta } from "./cards/react19Card";
import { closeOpenCard } from "./cards/react19CardModel";
import UsernameAutocomplete from "@/components/UsernameAutocomplete";
import { Link, useLocation } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { resolveEventPosterUrl } from "@shared/eventPoster";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { eventCohostInvitesPath, MAX_EVENT_HOSTS } from "@shared/cohostInvite";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/context/AuthContext";
import { useOpenCardClose } from "@/hooks/useOpenCardClose";
import type { Event } from "@shared/schema";
import AttendanceCluster from "./AttendanceCluster";
import MissedConnectionsPanel from "./MissedConnectionsPanel";
import EventLinkChoiceMenu from "./EventLinkChoiceMenu";
import AuthModal from "./AuthModal";
import UserAvatar from "./UserAvatar";
import EventTalentPanel from "./EventTalentPanel";
import { downloadIcsFile, googleCalendarUrl } from "@/lib/eventLinks";
import { formatPacificDateTime } from "@/lib/countdown";
import { eventPath } from "@shared/eventSlug";
import { shareEventLink, shareToastTitle } from "@/lib/shareEvent";
import { timeAgo } from "@/lib/timeAgo";
import { Bookmark, MessageCircle, CalendarDays, CalendarPlus, ChevronRight, Ellipsis, FileText, Lock, MapPin, Pencil } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { DashboardEventEditForm } from "@/components/dashboard/DashboardEventEditor";
import {
  editFormToApiPayload,
  eventToEditForm,
  userCanEditEvent,
  type EventEditFormState,
} from "@/lib/eventEditForm";
import { admissionEventLinkLabel } from "@shared/admission";
import { resolveVenueWebsite } from "@shared/venueLinks";
import { EntryGuideSummary } from "./events/EntryGuide";
import { canSharePublicEvent } from "@shared/publicEventVisibility";
import { publicHttpUrl } from "@shared/safeHttpUrl";
import { getEventScheduleTiming } from "@shared/missedConnections";
import type { EventTalentRow } from "@shared/eventTalent";
import { DAY_COLORS } from "@shared/eventWeek";
import EventLocationMap from "./EventLocationMap";
import { useEventRsvp } from "@/hooks/useEventRsvp";
import "./EventModal.approved.css";
import "./EventModal.reference.css";
import "./discovery/OpenCardContinuity.css";
import DayMotif from "@/components/events/DayMotif";
import EventFallbackLogo from "@/components/events/EventFallbackLogo";

type EventWithLinks = Event & {
  venueWebsite?: string | null;
  sourceUrl?: string | null;
};

export type EventModalOriginRect = Pick<DOMRect, "left" | "top" | "width" | "height">;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isFeedOrApiUrl(url: string): boolean {
  return /format=json|wp-json|\/tribe\/events\/v1|\.ics(\?|$)|\/ics\/?(\?|$)|\/api\/calendar|ical=1|\/feed(?:\/|$|\?)/i.test(
    url,
  );
}

/** Public http(s) page only. Drops relative paths, javascript:, feeds, and APIs. */
function externalPageUrl(value: unknown): string | null {
  const href = publicHttpUrl(value);
  if (!href || !/^https?:\/\//i.test(href)) return null;
  if (isFeedOrApiUrl(href)) return null;
  return href;
}

function resolveEventPrimaryLink(event: EventWithLinks): { href: string; label: string } | null {
  const ticketHref = externalPageUrl(event.ticketUrl);
  if (ticketHref) {
    return { href: ticketHref, label: admissionEventLinkLabel(event.admission) };
  }
  const venueHref =
    externalPageUrl(event.venueWebsite) || externalPageUrl(resolveVenueWebsite(event.venueName));
  if (venueHref) {
    return { href: venueHref, label: "Visit venue" };
  }
  const sourceHref = externalPageUrl(event.sourceUrl) || externalPageUrl(event.source);
  if (sourceHref) {
    return { href: sourceHref, label: "Event page" };
  }
  return null;
}

type EventHostProfile = {
  userId: number;
  username?: string;
  displayName?: string | null;
  photoUrl?: string | null;
  avatarChoice?: number;
  avatarRing?: string | null;
  role: string;
};

type ModerationMode = null | "remove" | "flag" | "transfer";



const modAccent: Record<Exclude<ModerationMode, null>, string> = {
  remove: "var(--text-lo)",
  flag: "var(--neon-orange)",
  transfer: "var(--neon-yellow)",
};

/** Day colors are data. The location map is drawn by MapLibre, which needs a
 *  real hex, so resolve the live --day-* token (Calm mode flattens it there). */
function readDayToken(dayCode: string): string | undefined {
  if (typeof document === "undefined" || !dayCode) return undefined;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(`--day-${dayCode.toLowerCase()}`).trim();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(raw);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  return /^#[0-9a-f]{6}$/i.test(raw) ? raw : undefined;
}

const DAY_OPPOSITE: Record<string, string> = {
  MON: "#D4FF00",
  TUE: "#FF7B00",
  WED: "#7B00FF",
  THU: "#FF7B00",
  FRI: "#D4FF00",
  SAT: "#FF0000",
  SUN: "#00FFFF",
};

const ADMISSION_LABELS: Record<string, string> = {
  FREE: "Free",
  TICKETED: "Ticketed",
  DOOR_FEE: "Door fee",
  SUGGESTED_DONATION: "Donation",
  UNKNOWN: "Admission unverified",
};

const AGE_LABELS: Record<string, string> = {
  ALL_AGES: "All ages",
  "18_PLUS": "18+",
  "21_PLUS": "21+",
  UNVERIFIED: "Age unverified",
};

function eventTypeLabels(event: Event): string[] {
  try {
    const value = JSON.parse(event.eventTypes || "[]");
    return Array.isArray(value)
      ? value.map(String).map((label) => label.trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

/** True when updatedAt is meaningfully after createdAt (edits / re-syncs). */
function hasMeaningfulUpdate(createdAt?: string | null, updatedAt?: string | null): boolean {
  if (!createdAt || !updatedAt) return false;
  const c = Date.parse(createdAt);
  const u = Date.parse(updatedAt);
  if (!Number.isFinite(c) || !Number.isFinite(u)) return false;
  return u - c > 5 * 60_000;
}

/** "Updated 2h ago" for recent, "Updated Jul 12" when older than ~2 days. */
function formatUpdatedTrustLine(iso: string): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const diff = Date.now() - then;
  if (diff < 48 * 60 * 60_000) {
    const rel = timeAgo(iso);
    return rel ? `Updated ${rel}` : "";
  }
  const d = new Date(iso);
  const label = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `Updated ${label}`;
}

/** url_ingest / trusted:* / qsearch* sources are scrape or connector provenance. */
function isIngestSource(source?: string | null): boolean {
  if (!source) return false;
  const s = source.toLowerCase();
  return (
    s === "url_ingest" ||
    s.startsWith("trusted:") ||
    s.startsWith("qsearch") ||
    s.includes("ingest")
  );
}

export default function EventModal({
  event,
  onClose,
  onEventUpdated,
  originRect = null,
  initialSection = "details",
  documentMeta = true,
}: {
  event: Event;
  onClose: () => void;
  onEventUpdated?: (event: Event) => void;
  originRect?: EventModalOriginRect | null;
  initialSection?: "details" | "attendance";
  documentMeta?: boolean;
}) {
  if (!event || typeof event.id !== "number") return null;
  return <CardDetails navigationWidth key={event.id} onClose={onClose}>{documentMeta && canSharePublicEvent(event) ? <OpenCardMeta title={event.title} description={event.venueName || event.description} /> : null}<EventModalInner event={event} onClose={() => closeOpenCard(onClose)} onEventUpdated={onEventUpdated} originRect={originRect} initialSection={initialSection} /></CardDetails>;
}

function EventModalInner({
  event,
  onClose,
  onEventUpdated,
  originRect,
  initialSection,
}: {
  event: Event;
  onClose: () => void;
  onEventUpdated?: (event: Event) => void;
  originRect: EventModalOriginRect | null;
  initialSection: "details" | "attendance";
}) {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const rsvp = useEventRsvp();
  const claimEvent = (eventId: number) => setLocation(`/submit/claim/${eventId}`);
  const [modMode, setModMode] = useState<ModerationMode>(null);
  const [modForm, setModForm] = useState({ name: "", email: "", proof: "" });
  const [showAuth, setShowAuth] = useState(false);
  const [hostDrawer, setHostDrawer] = useState<"closed" | "compose" | "noHost">("closed");
  const [hostMessage, setHostMessage] = useState("");
  const [noContactUrl, setNoContactUrl] = useState<string | null>(null);
  const [coHostUsername, setCoHostUsername] = useState("");
  const [showAddCoHost, setShowAddCoHost] = useState(false);
  const [showCalPicker, setShowCalPicker] = useState(false);
  const [attendanceFormOpen, setAttendanceFormOpen] = useState(false);
  const [posterOrientation, setPosterOrientation] = useState<"portrait" | "landscape">("portrait");
  const [showStickyCta, setShowStickyCta] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [socialOpen, setSocialOpen] = useState(initialSection === "attendance");
  const [socialTab, setSocialTab] = useState<"attendance" | "missed">("attendance");
  const [editing, setEditing] = useState(false);
  const [eventForm, setEventForm] = useState<EventEditFormState | null>(null);
  const [editHostUpdate, setEditHostUpdate] = useState("");
  const [invitePast, setInvitePast] = useState(true);
  const [inviteFollowers, setInviteFollowers] = useState(true);
  const [inviteNote, setInviteNote] = useState("");
  const socialTabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (initialSection !== "attendance") return;
    const frame = requestAnimationFrame(() => socialTabsRef.current?.scrollIntoView({ block: "start", behavior: "auto" }));
    return () => cancelAnimationFrame(frame);
  }, [event.id, initialSection]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const posterImageRef = useRef<HTMLImageElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const heroContentRef = useRef<HTMLDivElement>(null);
  const tagsRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const saves = useSavedEvents();
  const { dialogRef, requestClose: handleClose } = useOpenCardClose(onClose);


  useEffect(() => {
    setEditing(false);
    setEventForm(null);
    setEditHostUpdate("");
    setInvitePast(true);
    setInviteFollowers(true);
    setInviteNote("");
  }, [event.id]);


  useEffect(() => {
    const scroller = scrollRef.current;
    const poster = posterImageRef.current;
    if (!scroller || !poster) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let current = -24;
    let target = -24;
    let progress = 0;

    const motionOff = () => reducedMotion.matches
      || document.documentElement.classList.contains("calm-mode")
      || document.documentElement.dataset.calm === "true";

    const readTarget = () => {
      const travel = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      progress = motionOff() || travel === 0 ? 0 : Math.min(1, scroller.scrollTop / travel);
      target = motionOff() ? 0 : -24 * (1 - progress);
    };

    const render = () => {
      const delta = target - current;
      current = motionOff() || Math.abs(delta) < 0.04 ? target : current + delta * 0.38;
      poster.style.setProperty("--event-open-parallax-y", `${current.toFixed(2)}px`);
      poster.dataset.parallaxProgress = progress.toFixed(3);
      if (current !== target) frame = window.requestAnimationFrame(render);
      else frame = 0;
    };

    const requestParallax = () => {
      readTarget();
      if (!frame) frame = window.requestAnimationFrame(render);
    };

    scroller.addEventListener("scroll", requestParallax, { passive: true });
    reducedMotion.addEventListener("change", requestParallax);
    requestParallax();

    return () => {
      scroller.removeEventListener("scroll", requestParallax);
      reducedMotion.removeEventListener("change", requestParallax);
      if (frame) window.cancelAnimationFrame(frame);
      poster.style.removeProperty("--event-open-parallax-y");
      delete poster.dataset.parallaxProgress;
    };
  }, [event.id]);

  const jumpToAttendance = () => {
    setSocialOpen(true);
    setSocialTab("attendance");
    requestAnimationFrame(() => {
      socialTabsRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
    });
  };

  const { data: eventHosts = [] } = useQuery<EventHostProfile[]>({
    queryKey: ["/api/events", event.id, "hosts"],
    queryFn: () => fetch(`/api/events/${event.id}/hosts`, { credentials: "include" }).then(r => r.ok ? r.json() : []),
  });

  const { data: talentRows = [] } = useQuery<EventTalentRow[]>({
    queryKey: ["/api/events", event.id, "talent", user?.id ?? null],
    queryFn: () => fetch(`/api/events/${event.id}/talent`, { credentials: "include" }).then(r => r.ok ? r.json() : []),
  });

  const eventTiming = getEventScheduleTiming(event.dateStart, event.dateEnd);
  const isPastEvent = eventTiming === "past";
  const posterUrl = resolveEventPosterUrl(event.id, event.posterImageUrl, event.dayOfWeek);
  const posterAttributes = useResponsivePoster(posterUrl, POSTER_DETAIL_SIZES);
  useEffect(() => setPosterOrientation("portrait"), [posterUrl]);
  useEffect(() => {
    const hero = heroRef.current;
    const scroll = scrollRef.current;
    if (!hero || !scroll) return;
    const observer = new IntersectionObserver(([entry]) => setShowStickyCta(!entry.isIntersecting), { root: scroll, threshold: 0 });
    observer.observe(hero);
    return () => observer.disconnect();
  }, [event.id, posterOrientation]);
  const dayCode = String(event.dayOfWeek || "").toUpperCase().slice(0, 3);
  const dayColor = dayTextToken(dayCode);
  // Border + glow accent: the day color, or a neutral neon for events with no
  // weekday (so they don't get a stark white frame).
  // Flyer accent (QSearch flyer-accent system) wins when set; the day color is the fallback.
  const accentColor = (event as { accentColor?: string | null }).accentColor || dayAccentToken(dayCode);
  const dayInk = dayInkToken(dayCode);
  const oppositeColor = dayComplementToken(dayCode);
  const eventWithLinks = event as EventWithLinks;
  const primaryLink = resolveEventPrimaryLink(eventWithLinks);
  const displayTitle = event.title.replace(/^\s*SOLD\s*OUT\s*[·\-:|]*\s*/i, "").trim() || event.title;
  const soldOut = /\bsold\s*out\b/i.test(`${event.title} ${event.description || ""}`);

  const extraPeople = [
    ...eventHosts.map(h => ({
      userId: h.userId,
      username: h.username,
      displayName: h.displayName,
      photoUrl: h.photoUrl,
      avatarChoice: h.avatarChoice,
      avatarRing: h.avatarRing,
      roleChip: h.role || "HOST",
      roleColor: dayColor,
    })),
    ...talentRows
      .filter(t => t.status === "LIVE")
      .filter(t => !eventHosts.some(h => h.userId === t.userId))
      .map(t => ({
        userId: t.userId,
        username: t.username,
        displayName: t.displayName,
        photoUrl: t.photoUrl,
        avatarChoice: t.avatarChoice,
        avatarRing: t.avatarRing,
        roleChip: t.role,
        roleColor: "var(--flag-orange)",
      })),
  ];

  const { data: hostMessages = [] } = useQuery<Array<{
    id: number;
    body: string;
    createdAt: string;
    displayName?: string;
    username?: string;
  }>>({
    queryKey: ["/api/events", event.id, "host-messages"],
    queryFn: () => fetch(`/api/events/${event.id}/host-messages`, { credentials: "include" }).then(r => r.ok ? r.json() : []),
  });
  const hasPendingClaim = Boolean((event as Event & { hasPendingClaim?: boolean }).hasPendingClaim);
  const startTime = formatPacificDateTime(event.dateStart, {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  });
  const endTime = event.dateEnd ? formatPacificDateTime(event.dateEnd, { hour: "numeric", minute: "2-digit" }) : "End unverified";
  const dateLine = formatPacificDateTime(event.dateStart, {
    weekday: "short", month: "short", day: "numeric",
  });
  const timeLine = `${formatPacificDateTime(event.dateStart, { hour: "numeric", minute: "2-digit" })}${event.dateEnd ? ` to ${endTime}` : ""}`;
  const venueHref =
    externalPageUrl(eventWithLinks.venueWebsite)
    || externalPageUrl(resolveVenueWebsite(event.venueName));
  const typeLabels = eventTypeLabels(event).slice(0, 4);
  const detailLabel = [
    ADMISSION_LABELS[String(event.admission || "")],
    AGE_LABELS[String(event.ageRequirement || "")],
  ].filter(Boolean).join(" · ");

  const modMutation = useMutation({
    mutationFn: (data: { type: string; eventId: number; eventTitle: string; requesterName: string; requesterEmail: string; proof: string }) =>
      apiRequest("POST", "/api/moderation-request", data),
    onSuccess: () => {
      toast({ title: "Request submitted", description: "An admin will review your request shortly." });
      setModMode(null);
      setModForm({ name: "", email: "", proof: "" });
    },
    onError: () => {
      toast(roomToast("eventz", "didn't send", "Could not submit request."));
    },
  });

  const hostMutation = useMutation({
    mutationFn: async (body: string) => {
      const res = await fetch(`/api/events/${event.id}/message-host`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ body }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(payload.error || "Could not send message") as Error & {
          code?: string;
          ticketUrl?: string | null;
          venueWebsite?: string | null;
        };
        err.code = payload.error;
        err.ticketUrl = payload.ticketUrl;
        err.venueWebsite = payload.venueWebsite;
        throw err;
      }
      return payload as { recipientType?: "host" | "venue_owner"; venueName?: string | null };
    },
    onSuccess: (data) => {
      const isVenueOwner = data?.recipientType === "venue_owner";
      toast({
        title: "Message sent",
        description: isVenueOwner
          ? `The venue owner${data.venueName ? ` at ${data.venueName}` : ""} can reply in your inbox.`
          : "The host can reply in your inbox.",
      });
      setHostMessage("");
      setHostDrawer("closed");
      setNoContactUrl(null);
      queryClient.invalidateQueries({ queryKey: ["/api/messages/inbox"] });
      queryClient.invalidateQueries({ queryKey: ["/api/messages/sent"] });
      queryClient.invalidateQueries({ queryKey: ["/api/messages/unread-count"] });
    },
    onError: (err: Error & { code?: string; ticketUrl?: string | null; venueWebsite?: string | null }) => {
      if (err.code === "NO_CONTACT" || err.code === "NO_HOST") {
        const fallbackUrl =
          externalPageUrl(err.ticketUrl)
          || externalPageUrl(err.venueWebsite)
          || primaryLink?.href
          || null;
        setNoContactUrl(fallbackUrl);
        setHostDrawer("noHost");
        return;
      }
      toast(roomToast("eventz", "didn't send", err.message || "Could not send message."));
    },
  });

  const transferMutation = useMutation({
    mutationFn: (data: { target: string; notes: string }) =>
      apiRequest("POST", `/api/events/${event.id}/transfer`, data),
    onSuccess: () => {
      toast({ title: "Transfer requested", description: "An admin will verify the new host." });
      setModMode(null);
      setModForm({ name: "", email: "", proof: "" });
    },
    onError: () => toast({ title: "Could not request transfer", variant: "destructive" }),
  });

  const hostUserIds = eventHosts.map(h => h.userId);
  const isHost = Boolean(user && hostUserIds.includes(user.id));
  const canEditEvent = userCanEditEvent(event, user, hostUserIds);
  const canInviteCohost = isHost && eventHosts.length < MAX_EVENT_HOSTS && !isPastEvent;

  const editEventMutation = useMutation({
    mutationFn: async (data: EventEditFormState) => {
      // Admins use the admin endpoint (full field access); hosts use the host edit route.
      const path = user?.isAdmin
        ? `/api/admin/events/${event.id}`
        : `/api/events/${event.id}/edit`;
      const res = await fetch(path, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(editFormToApiPayload(data)),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || "Save failed");
      return payload as Event;
    },
    onSuccess: (updated) => {
      toast({ title: "Event updated", description: "Your changes have been saved." });
      queryClient.invalidateQueries({ queryKey: ["/api/events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/events/mine/claimed"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/events"] });
      onEventUpdated?.(updated);
      setEditing(false);
      setEventForm(null);
    },
    onError: (err: Error) => {
      toast({ title: "Could not save event", description: err.message, variant: "destructive" });
    },
  });

  const deleteEventMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/admin/events/${event.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || "Delete failed");
      return payload as { ok: boolean; id: number; status: string };
    },
    onSuccess: () => {
      toast({
        title: "Event deleted",
        description: "Hidden from the public site. Restore anytime in Admin → Events.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/events/mine/claimed"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/events"] });
      setEditing(false);
      setEventForm(null);
      onClose();
    },
    onError: (err: Error) => {
      toast({ title: "Could not delete event", description: err.message, variant: "destructive" });
    },
  });

  const startEditing = () => {
    if (!user) {
      setShowAuth(true);
      return;
    }
    setEventForm(eventToEditForm(event));
    setDetailsOpen(true);
    setEditing(true);
  };

  const handleAdminDelete = async () => {
    if (!user?.isAdmin) return;
    const ok = await confirmSheet({
      kicker: "ADMIN · EVENT",
      title: `Delete “${event.title}”?`,
      body: "This hides it from the public site (status HIDDEN). You can restore it from Admin, Events.",
      confirmLabel: "Delete",
      cancelLabel: "Keep it",
      destructive: true,
    });
    if (!ok) return;
    deleteEventMutation.mutate();
  };

  const hostUpdateMutation = useMutation({
    mutationFn: async (body: string) => {
      const res = await fetch(`/api/events/${event.id}/host-messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ body }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || "Could not post update");
      return payload as { notified?: number };
    },
    onSuccess: (data) => {
      const n = data?.notified ?? 0;
      toast({
        title: "Host update posted",
        description: n > 0
          ? `Visible on the event page. ${n} attendee${n === 1 ? "" : "s"} notified.`
          : "Visible on the event detail page.",
      });
      setEditHostUpdate("");
      queryClient.invalidateQueries({ queryKey: ["/api/events", event.id, "host-messages"] });
    },
    onError: (err: Error) => {
      toast({ title: "Could not post update", description: err.message, variant: "destructive" });
    },
  });

  const { data: invitePreview } = useQuery<{ pastAttendees: number; followers: number; total: number }>({
    queryKey: ["/api/events", event.id, "invite-audience"],
    queryFn: async () => {
      const r = await fetch(`/api/events/${event.id}/invite-audience`, { credentials: "include" });
      if (!r.ok) throw new Error("Could not load invite audience");
      return r.json();
    },
    enabled: Boolean(user && canEditEvent && !isPastEvent),
    staleTime: 30_000,
  });

  const inviteAudienceMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/events/${event.id}/invite-audience`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          includePastAttendees: invitePast,
          includeFollowers: inviteFollowers,
          message: inviteNote.trim() || undefined,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || "Could not send invites");
      return payload as { sent: number; pastAttendees: number; followers: number; skipped: number };
    },
    onSuccess: (data) => {
      toast({
        title: data.sent > 0 ? "Invites sent" : "No one new to invite",
        description: data.sent > 0
          ? `${data.sent} people got an inbox invite to open this event.`
          : "Everyone eligible already RSVP'd or your lists are empty.",
      });
      setInviteNote("");
      queryClient.invalidateQueries({ queryKey: ["/api/events", event.id, "invite-audience"] });
      queryClient.invalidateQueries({ queryKey: ["/api/messages/sent"] });
    },
    onError: (err: Error) => {
      toast({ title: "Could not send invites", description: err.message, variant: "destructive" });
    },
  });

  const cohostInvitesPath = eventCohostInvitesPath(event.id);
  const inviteCohostMutation = useMutation({
    mutationFn: (username: string) => apiRequest("POST", cohostInvitesPath, { username }),
    onSuccess: () => {
      toast({ title: "Cohost invite sent", description: "They can respond in their Inbox." });
      setCoHostUsername("");
      setShowAddCoHost(false);
      void queryClient.invalidateQueries({ queryKey: [cohostInvitesPath] });
    },
    onError: error => {
      toast({ title: "Could not send cohost invite", description: parseApiError(error, "Try again."), variant: "destructive" });
    },
  });

  const openModMode = (mode: ModerationMode) => {
    if (!user) {
      setShowAuth(true);
      return;
    }
    setModForm({
      name: user.displayName || user.username,
      email: user.email || "",
      proof: "",
    });
    setModMode(mode);
  };

  const handleModSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (modMode === "transfer") {
      if (!modForm.proof.trim()) return;
      transferMutation.mutate({ target: modForm.proof.trim(), notes: modForm.name });
      return;
    }
    if (!modForm.name || !modForm.email || !modForm.proof) return;
    const typeMap = { remove: "REMOVE", flag: "FLAG" } as const;
    const modType = modMode && modMode in typeMap ? typeMap[modMode as keyof typeof typeMap] : "REMOVE";
    modMutation.mutate({
      type: modType,
      eventId: event.id,
      eventTitle: event.title,
      requesterName: modForm.name,
      requesterEmail: modForm.email,
      proof: modForm.proof,
    });
  };

  const modColor = modMode ? modAccent[modMode] : "var(--text-lo)";

  const eventSocialTabs = (
    <div
      ref={socialTabsRef}
      className="event-modal__tabs"
      role="tablist"
      aria-label="Event social"
    >
      <button
        type="button"
        role="tab"
        aria-selected={socialTab === "attendance"}
        className={`event-modal__tab${socialTab === "attendance" ? " active" : ""}`}
        onClick={() => setSocialTab("attendance")}
      >
        {isPastEvent ? "Who Was There" : "RSVP · Going"}
      </button>
      {!isPastEvent && (
        <button
          type="button"
          role="tab"
          aria-selected="false"
          aria-disabled="true"
          disabled
          className="event-modal__tab event-modal__tab--interested"
          title="Interested scheduling is not connected to a production account state yet"
        >
          Interested
        </button>
      )}
      <button
        type="button"
        role="tab"
        aria-selected={socialTab === "missed"}
        className={`event-modal__tab${socialTab === "missed" ? " active" : ""}`}
        onClick={() => setSocialTab("missed")}
      >
        MIZZED CONNECTION
      </button>
    </div>
  );

  const eventSocialPanel = (
    <section
      className="event-modal__tab-panel"
      role="tabpanel"
      data-testid={socialTab === "attendance" ? "event-modal-attendance" : "event-modal-missed"}
    >
      {socialTab === "attendance" ? (
        <AttendanceCluster eventId={event.id} embedded extraPeople={extraPeople} pastEvent={isPastEvent} onFormOpenChange={setAttendanceFormOpen} />
      ) : eventTiming === "upcoming" ? (
        <div className="event-modal__locked-panel">
          <Lock size={28} aria-hidden="true" />
          <p>Missed connections unlock when this event starts</p>
        </div>
      ) : (
        <MissedConnectionsPanel mode="event" eventId={event.id} compact />
      )}
    </section>
  );

  return (
    <div className="event-modal-overlay" onClick={handleClose}>
      <div
        ref={dialogRef}
        className="event-modal event-modal--approved event-modal--reference pdx-glass-rebind"
        role="dialog"
        aria-modal="false"
        aria-label={event.title}
        tabIndex={-1}
        onClick={e => e.stopPropagation()}
        data-testid="event-modal"
        style={{
          "--event-title-size": `${Math.min(84, Math.max(54, 1450 / displayTitle.length))}px`,
          "--event-accent": accentColor,
          "--c": accentColor,
          "--event-ink": dayInk,
          "--event-opposite": oppositeColor,
          "--card-secondary-override": oppositeColor,
        } as React.CSSProperties}
      >
        <div className="event-modal__chrome">
          <DetailActions label="event" onClose={handleClose} onShare={canSharePublicEvent(event) ? async () => {
                try {
                  if ((window as any).ZayShare) return (window as any).ZayShare.open({world:"eventz",id:event.id,title:event.title,detail:event.venueName,image:event.posterImageUrl,url:eventPath(event.id,event.title,event.dayOfWeek,pacificCalendarDate(event.dateStart))});
                  const result = await shareEventLink(eventPath(event.id, event.title, event.dayOfWeek, pacificCalendarDate(event.dateStart)), event.title);
                  toast({ title: shareToastTitle(result, "event") });
                } catch (err) {
                  if ((err as DOMException)?.name !== "AbortError") {
                    toast({ title: "Could not share event", variant: "destructive" });
                  }
                }
              } : undefined}>
            {!editing && (event.isClaimable || hasPendingClaim) && (
              <Button
                variant="neon"
                accent="cyan"
                type="button"
                data-testid="button-claim-event"
                disabled={hasPendingClaim}
                onClick={() => user ? claimEvent(event.id) : setShowAuth(true)}
              >
                {hasPendingClaim ? "Claim Pending" : "Claim"}
              </Button>
            )}
          </DetailActions>
        </div>

        <div className="event-modal__scroll" ref={scrollRef}>
        <section ref={heroRef} className={`event-modal__poster event-modal__hero event-modal--poster-${posterOrientation}`} aria-labelledby="event-modal-title">
          {posterUrl && <DayMotif day={event.dayOfWeek} placement="card" networkOnly />}
          {posterUrl
            ? <img ref={posterImageRef} {...posterAttributes} loading="lazy" decoding="async" onError={e => restoreOriginalPoster(e.currentTarget, posterUrl)} alt="" className="event-modal__poster-img" onLoad={e => setPosterOrientation(e.currentTarget.naturalHeight > e.currentTarget.naturalWidth * 1.08 ? "portrait" : "landscape")} />
            : <span className="event-modal__poster-img event-modal__poster-motif"><DayMotif day={event.dayOfWeek} placement="art" /><CardArtworkGlass /><EventFallbackLogo title={event.title} venueName={event.venueName} /></span>}
          <span className="event-modal__poster-fade" aria-hidden="true" />
          <span className="event-modal__poster-scan" aria-hidden="true" />
          <div className="event-modal__hero-content" ref={heroContentRef}>
            {soldOut && (
              <div className="event-sold-out-badge event-sold-out-badge--modal" role="status">SOLD OUT</div>
            )}
            <h2 className="display event-modal__title" id="event-modal-title" ref={titleRef}>
              {displayTitle}
            </h2>
            <div className="event-modal__hero-date" aria-label={`${startTime} to ${endTime}`}>
              <span>{dateLine} · {formatPacificDateTime(event.dateStart, { hour: "numeric", minute: "2-digit" }).replace(":00", "")}</span>
            </div>
            <div className="event-modal__venue-line">
              {(event.venueName || event.address) && <div className="event-modal__hero-venue">
                <MapPin aria-hidden="true" /><strong>{event.venueName || event.address}</strong>
              </div>}
              {event.ageRequirement && event.ageRequirement !== "UNVERIFIED" && (
                <span className="event-modal__hero-age">{AGE_LABELS[event.ageRequirement]}</span>
              )}
            </div>
            {!editing && <div className="event-modal__hero-actions">
              <a className="event-modal__tickets-mid pdx-glass-btn pdx-glass-btn--solid" href={event.lat != null && event.lng != null ? `/placez/map?layer=events&lat=${event.lat}&lng=${event.lng}&zoom=15` : `/placez/map?layer=events&q=${encodeURIComponent(event.title)}`}>View on PlaceZ <ArrowUpRight size={20} aria-hidden="true" /></a>
              <button type="button" className="event-modal__hero-rsvp" onClick={jumpToAttendance}><CalendarPlus aria-hidden="true" />{isPastEvent ? "I Was There" : "RSVP · Going"}</button>
              <button type="button" className="event-modal__save" aria-pressed={saves.savedIds.has(event.id)} disabled={saves.pending || saves.loading} onClick={() => user ? saves.toggleSave(event.id) : setShowAuth(true)}><Bookmark size={20} aria-hidden="true" fill={saves.savedIds.has(event.id) ? "currentColor" : "none"} />{saves.savedIds.has(event.id) ? "Saved" : "Save"}</button>
            {primaryLink && !editing ? (
              <a
                href={primaryLink.href}
                target="_blank"
                rel="noopener noreferrer"
                className="event-modal__tickets-mid pdx-glass-btn pdx-glass-btn--solid"
                data-testid="button-event-tickets-primary"
              >
                Event link <ArrowUpRight size={20} aria-hidden="true" />
              </a>
            ) : null}
            </div>}


          </div>
        </section>

        <div className="event-modal__body">
          <details className="event-modal__disclosure" open={detailsOpen} onToggle={e => setDetailsOpen(e.currentTarget.open)}>
            <summary><FileText aria-hidden="true" />Event details<ChevronRight aria-hidden="true" /></summary>
            <div className="event-modal__disclosure-content">
              <p className="event-modal__description">{dateLine} · {timeLine}</p>
          <section ref={tagsRef} className="event-modal__hero-block" aria-labelledby="event-modal-tags-label">
            <div className="event-modal__kicker" id="event-modal-tags-label">Tags</div>
            <div className="event-modal__approved-tags">
              {dayCode && <span className="event-modal__approved-tag event-modal__approved-tag--day">{dayCode}</span>}
              {typeLabels.map((label, index) => (
                <span className={`event-modal__approved-tag event-modal__approved-tag--type${/^SEX[ _-]?POSITIVE$/i.test(label) ? " event-modal__approved-tag--complementary" : ""}`} key={`${label}-${index}`}>{label}</span>
              ))}
              {detailLabel && (
                <span className={`event-modal__approved-tag event-modal__approved-tag--details${String(event.admission) === "DOOR_FEE" ? " event-modal__approved-tag--complementary" : ""}`}>
                  <span className="event-modal__approved-tag-dot" aria-hidden="true" />
                  {detailLabel}
                </span>
              )}
            </div>
          </section>
          <EntryGuideSummary guide={event.entryGuide} eventTypes={event.eventTypes} />
          {event.description && (
            <section className="event-modal__hero-block" aria-labelledby="event-modal-about-label">
              <div className="event-modal__kicker" id="event-modal-about-label">About</div>
              <p className="event-modal__description">{event.description}</p>
            </section>
          )}
            {(() => {
              const createdAt = event.createdAt || "";
              const updatedAt = (event as Event & { updatedAt?: string }).updatedAt || "";
              const lines: string[] = [];
              if (hasMeaningfulUpdate(createdAt, updatedAt)) {
                const updatedLine = formatUpdatedTrustLine(updatedAt);
                if (updatedLine) lines.push(updatedLine);
              }
              if (isIngestSource(event.source) && createdAt) {
                const first = timeAgo(createdAt);
                if (first) lines.push(`First listed ${first}`);
              }
              return lines.length ? (
                <div className="event-modal__trust" data-testid="event-modal-trust">
                  {lines.map((line) => <span key={line}>{line}</span>)}
                </div>
              ) : null;
            })()}
          {editing && eventForm ? (
            <DashboardEventEditForm
              embedded
              showExtras={false}
              editingEvent={event}
              eventForm={eventForm}
              setEventForm={(fn) => setEventForm((prev) => (prev ? fn(prev) : prev))}
              hostUpdate={editHostUpdate}
              setHostUpdate={setEditHostUpdate}
              onCancel={() => { setEditing(false); setEventForm(null); }}
              onSave={() => editEventMutation.mutate(eventForm)}
              onPostUpdate={() => editHostUpdate.trim() && hostUpdateMutation.mutate(editHostUpdate.trim())}
              onDelete={user?.isAdmin ? handleAdminDelete : undefined}
              saving={editEventMutation.isPending}
              posting={hostUpdateMutation.isPending}
              deleting={deleteEventMutation.isPending}
            />
          ) : (
          <>
          {eventHosts.length > 0 && (
            <div className="event-modal__section event-modal__glass-panel event-hosts-panel" style={{ "--section-accent": dayColor } as React.CSSProperties}>
              <div className="event-modal__section-label event-hosts-label">
                {eventHosts.length === 1 ? "Host" : "Hosts"}
              </div>
              <div className="event-hosts-row">
                {eventHosts.map(host => {
                  const hostHref = host.username
                    ? `/u/${encodeURIComponent(host.username)}`
                    : null;
                  const inner = (
                    <>
                      <UserAvatar
                        photoUrl={host.photoUrl}
                        avatarChoice={host.avatarChoice}
                        avatarRing={host.avatarRing}
                        displayName={host.displayName}
                        username={host.username}
                        size={56}
                      />
                      <div className="event-host-meta">
                        <span className="event-host-name">{host.displayName || host.username}</span>
                        {host.role === "PRIMARY" && (
                          <span className="event-host-role">Primary</span>
                        )}
                      </div>
                    </>
                  );
                  if (hostHref) {
                    return (
                      <Link
                        key={host.userId}
                        href={hostHref}
                        className="event-host-card event-host-card--link"
                        aria-label={`View profile of ${host.displayName || host.username}`}
                      >
                        {inner}
                      </Link>
                    );
                  }
                  return (
                    <div key={host.userId} className="event-host-card">
                      {inner}
                    </div>
                  );
                })}
              </div>
              {canInviteCohost && (
                <div className="event-modal__cohost">
                  {!showAddCoHost ? (
                    <button
                      type="button"
                      onClick={() => user ? setShowAddCoHost(true) : setShowAuth(true)}
                      className="event-modal__btn-outline"
                    >
                      + Invite cohost
                    </button>
                  ) : (
                    <form
                      className="event-modal__cohost-form"
                      onSubmit={e => {
                        e.preventDefault();
                        if (coHostUsername.trim() && !inviteCohostMutation.isPending) inviteCohostMutation.mutate(coHostUsername);
                      }}
                    >
                      <p className="event-modal__cohost-hint">
                        Invite a cohost by @username. They can accept or decline in their Inbox.
                      </p>
                      <div className="event-modal__field-row">
                        <UsernameAutocomplete
                          value={coHostUsername}
                          onChange={setCoHostUsername}
                          style={{ flex: 1 }}
                          inputStyle={{ width: "100%", padding: "8px 10px", background: "var(--ink-900)", border: "1px solid var(--ink-border-strong)", color: "var(--text-hi)", fontSize: "0.82rem" }}
                        />
                      </div>
                      <div className="event-modal__inline-actions">
                        <button
                          type="submit"
                          disabled={inviteCohostMutation.isPending || !coHostUsername.trim()}
                          className="event-modal__btn-outline event-modal__btn-outline--accent pdx-glass-rebind"
                        >
                          {inviteCohostMutation.isPending ? "Sending…" : "Send invite"}
                        </button>
                        <button type="button" onClick={() => setShowAddCoHost(false)} className="event-modal__btn-ghost">
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}

          <EventTalentPanel
            eventId={event.id}
            eventTitle={event.title}
            dayColor={dayColor}
            mode={!isPastEvent && (isHost || user?.isAdmin) ? "manage" : "view"}
            isClaimable={event.isClaimable}
            hideSelfTag={isPastEvent}
          />

          {canEditEvent && !isPastEvent && (
            <div
              className="event-modal__section"
              style={{ "--section-accent": dayColor } as React.CSSProperties}
            >
              <div className="event-modal__section-label">Invite your scene</div>
              <p style={{ margin: "0 0 12px", fontSize: "0.82rem", color: "var(--text-lo)", lineHeight: 1.45 }}>
                Inbox invite for people who&apos;ve attended your past events and everyone who follows you.
                They get a message with a button to open this event card and RSVP.
              </p>
              <label style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, fontSize: "0.85rem", color: "var(--text-hi)", cursor: "pointer" }}>
                <input type="checkbox" checked={invitePast} onChange={e => setInvitePast(e.target.checked)} />
                Past attendees of your events
                {invitePreview != null && (
                  <span style={{ color: "var(--text-faint)", fontSize: "0.78rem" }}>({invitePreview.pastAttendees})</span>
                )}
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, fontSize: "0.85rem", color: "var(--text-hi)", cursor: "pointer" }}>
                <input type="checkbox" checked={inviteFollowers} onChange={e => setInviteFollowers(e.target.checked)} />
                Your followers
                {invitePreview != null && (
                  <span style={{ color: "var(--text-faint)", fontSize: "0.78rem" }}>({invitePreview.followers})</span>
                )}
              </label>
              <textarea
                value={inviteNote}
                onChange={e => setInviteNote(e.target.value)}
                maxLength={800}
                rows={2}
                placeholder="Optional note (door time, vibe, ticket link…)"
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  marginBottom: 10,
                  padding: "10px 12px",
                  borderRadius: 8,
                  border: "1px solid #2b2b2b",
                  background: "#101014",
                  color: "#fff",
                  fontFamily: "var(--font-body)",
                  fontSize: "0.9rem",
                  resize: "vertical",
                }}
              />
              <button
                type="button"
                className="event-modal__btn-outline event-modal__btn-outline--accent pdx-glass-rebind"
                disabled={inviteAudienceMutation.isPending || (!invitePast && !inviteFollowers)}
                onClick={() => inviteAudienceMutation.mutate()}
              >
                {inviteAudienceMutation.isPending
                  ? "Sending…"
                  : `Send invites${invitePreview != null ? ` (~${invitePreview.total})` : ""}`}
              </button>
            </div>
          )}

          <div
            className="event-modal__section event-modal__glass-panel event-modal__host-updates"
            style={{ "--section-accent": hostMessages.length > 0 ? dayColor : "var(--ink-border)" } as React.CSSProperties}
          >
            <div className="event-modal__section-label">Latest from host</div>
            {hostMessages.length > 0 ? (
              <div className="event-modal__host-messages">
                {hostMessages.map(msg => (
                  <div key={msg.id} className="event-modal__host-message" style={{ borderLeftColor: dayColor }}>
                    <div className="event-modal__host-message-body">{msg.body}</div>
                    <div className="event-modal__host-message-meta">
                      {msg.displayName || msg.username || "Host"} · {formatPacificDateTime(msg.createdAt, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="event-modal__host-updates-empty">
                No host updates yet. Check back closer to the event. Organizers post timing changes, door info, and last-minute notes here.
              </p>
            )}
          </div>

          <div className="event-modal__actions">
            {canEditEvent && (
              <button
                type="button"
                data-testid="button-edit-event"
                onClick={startEditing}
                className="pdx-glass-btn pdx-glass-btn--outline event-modal__action-btn event-modal__action-btn--edit pdx-glass-rebind"
              >
                <Pencil size={16} aria-hidden="true" />
                Edit event
              </button>
            )}
            {!isPastEvent && (
              <div className="event-link-choice-anchor">
                <button
                  type="button"
                  data-testid="button-add-to-calendar"
                  onClick={() => setShowCalPicker(v => !v)}
                  className="pdx-glass-btn pdx-glass-btn--outline event-modal__action-btn pdx-glass-rebind"
                >
                  <CalendarPlus size={20} aria-hidden="true" /> Add to Calendar
                </button>
                <EventLinkChoiceMenu
                  floating
                  open={showCalPicker}
                  onClose={() => setShowCalPicker(false)}
                  title="Add to calendar"
                  options={[
                    {
                      label: "Google Calendar",
                      hint: "Opens in browser",
                      onClick: () => window.open(googleCalendarUrl(event), "_blank", "noopener,noreferrer"),
                    },
                    {
                      label: "Apple Calendar / iCal",
                      hint: "Downloads .ics file",
                      onClick: () => downloadIcsFile(event),
                    },
                  ]}
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  setShowAuth(true);
                  return;
                }
                setNoContactUrl(null);
                setHostDrawer("compose");
              }}
              className="pdx-glass-btn pdx-glass-btn--outline event-modal__action-btn pdx-glass-rebind"
            >
              <MessageCircle size={20} aria-hidden="true" /> Message the Host
            </button>
          </div>

          {hostDrawer === "compose" && (
            <div className="event-modal__drawer event-modal__drawer--compose">
              <p className="event-modal__drawer-title">Message the host</p>
              <textarea
                value={hostMessage}
                onChange={e => setHostMessage(e.target.value)}
                rows={4}
                placeholder={`Ask about ${event.title}...`}
                className="event-modal__textarea"
              />
              <div className="event-modal__inline-actions">
                <button
                  type="button"
                  onClick={() => hostMutation.mutate(hostMessage)}
                  disabled={!hostMessage.trim() || hostMutation.isPending}
                  className="pdx-glass-btn pdx-glass-btn--solid event-modal__btn-solid pdx-glass-rebind"
                  style={{ "--c": "var(--neon-cyan, #19e3ff)" } as React.CSSProperties}
                >
                  {hostMutation.isPending ? "Sending…" : "Send"}
                </button>
                <button type="button" onClick={() => setHostDrawer("closed")} className="event-modal__btn-ghost">
                  Cancel
                </button>
              </div>
            </div>
          )}

          {hostDrawer === "noHost" && (
            <div className="event-modal__drawer event-modal__drawer--alert">
              <p className="event-modal__drawer-title event-modal__drawer-title--alert">No one to message here yet</p>
              <p className="event-modal__drawer-copy">
                No organizer has claimed this event, and we don&apos;t have a venue owner on file for{" "}
                {event.venueName || "this listing"}. For the latest info, check the event website.
              </p>
              {noContactUrl ? (
                <a href={noContactUrl} target="_blank" rel="noopener" className="pdx-glass-btn event-modal__action-btn pdx-glass-rebind">
                  Visit event website <ArrowRight size={14} aria-hidden="true" />
                </a>
              ) : (
                <p className="event-modal__drawer-copy" style={{ marginTop: 0 }}>
                  We couldn&apos;t find an event link for this one yet. Try the venue&apos;s site or socials directly.
                </p>
              )}
              <button type="button" onClick={() => setHostDrawer("closed")} className="event-modal__btn-ghost">
                Close
              </button>
            </div>
          )}

          <EventHostNotice className="event-modal__drawer-copy" />

          <div className="event-modal__footer">
            {hasPendingClaim && (
              <span className="event-modal__footer-pending">Claim pending admin review</span>
            )}
            {modMode !== "remove" && (
              <button
                data-testid="button-remove-event"
                onClick={() => openModMode("remove")}
                className="event-modal__footer-link"
              >
                <ArrowUpRight size={14} aria-hidden="true" /> Request removal
              </button>
            )}
            {modMode !== "flag" && (
              <button
                data-testid="button-flag-event"
                onClick={() => openModMode("flag")}
                className="event-modal__footer-link event-modal__footer-link--orange"
              >
                <ArrowUpRight size={14} aria-hidden="true" /> Flag data error
              </button>
            )}
            {isHost && modMode !== "transfer" && (
              <button
                data-testid="button-transfer-event"
                onClick={() => openModMode("transfer")}
                className="event-modal__footer-link event-modal__footer-link--lime"
              >
                <ArrowUpRight size={14} aria-hidden="true" /> Transfer host
              </button>
            )}
          </div>

          {modMode && (
            <div
              data-testid="form-moderation"
              className="event-modal__mod-form"
              style={{ borderColor: modColor, "--mod-accent": modColor } as React.CSSProperties}
            >
              <p className="event-modal__mod-title">
                {modMode === "remove" && "Request removal"}
                {modMode === "flag" && "Flag a data error"}
                {modMode === "transfer" && "Transfer host to someone else"}
              </p>
              <p className="event-modal__mod-lede">
                {modMode === "remove" && "Tell us why this event should be removed. If you're the organizer or have a specific reason, explain below. An admin will review."}
                {modMode === "flag" && "Wrong time, venue, link, or description? Tell us what's off. Admins use this to fix the listing, not to remove it."}
                {modMode === "transfer" && "Release hosting to another verified organizer. Enter their username or email. An admin confirms the handoff."}
              </p>
              <form onSubmit={handleModSubmit}>
                {modMode !== "transfer" && (
                  <div className="event-modal__field-row">
                    <input
                      data-testid="input-mod-name"
                      type="text" placeholder="Your name" value={modForm.name}
                      onChange={e => setModForm(f => ({ ...f, name: e.target.value }))}
                      className="event-modal__input"
                    />
                    <input
                      data-testid="input-mod-email"
                      type="email" placeholder="Your email" value={modForm.email}
                      onChange={e => setModForm(f => ({ ...f, email: e.target.value }))}
                      className="event-modal__input"
                    />
                  </div>
                )}
                {modMode === "transfer" && (
                  <input
                    type="text"
                    placeholder="Optional note for admin"
                    value={modForm.name}
                    onChange={e => setModForm(f => ({ ...f, name: e.target.value }))}
                    className="event-modal__input event-modal__input--full"
                  />
                )}
                <textarea
                  data-testid="input-mod-proof"
                  placeholder={
                    modMode === "flag" ? "What's wrong with this listing?"
                    : modMode === "transfer" ? "New host username or email"
                    : "Reason for removal"
                  }
                  value={modForm.proof}
                  onChange={e => setModForm(f => ({ ...f, proof: e.target.value }))}
                  rows={3}
                  className="event-modal__textarea"
                />
                <div className="event-modal__inline-actions">
                  <button
                    type="submit"
                    data-testid="button-submit-mod"
                    disabled={modMutation.isPending || transferMutation.isPending}
                    className="event-modal__btn-outline event-modal__btn-outline--mod pdx-glass-rebind"
                  >
                    {(modMutation.isPending || transferMutation.isPending) ? "Submitting…" : "Submit request"}
                  </button>
                  <button type="button" onClick={() => setModMode(null)} className="event-modal__btn-ghost">
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          )}

          {event.isClaimable && (
            <div className="event-modal__warning">
              <span className="event-modal__warning-label">Warning</span>
              <p className="event-modal__warning-text">
                This event has not been claimed by its organizer. Details were sourced from public listings. Please confirm time, venue, and ticketing directly before attending.
                {hasPendingClaim ? " A claim is pending admin review." : ""}
              </p>
            </div>
          )}
          </>
          )}
            </div>
          </details>
          <details className="event-modal__disclosure" onToggle={e => setLocationOpen(e.currentTarget.open)}>
            <summary><MapPin aria-hidden="true" />Location &amp; directions<ChevronRight aria-hidden="true" /></summary>
            <div className="event-modal__disclosure-content">
              {event.address && <p className="event-modal__description">{event.address}</p>}
              {locationOpen && <EventLocationMap event={event} primary={readDayToken(String(dayCode || "")) || DAY_COLORS[dayCode as keyof typeof DAY_COLORS] || "#00FFFF"} complementary={DAY_OPPOSITE[dayCode] || "#D4FF00"}
                actionLabel={rsvp.myEventIds.has(event.id)?"Remove attendance · Keep following":"Going · Public · Follow updates"} scheduled={rsvp.myEventIds.has(event.id)} schedulePending={rsvp.isRsvpPending(event.id)}
                onSchedule={() => rsvp.toggleRsvp(event.id)} />}
            </div>
          </details>
          <section className="event-modal__mizzed-door" aria-label="Mizzed Connection">
            <button type="button" className="room-doorways__door pdx-glass-card pdx-glass-rebind"
              style={{ "--c": "var(--room-mizzed)", "--ink": "var(--room-mizzed)" } as React.CSSProperties}
              aria-expanded={socialOpen && socialTab === "missed"} onClick={() => {
                setSocialOpen(true);
                setSocialTab("missed");
                requestAnimationFrame(() => socialTabsRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" }));
              }}>
              <ResourceCardMotif name="MIZZED CONNECTION" category="mizzed" />
              <span className="room-doorways__vignette" aria-hidden="true" />
              <span className="room-doorways__glass" aria-hidden="true" />
              <img className="room-doorways__logo" src="/brand/family/mizzed-connection.svg?v=20261230-family" alt="Mizzed Connection" loading="lazy" decoding="async" />
              <span className="room-doorways__line"><strong>That person you noticed</strong><br />Maybe they noticed you, too.</span>
              <span className="room-doorways__go">Who caught your eye? <ArrowUpRight size={16} strokeWidth={2.2} aria-hidden="true" className="zl-inline-icon" /></span>
            </button>
          </section>
          {socialOpen && <div className="event-modal__social-room">{eventSocialTabs}{eventSocialPanel}</div>}
          <div className="event-modal__more">
            <button type="button" aria-label="More event information" aria-expanded={detailsOpen} onClick={() => setDetailsOpen(!detailsOpen)}><Ellipsis size={34} aria-hidden="true" /></button>
          </div>
        </div>
        </div>

        {!editing && !attendanceFormOpen && showStickyCta && (
          <div className="event-modal__sticky-cta" data-testid="event-modal-sticky-cta">
            <button
              type="button"
              className="pdx-glass-btn pdx-glass-btn--solid event-modal__action-btn event-modal__sticky-cta-btn zay-rsvp pdx-glass-rebind"
              data-testid="button-ill-be-there-sticky"
              onClick={jumpToAttendance}
            >
              {isPastEvent ? "I Was There" : "RSVP · Going"}
            </button>
            <button type="button" className="event-modal__save"
              aria-pressed={saves.savedIds.has(event.id)} disabled={saves.pending || saves.loading}
              onClick={() => user ? saves.toggleSave(event.id) : setShowAuth(true)}>
              <Bookmark size={18} aria-hidden="true" />{saves.savedIds.has(event.id) ? "Saved" : "Save"}
            </button>
            {isPastEvent && (
              <button
                type="button"
                className="pdx-glass-btn pdx-glass-btn--outline event-modal__action-btn event-modal__sticky-cta-btn event-modal__cta--mizzed pdx-glass-rebind"
                onClick={() => {
                  setSocialOpen(true);
                  setSocialTab("missed");
                  requestAnimationFrame(() => socialTabsRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" }));
                }}
              >
                MIZZED CONNECTION
              </button>
            )}
          </div>
        )}
      </div>
      {(showAuth || rsvp.showAuth) && <AuthModal onClose={() => { setShowAuth(false); rsvp.setShowAuth(false); }} />}
    </div>
  );
}

