import { ArrowLeft } from "lucide-react";
import { roomToast } from "@/lib/roomToast";
import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ImageUploader from "@/components/ImageUploader";
import AuthModal from "@/components/AuthModal";
import { useAuth } from "@/context/AuthContext";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Link, useLocation, useSearch } from "wouter";
import type { Event } from "@shared/schema";
import { blankGuide } from "@shared/eventEntryGuide";
import { builderHref } from "@shared/discoveryRooms";
import { EntryGuideFields } from "@/components/events/EntryGuide";
import EventTypeTag from "@/components/EventTypeTag";
import PageHeader from "@/components/PageHeader";
import type { PageHeaderAccent } from "@/components/PageHeader";
import BoardHero, { RainbowHeroWord } from "@/components/BoardHero";
import BoardStatsBar from "@/components/BoardStatsBar";
import { BoardFilterChip } from "@/components/BoardActiveSection";
import BoardCloseSeam from "@/components/BoardCloseSeam";
import ScrollReveal from "@/components/ScrollReveal";
import { Button, RoomKicker } from "@/components/ds";
import PromoterIntake, {
  type PromoterIntakeAction,
  type PromoterIntakeActionKey,
} from "@/components/promoter/PromoterIntake";
import { usePageSeo } from "@/hooks/usePageSeo";
import { ADMISSION_OPTIONS, admissionRequiresTicketUrl } from "@shared/admission";
import { SUBMIT_EVENT_TYPE_OPTIONS, submitLabelsToJsonTags } from "@shared/eventTypeTags";
import { prideDayFromDate } from "@shared/eventWeek";
import { eventDatesError, moveEventStart } from "@shared/eventIntakeDates";
import "./Submit.css";

const NEIGHBORHOODS = ["NE Portland", "SE Portland", "N Portland", "NW Portland", "SW Portland", "Downtown", "Pearl District", "Other"];
const EVENT_TYPES = SUBMIT_EVENT_TYPE_OPTIONS.map(opt => opt.label);

const SUBMIT_RETURN_KEY = "pdx-submit-return";

type PageMode = "landing" | "submit" | "apply" | "suggest" | "claim";
/** Kept for auth-return restore only; submit is a single page now. */
type SubmitStep = "promoter_app" | "event_details";
type FlowSuccess = "apply" | "suggest" | "claim";

type SubmitReturnState = {
  mode: PageMode;
  submitStep: SubmitStep;
};

type StatusChip = { label: string; color: string };

type FormAccent = "lime" | "cyan" | "purple" | "magenta";

type ProgressItem = {
  label: string;
  complete: boolean;
};

function FormProgress({ items, accent = "lime" }: { items: ProgressItem[]; accent?: FormAccent }) {
  const ready = items.filter(item => item.complete).length;
  const percent = Math.round((ready / items.length) * 100);

  return (
    <aside className={`submit-progress submit-progress--${accent}`} aria-label="Form progress">
      <div className="submit-progress__head">
        <span>Progress</span>
        <span>{ready} of {items.length} sections ready</span>
      </div>
      <div
        className="submit-progress__track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={items.length}
        aria-valuenow={ready}
        aria-valuetext={`${ready} of ${items.length} sections ready`}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <ol className="submit-progress__steps">
        {items.map((item, index) => (
          <li key={item.label} className={item.complete ? "is-complete" : ""}>
            <span aria-hidden="true">{item.complete ? <Check size={16} aria-hidden="true" /> : index + 1}</span>
            {item.label}
          </li>
        ))}
      </ol>
    </aside>
  );
}

function FormSection({
  number,
  title,
  help,
  accent = "lime",
  children,
}: {
  number: number;
  title: string;
  help?: string;
  accent?: FormAccent;
  children: React.ReactNode;
}) {
  return (
    <fieldset className={`submit-form-section submit-form-section--${accent}`}>
      <legend>
        <span className="submit-form-section__number">{String(number).padStart(2, "0")}</span>
        <span>
          <span className="submit-form-section__title">{title}</span>
          {help && <span className="submit-form-section__help">{help}</span>}
        </span>
      </legend>
      <div className="submit-form-section__body">{children}</div>
    </fieldset>
  );
}

function InlineFormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="submit-inline-error" role="alert" aria-live="assertive">
      <span aria-hidden="true">!</span>
      <div>
        <strong>Could not send this yet</strong>
        <p>{message}</p>
      </div>
    </div>
  );
}

function liveChip(isVerified: boolean): StatusChip {
  return isVerified
    ? { label: "Verified promoter", color: "var(--panel-lime, #D4FF00)" }
    : { label: "Reviewed first", color: "var(--panel-cyan, #19e3ff)" };
}

function StatusChipEl({ chip }: { chip: StatusChip }) {
  return (
    <span className="submit-status-chip" style={{ background: chip.color }}>
      {chip.label}
    </span>
  );
}

type PathDef = {
  key: PageMode;
  title: string;
  forWho: string;
  outcome: string;
  accent: string;
  chip: StatusChip;
};

/* ── Inline line-glyph icon stroke set (matches the brand icon system) ── */
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

const emptyEventForm = (darkVenue = false) => ({
  entryGuide: blankGuide(darkVenue),
  title: "", description: "", venueName: "", address: "", neighborhood: "SE Portland",
  dateStart: "", dateEnd: "",
  ageRequirement: "UNVERIFIED", admission: "UNKNOWN", ticketUrl: "",
  posterImageUrl: "", isPublic: true, isHouseParty: false,
  isSexPositive: false, nudityOk: false, selectedTypes: [] as string[],
});

const emptyPromoterForm = () => ({
  org: "", proofUrl: "", appReason: "", suggestNote: "",
  claimEventId: "", claimReason: "",
});

export type EventDraft = {
  event: ReturnType<typeof emptyEventForm>;
  submitterOrg: string;
  proofUrl: string;
  appReason: string;
};

export type EventFormProps = {
  children: React.ReactNode;
  flyer: React.ReactNode;
  draft: EventDraft;
  approved: boolean;
  promoterPending: boolean;
  uploading: boolean;
  sending: boolean;
  error: string | null;
  clearError: () => void;
  invalid: () => void;
  submit: () => Promise<void>;
  close?: () => void;
};

type SubmitProps = {
  params?: Record<string, string | undefined>;
  builder?: {
    Form: React.ComponentType<EventFormProps>;
    draft?: EventDraft;
    onClose: () => void;
    onSubmitted: () => void;
  };
};

function PageEventForm({children, clearError, invalid, submit}: EventFormProps) {
  "use memo";
  return <form className="submit-guided-form" onInput={clearError} onInvalidCapture={invalid}
    onSubmit={e => { e.preventDefault(); void submit(); }}>{children}</form>;
}

export default function Submit({builder}: SubmitProps = {}) {
  "use memo";
  usePageSeo(
    "Promoter hub | Zaylist",
    "Submit events, claim listings, apply as a verified promoter, or tip Zaylist about something we missed.",
    {skip: !!builder},
  );
  const { toast } = useToast();
  const { user, loading, refreshUser } = useAuth();
  const intents = useRef(new Map<string, { fingerprint: string; token: string }>());
  const [receipt, setReceipt] = useState<{ id?: number; eventId?: number; title: string; desc: string } | null>(null);
  async function sendSubmission(body: { type: string; [field: string]: unknown }) {
    const intent = `${user?.id}:${body.type}`;
    const fingerprint = JSON.stringify(body);
    let entry = intents.current.get(intent);
    if (entry?.fingerprint !== fingerprint) {
      entry = {fingerprint, token: crypto.randomUUID()};
      intents.current.set(intent, entry);
    }
    return apiRequest("POST", "/api/submit", body, { "Idempotency-Key": entry.token });
  }
  const [showAuth, setShowAuth] = useState(false);
  const [authDismissed, setAuthDismissed] = useState(false);
  const [eventSubmitSuccess, setEventSubmitSuccess] = useState<{
    title: string;
    desc: string;
    potentialMatches?: Array<{ title: string; venueName: string; confidence: string }>;
  } | null>(null);
  const [flowSuccess, setFlowSuccess] = useState<FlowSuccess | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [location, navigate] = useLocation();
  const params = new URLSearchParams(useSearch());
  const requested = params.get("mode");
  const claimPathEventId = location.match(/^\/submit\/claim\/(\d+)\/?$/)?.[1]
    || (requested === "claim" ? params.get("eventId")?.match(/^\d+$/)?.[0] : "") || "";
  const initialMode: PageMode = claimPathEventId || requested === "claim" ? "claim"
    : requested === "apply" || requested === "suggest" || requested === "submit" ? requested : "landing";
  const venueForApply = params.get("venue") || "";

  const [mode, setMode] = useState<PageMode>(builder ? "submit" : initialMode);
  const [submitStep, setSubmitStep] = useState<SubmitStep>("promoter_app");
  const [eventForm, setEventForm] = useState(() => builder?.draft?.event ?? emptyEventForm(!!builder && params.get("source") === "zaydark"));
  const [uploading, setUploading] = useState(false);
  const [suggestDate, setSuggestDate] = useState("");
  const [flyerReadStatus, setFlyerReadStatus] = useState<"idle" | "reading" | "filled" | "error">("idle");

  // Upload a flyer → read it (OCR + vision) → fill blank fields for review.
  // Never clobbers anything the user already typed; dates come from the flyer
  // only when the user has not entered them yet.
  const handleFlyerUploaded = async (url: string) => {
    setEventForm(f => ({ ...f, posterImageUrl: url }));
    if (builder && !url) { setFlyerReadStatus("idle"); return; }
    setFlyerReadStatus("reading");
    await apiRequest("POST", "/api/flyer-autofill", { uploadUrl: url })
      .then(async response => {
        if (!response.ok) {
          setFlyerReadStatus("error");
          return;
        }
        const data = await response.json();
        const fields = data?.fields || {};
        setEventForm(f => ({
          ...f,
          title: f.title || fields.title || "",
          description: f.description || fields.description || "",
          venueName: f.venueName || fields.venueName || "",
          address: f.address || fields.address || "",
          ticketUrl: f.ticketUrl || fields.ticketUrl || "",
          dateStart: f.dateStart || fields.dateStart || "",
          dateEnd: f.dateEnd || fields.dateEnd || "",
        }));
        setFlyerReadStatus("filled");
      })
      .catch(() => setFlyerReadStatus("error"));
  };
  const [promoterForm, setPromoterForm] = useState({
    ...emptyPromoterForm(),
    claimEventId: claimPathEventId,
    proofUrl: builder?.draft?.proofUrl ?? "",
    appReason: builder ? builder.draft?.appReason ?? "" : venueForApply ? `I want to promote/manage events at ${venueForApply}. ` : "",
  });
  const [submitterOrg, setSubmitterOrg] = useState(builder?.draft?.submitterOrg ?? "");

  const promoterStatus = user?.promoterStatus || "none";
  const isApproved = promoterStatus === "approved" || !!user?.isAdmin;
  const [applicationSent, setApplicationSent] = useState(false);
  const promoterPending = promoterStatus === "pending" || (!!builder && applicationSent);
  const needsApplication = !isApproved && (!builder || !promoterPending);

  const { data: unclaimedEvents = [], isError: unclaimedError, refetch: refetchUnclaimed } = useQuery<Event[]>({
    queryKey: ["/api/events/unclaimed"],
    enabled: !builder,
    queryFn: () => apiRequest("GET", "/api/events/unclaimed").then(r => r.json()),
  });

  const { data: allEvents = [] } = useQuery<Event[]>({
    queryKey: ["/api/events"],
    enabled: !builder,
    queryFn: () => apiRequest("GET", "/api/events").then(r => r.json()),
  });
  const venueCount = new Set(allEvents.map(ev => ev.venueName)).size;

  const openAuth = (returnMode: PageMode = mode) => {
    setAuthDismissed(false);
    setShowAuth(true);
    if (returnMode !== "landing") {
      sessionStorage.setItem(SUBMIT_RETURN_KEY, JSON.stringify({
        mode: returnMode,
        submitStep: returnMode === "submit" ? (isApproved ? "event_details" : "promoter_app") : submitStep,
      }));
    }
  };

  const closeAuth = () => {
    setAuthDismissed(true);
    setShowAuth(false);
  };

  useEffect(() => {
    if (loading || builder) return;
    const saved = sessionStorage.getItem(SUBMIT_RETURN_KEY);
    if (saved && user) {
      try {
        const parsed = JSON.parse(saved) as SubmitReturnState;
        setMode(parsed.mode);
        setSubmitStep(parsed.submitStep);
      } catch { /* ignore */ }
      sessionStorage.removeItem(SUBMIT_RETURN_KEY);
    }
  }, [loading, user, builder]);

  // Reset transient success + dismissal state whenever the top-level mode changes.
  useEffect(() => {
    setFlowSuccess(null);
    setEventSubmitSuccess(null);
    setFormError(null);
    if (mode === "landing") setAuthDismissed(false);
  }, [mode]);

  useEffect(() => {
    if (user) {
      setShowAuth(false);
      setAuthDismissed(false);
    } else if (!loading && mode !== "landing" && !authDismissed) {
      setShowAuth(true);
    }
  }, [loading, user, mode, authDismissed]);

  // Flyer-first from every door (Dec 14). Outside the builder, "Submit an event" and old
  // ?mode=submit links open the Flyer, Details, Review builder instead of the one-page form.
  // Typing it in by hand stays one tap away on the builder's first step.
  useEffect(() => {
    if (builder || mode !== "submit" || !user) return;
    const source = params.get("source");
    const href = builderHref("eventz") + (source === "zaydark" ? "&source=zaydark" : "");
    navigate(href, { replace: true, state: { builderFromBrowse: true } });
  }, [builder, mode, user, navigate]);

  useEffect(() => {
    if (!builder && claimPathEventId) {
      setMode("claim");
      setPromoterForm(f => ({ ...f, claimEventId: claimPathEventId }));
    }
  }, [claimPathEventId, builder]);

  const toggleType = (t: string) => setEventForm(f => ({
    ...f, selectedTypes: f.selectedTypes.includes(t) ? f.selectedTypes.filter(x => x !== t) : [...f.selectedTypes, t],
  }));

  const goMode = (m: PageMode) => {
    setReceipt(null);
    setFlowSuccess(null);
    setEventSubmitSuccess(null);
    if (!user) { openAuth(m); return; }
    setMode(m);
    // Single-page submit: no step navigation (submitStep kept only for auth restore).
    if (m === "submit") setSubmitStep(isApproved ? "event_details" : "promoter_app");
  };

  const backToLanding = () => setMode("landing");
  const submitChip = liveChip(isApproved);
  const claimChip = liveChip(false);
  const applyChip: StatusChip = { label: "One-time review", color: "var(--panel-purple, #b06bff)" };
  const suggestChip: StatusChip = { label: "No promoter status", color: "var(--panel-magenta, #ff1fa0)" };

  const submitNote = isApproved
    ? "Verified submissions can publish immediately. Possible duplicates go to review."
    : "Your promoter application and event go to review.";
  const claimNote = "A reviewer checks your connection to this event. Promoter access has its own application.";

  const paths: PathDef[] = [
    {
      key: "submit",
      title: "Submit an event",
      forWho: "You're running it.",
      outcome: "Put your event on Zaylist.",
      accent: "var(--neon-yellow, #D4FF00)",
      chip: submitChip,
    },
    {
      key: "claim",
      title: "Claim a listing",
      forWho: "It's listed, not yours yet.",
      outcome: "Take the host seat on an event already up.",
      accent: "var(--panel-cyan, #19e3ff)",
      chip: claimChip,
    },
    ...(!isApproved ? [{
      key: "apply" as const,
      title: "Apply as promoter",
      forWho: "Not posting yet, want the fast lane later.",
      outcome: "Apply for verified promoter access.",
      accent: "var(--panel-purple, #b06bff)",
      chip: applyChip,
    }] : []),
    {
      key: "suggest",
      title: "Spotted an event",
      forWho: "Not yours  -  Zaylist is missing it.",
      outcome: "Tip us and we will chase it down.",
      accent: "var(--neon-magenta, #FF1FA0)",
      chip: suggestChip,
    },
  ];

  /** Deep-glass intake rows - every status chip is the same solid glass pill.
   *  "Goes live now" always lime fill; other chips use the row accent (cyan / purple / magenta). */
  const intakeActions: PromoterIntakeAction[] = paths.map((path) => {
    const goesLive = path.chip.label === "Verified promoter";
    return {
      key: path.key as PromoterIntakeActionKey,
      title: path.title,
      forWho: path.forWho,
      outcome: path.outcome,
      accent: path.accent,
      badge: {
        label: path.chip.label,
        variant: "solid",
        // Claim row is cyan; "goes live" chip still lime per design
        accent: goesLive ? "var(--neon-yellow, #D4FF00)" : path.accent,
      },
    };
  });

  // Promoter application mutation (standalone "apply" path only)
  const applyMutation = useMutation({
    mutationFn: async () => {
      const r = await sendSubmission({
        type: "PROMOTER_APPLICATION",
        submitterOrg,
        ticketUrl: promoterForm.proofUrl,
        claimReason: promoterForm.appReason,
      });
      const payload = await r.json();
      if (!r.ok) throw new Error(payload.message || payload.error || "Submission failed");
      return payload;
    },
    onSuccess: (payload) => {
      intents.current.delete(`${user?.id}:PROMOTER_APPLICATION`);
      setReceipt({id:payload.id,title:"Application submitted",desc:"Your promoter application is in review."});
      setFormError(null);
      toast({ title: "Application submitted", description: "We'll review your promoter request and get back to you." });
      setPromoterForm(emptyPromoterForm());
      setSubmitterOrg("");
      setFlowSuccess("apply");
    },
    onError: (err: Error) => {
      setFormError(err.message);
      toast(roomToast("eventz", "didn't send", err.message));
    },
  });

  // Event submission mutation
  const eventMutation = useMutation({
    mutationFn: async (opts: { type: "NEW_EVENT" | "SUGGEST" | "CLAIM" }) => {
      const isSuggest = opts.type === "SUGGEST";
      if (isSuggest && !suggestDate) throw new Error("Choose the event date.");
      if (opts.type === "NEW_EVENT") {
        const dateError = eventDatesError(eventForm);
        if (dateError) throw new Error(dateError);
      }
      const r = await sendSubmission({
        type: opts.type,
        ...(isSuggest ? {
          title: eventForm.title,
          venueName: eventForm.venueName || "Unknown",
          description: promoterForm.suggestNote || "Community tip",
          dateStart: `${suggestDate}T00:00`,
          dateEnd: `${suggestDate}T23:59`,
          dayOfWeek: prideDayFromDate(`${suggestDate}T00:00`),
          ageRequirement: "UNVERIFIED",
          admission: "UNKNOWN",
          isPublic: true,
          ticketUrl: eventForm.ticketUrl,
          eventTypes: "[]",
        } : opts.type === "CLAIM" ? {
          eventId: promoterForm.claimEventId,
          claimReason: promoterForm.claimReason,
          submitterOrg,
        } : {
          ...eventForm,
          entryGuide: builder && (eventForm.entryGuide.showOnZayDark || eventForm.entryGuide.tags.length || eventForm.entryGuide.notes.trim())
            ? eventForm.entryGuide : undefined,
          dayOfWeek: prideDayFromDate(eventForm.dateStart),
          eventTypes: submitLabelsToJsonTags(eventForm.selectedTypes),
          submitterOrg,
        }),
      });
      const payload = await r.json();
      if (!r.ok) throw new Error(payload.message || payload.error || "Submission failed");
      return payload;
    },
    onSuccess: (payload, vars) => {
      setFormError(null);
      intents.current.delete(`${user?.id}:${vars.type}`);
      if (vars.type === "NEW_EVENT") intents.current.delete(`${user?.id}:PROMOTER_APPLICATION`);
      const autoApproved = payload.autoApproved === true;
      const heldForReview = !!payload.heldForReview;
      const msgs: Record<string, { title: string; desc: string }> = {
        NEW_EVENT: {
          title: heldForReview
            ? "Submitted for admin review"
            : autoApproved
              ? "Event is live"
              : "Submitted for review",
          desc: heldForReview
            ? (payload.heldReason
              ? `${payload.heldReason}. An admin will merge your updates with the existing listing or publish separately.`
              : "We found a similar event already on Zaylist. An admin will review before publishing.")
            : autoApproved
              ? "Your event is now live on Zaylist and on your profile."
              : "Your event and promoter application are in the queue. We will review both submissions.",
        },
        SUGGEST: {
          title: "Tip received",
          desc: "We will review it and may add the event to Zaylist. Thanks for the heads up.",
        },
        CLAIM: {
          title: autoApproved ? "Event claimed" : "Claim submitted",
          desc: autoApproved
            ? "You are now the host of this event. It is live on your profile."
            : "Your claim is in review. We will let you know when it goes live.",
        },
      };
      const m = msgs[vars.type] || msgs.NEW_EVENT;
      setReceipt({ ...m, id: payload.id, eventId: autoApproved && Number.isSafeInteger(payload.eventId) && payload.eventId > 0 ? payload.eventId : undefined });
      toast({ title: m.title, description: m.desc });
      if (vars.type === "NEW_EVENT") {
        builder?.onSubmitted();
        setEventSubmitSuccess({
          title: m.title,
          desc: m.desc,
          potentialMatches: Array.isArray(payload.potentialMatches)
            ? payload.potentialMatches.slice(0, 3).map((match: { title: string; venueName: string; confidence: string }) => ({
              title: match.title,
              venueName: match.venueName,
              confidence: match.confidence,
            }))
            : undefined,
        });
        return;
      }
      setEventForm(emptyEventForm());
      setSuggestDate("");
      setPromoterForm(emptyPromoterForm());
      setSubmitStep("promoter_app");
      setFlowSuccess(vars.type === "SUGGEST" ? "suggest" : "claim");
    },
    onError: (err: Error) => {
      setFormError(err.message);
      toast(roomToast("eventz", "didn't send", err.message));
    },
  });

  const startAnotherEvent = () => {
    setEventForm(emptyEventForm());
    if (builder) { setReceipt(null); setFlyerReadStatus("idle"); }
    setEventSubmitSuccess(null);
  };

  const finishSubmitFlow = () => {
    setEventForm(emptyEventForm());
    setPromoterForm(emptyPromoterForm());
    setSubmitStep("promoter_app");
    setEventSubmitSuccess(null);
    if (builder) builder.onClose();
    else setMode("landing");
  };

  const [sendingApplication, setSendingApplication] = useState(false);
  const handleSubmitWithEvent = async () => {
    if (!user) { openAuth(); return; }
    setFormError(null);
    if (!isApproved && !promoterPending) {
      setSendingApplication(true);
      const sent = await sendSubmission({
        type: "PROMOTER_APPLICATION",
        submitterOrg,
        ticketUrl: promoterForm.proofUrl,
        claimReason: promoterForm.appReason,
      }).then(() => true).catch((error: unknown) => {
        const message = parseApiError(error, "Could not submit your promoter application. Please try again.");
        setFormError(message);
        toast(roomToast("eventz", "didn't send", message));
        return false;
      }).finally(() => setSendingApplication(false));
      if (!sent) return;
      if (builder) {
        // An accepted application covers event retries and "Create another event"
        // while the account refresh catches up. Only the server can grant approval.
        setApplicationSent(true);
        void refreshUser().catch(() => {});
      }
    }
    eventMutation.mutate({ type: "NEW_EVENT" });
  };

  const receiptDetails = receipt && <div className="submit-success__body" role="status">
    {receipt.id && <p>Submission #{receipt.id}</p>}
    {receipt.eventId && <Link href={`/events/${receipt.eventId}`}>Open event listing →</Link>}
  </div>;

  const heroCopy: Record<PageMode, { kicker: string; title: string; accent: PageHeaderAccent; lede: string }> = {
    landing: {
      kicker: "Zaylist / Eventz · Promoters",
      title: "Promoter hub",
      accent: "lime",
      lede: "Bring your gathering to Zaylist. Add an event you organize, claim an existing listing, or suggest something the community should know about.",
    },
    submit: {
      kicker: "Submit an event",
      title: "Add your event",
      accent: "lime",
      lede: "You're running it. Put your event on Zaylist.",
    },
    apply: {
      kicker: "Promoter verification",
      title: "Apply as promoter",
      accent: "cyan",
      lede: "Apply for promoter verification so you’re ready to publish when your next event is.",
    },
    suggest: {
      kicker: "Community tip",
      title: "Spotted an event",
      accent: "magenta",
      lede: "Not yours  -  Zaylist is missing it. Tip us and we will chase it down. Free account required. No promoter status needed.",
    },
    claim: {
      kicker: "Host your listing",
      title: "Claim an event",
      accent: "cyan",
      lede: "It's listed, not yours yet. Take the host seat on an event already up.",
    },
  };
  const hero = heroCopy[mode];

  const ticketRequired = admissionRequiresTicketUrl(eventForm.admission);
  const admissionHint = ADMISSION_OPTIONS.find(o => o.value === eventForm.admission)?.hint;
  const submitProgress: ProgressItem[] = [
    ...(!isApproved ? [{ label: "About you", complete: promoterForm.appReason.trim().length > 0 }] : []),
    { label: "Event basics", complete: eventForm.title.trim().length > 0 && eventForm.description.trim().length > 0 },
    {
      label: "Place and time",
      complete: eventForm.venueName.trim().length > 0
        && (eventForm.isHouseParty || eventForm.address.trim().length > 0)
        && eventDatesError(eventForm) == null,
    },
    { label: "Entry and details", complete: !ticketRequired || eventForm.ticketUrl.trim().length > 0 },
  ];
  const applyProgress: ProgressItem[] = [
    { label: "Account", complete: !!user },
    { label: "Promoter background", complete: promoterForm.appReason.trim().length > 0 },
  ];
  const suggestProgress: ProgressItem[] = [
    { label: "Event", complete: eventForm.title.trim().length > 0 && suggestDate.length > 0 },
    { label: "Source", complete: eventForm.ticketUrl.trim().length > 0 || promoterForm.suggestNote.trim().length > 0 },
  ];
  const claimProgress: ProgressItem[] = [
    { label: "Listing", complete: promoterForm.claimEventId.length > 0 },
    { label: "Connection", complete: promoterForm.claimReason.trim().length > 0 },
  ];

  const EventForm = builder?.Form ?? PageEventForm;
  const flyer = (
    <label className="span">
      Event flyer or poster <span className="submit-optional">Optional</span>
      <ImageUploader
        endpoint="/api/upload/poster"
        fieldName="poster"
        currentUrl={eventForm.posterImageUrl}
        onUploaded={handleFlyerUploaded}
        onUploadingChange={builder ? setUploading : undefined}
        disabled={!!builder && (uploading || flyerReadStatus === "reading")}
        label="Upload flyer"
      />
      <div className="submit-upload-status" aria-live="polite">
        {flyerReadStatus === "reading" && "Reading your flyer. Fields will fill in a moment."}
        {flyerReadStatus === "filled" && "Filled from your flyer. Double-check everything before submitting."}
        {flyerReadStatus === "error" && "We could not read that flyer automatically. You can still complete the form."}
      </div>
    </label>
  );
  // In the builder, typing it in by hand sits right beside the upload (Dec 14). It submits the
  // Flyer step, which moves to Details with no flyer required.
  const flyerStep = builder ? <>
    {flyer}
    <button type="submit" className="eb-btn" disabled={uploading || flyerReadStatus === "reading"}>Enter by hand</button>
  </> : flyer;

  return (
    <div className={builder ? "submit-page submit-page--embedded" : "zine-page submit-page board-page board-page--makeover"}>
      {showAuth && !user && <AuthModal onClose={closeAuth} defaultTab="register" />}

      {builder ? null : mode === "landing" ? (
        <BoardHero
          className="board-hero--room"
          accent="lime"
          kicker={hero.kicker}
          title={<>Promoter <RainbowHeroWord>hub</RainbowHeroWord></>}
          lede={hero.lede}
          actions={
            <>
              <Button variant="solid" accent="lime" size="lg" arrow onClick={() => goMode("submit")}>
                Submit an event
              </Button>
              {!isApproved && (
                <Button variant="neon" accent="cyan" size="lg" onClick={() => goMode("apply")}>
                  Apply as promoter
                </Button>
              )}
            </>
          }
        />
      ) : (
        <PageHeader
          section="Promoters"
          title={hero.title}
          titleAccent={hero.accent}
          kicker={hero.kicker}
          lede={hero.lede}
        />
      )}

      {mode === "landing" && (
        <BoardStatsBar
          variant="band"
          showLive={false}
          stats={[
            { num: allEvents.length, label: "Live on Zaylist", color: "#D4FF00" },
            { num: unclaimedEvents.length, label: "Unclaimed, open to grab", color: "#19e3ff" },
            { num: venueCount, label: "Venues repping Pride", color: "#ff1fa0" },
          ]}
        />
      )}

      <div className="submit-page__body">

        {!builder && mode !== "landing" && !flowSuccess && !eventSubmitSuccess && (
          <nav className="submit-intent-nav" aria-label="Submission type">
            <button type="button" onClick={backToLanding} className="submit-intent-nav__hub">
              All options
            </button>
            <div className="submit-intent-nav__choices">
              {paths.map(path => (
                <button
                  key={path.key}
                  type="button"
                  onClick={() => goMode(path.key)}
                  className={mode === path.key ? "is-active" : ""}
                  aria-current={mode === path.key ? "page" : undefined}
                  style={{ "--intent-accent": path.accent } as React.CSSProperties}
                >
                  {path.title}
                </button>
              ))}
            </div>
          </nav>
        )}

        {/* ── LANDING (Layout A · Sorter) ── */}
        {mode === "landing" && (
          <div className="submit-stack submit-stack--makeover">

            {!isApproved && promoterStatus === "pending" && (
              <div className="submit-banner submit-banner--pending">
                <span className="submit-banner__dot" aria-hidden="true" />
                <div>
                  <div className="submit-banner__title">Application pending</div>
                  <p className="submit-banner__body">
                    Your promoter application is in the review queue. You can still submit an event or claim for review. We will message you.
                  </p>
                </div>
              </div>
            )}
            {!user && (
              <div className="submit-banner submit-banner--account">
                <div>
                  <div className="submit-banner__title">Free account needed for most paths</div>
                  <p className="submit-banner__body">
                    All four paths take a free account (about a minute). Spotting a missing event does not need promoter status, just an account.
                  </p>
                </div>
                <Button variant="solid" accent="lime" className="submit-banner__cta" onClick={() => openAuth()}>
                  Log in / Join
                </Button>
              </div>
            )}

            <PromoterIntake
              isVerified={isApproved}
              actions={intakeActions}
              onSelect={(key) => goMode(key)}
              showSectionHead={false}
            />

            {!isApproved && (
              <div className="submit-clarifier">
                <div className="submit-clarifier__kicker">Submit or Apply, what is the difference?</div>
                <div className="submit-clarifier__cols">
                  <p>
                    <strong className="submit-clarifier__lime">Submit</strong> sends your event and promoter application for review together. Verified promoters can publish immediately. Do this if you have an event to list today.
                  </p>
                  <p>
                    <strong className="submit-clarifier__purple">Apply</strong> just gets you verified, with nothing to post yet. Do this if you want the fast lane ready for later.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── SUBMIT (one page) ── */}
        {mode === "submit" && (
          <section className="gifting-form-panel gifting-form-panel--makeover pdx-glass-rebind">
            {eventSubmitSuccess ? (
              <div className="submit-success submit-success--lime">
                <div className="submit-success__check" aria-hidden="true"><Check size={28} /></div>
                <div className="submit-success__title">{eventSubmitSuccess.title}</div>
                <p className="submit-success__body" style={{ marginBottom: eventSubmitSuccess.potentialMatches?.length ? 16 : 22 }}>
                  {eventSubmitSuccess.desc}
                </p>
                {receiptDetails}
                {eventSubmitSuccess.potentialMatches && eventSubmitSuccess.potentialMatches.length > 0 && (
                  <div className="submit-match-box">
                    <p className="submit-match-box__title">Similar events on Zaylist</p>
                    <ul className="submit-match-box__list">
                      {eventSubmitSuccess.potentialMatches.map(match => (
                        <li key={`${match.title}-${match.venueName}`}>
                          {match.title} @ {match.venueName}
                          {match.confidence === "high" ? " (likely duplicate)" : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="submit-success__actions">
                  <Button type="button" variant="solid" accent="lime" size="lg" arrow block onClick={startAnotherEvent}>
                    Create another event
                  </Button>
                  <button type="button" onClick={finishSubmitFlow} className="submit-hub-link">
                    {builder ? "Done" : "Back to hub"}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {!builder && <>
                <button type="button" className="submit-hub-link" style={{ marginBottom: 20 }} onClick={backToLanding}>
                  <ArrowLeft size={14} aria-hidden="true" /> Back to hub
                </button>
                <RoomKicker room="eventz" as="div">Submit an event</RoomKicker>
                <h2 className="display section-heading">Add your event</h2>
                <div className="submit-chip-note">
                  <StatusChipEl chip={submitChip} />
                  <span className="submit-chip-note__text">{submitNote}</span>
                </div>
                </>}
                <EventForm
                  flyer={flyerStep}
                  draft={{event: eventForm, submitterOrg, proofUrl: promoterForm.proofUrl, appReason: promoterForm.appReason}}
                  approved={isApproved}
                  promoterPending={promoterPending}
                  uploading={uploading || flyerReadStatus === "reading"}
                  sending={sendingApplication || eventMutation.isPending}
                  error={formError}
                  clearError={() => { if (formError) setFormError(null); }}
                  invalid={() => setFormError("Check the required fields marked with an asterisk, then try again.")}
                  submit={handleSubmitWithEvent}
                  close={builder?.onClose}
                >
                  {!builder && <FormProgress items={submitProgress} />}
                  {needsApplication && (
                    <ScrollReveal>
                      <FormSection
                        number={1}
                        title="About you"
                        help="Approval enables publishing, subject to duplicate checks."
                        accent="purple"
                      >
                        <div className="gifting-form-grid">
                          <label className="span">
                            Organization or event name <span className="submit-optional">Optional</span>
                            <input
                              className="board-text-field"
                              value={submitterOrg}
                              onChange={e => setSubmitterOrg(e.target.value)}
                              placeholder="e.g. After Dark PDX"
                            />
                          </label>
                          <label className="span">
                            Website, Instagram, or portfolio link <span className="submit-optional">Optional</span>
                            <input
                              className="board-text-field"
                              value={promoterForm.proofUrl}
                              onChange={e => setPromoterForm(f => ({ ...f, proofUrl: e.target.value }))}
                              type="url"
                              inputMode="url"
                              placeholder="https://..."
                            />
                          </label>
                          <label className="span">
                            Tell us about you as a promoter <span aria-hidden="true">*</span>
                            <textarea
                              className="board-text-field"
                              value={promoterForm.appReason}
                              onChange={e => setPromoterForm(f => ({ ...f, appReason: e.target.value }))}
                              rows={4}
                              required
                              placeholder="What do you run? Your connection to the PDX scene? Links to your work."
                            />
                          </label>
                        </div>
                      </FormSection>
                    </ScrollReveal>
                  )}

                  <ScrollReveal delay={isApproved ? 0 : 40}>
                    <FormSection
                      number={needsApplication ? 2 : 1}
                      title="Event basics"
                      help="Give people enough to know what the night is and whether it is for them."
                    >
                      <div className="gifting-form-grid">
                        <label className="span">
                          Event title <span aria-hidden="true">*</span>
                          <input className="board-text-field" value={eventForm.title} onChange={e => setEventForm(f => ({ ...f, title: e.target.value }))} required placeholder="Horse Meat Disco" />
                        </label>
                        <label className="span">
                          Description <span aria-hidden="true">*</span>
                          <textarea className="board-text-field" value={eventForm.description} onChange={e => setEventForm(f => ({ ...f, description: e.target.value }))} required rows={4} placeholder="What's the vibe? Who is it for?" />
                        </label>
                        {!builder && flyer}
                      </div>
                    </FormSection>
                  </ScrollReveal>

                  <ScrollReveal delay={60}>
                    <FormSection
                      number={needsApplication ? 3 : 2}
                      title="Place and time"
                      help="Use the public venue information people should use to find the event."
                    >
                      <div className="gifting-form-grid">
                      <label>
                        Venue name <span aria-hidden="true">*</span>
                        <input className="board-text-field" value={eventForm.venueName} onChange={e => setEventForm(f => ({ ...f, venueName: e.target.value }))} required placeholder="Crystal Ballroom" />
                      </label>
                      <label>
                        Neighborhood
                        <select className="board-text-field" value={eventForm.neighborhood} onChange={e => setEventForm(f => ({ ...f, neighborhood: e.target.value }))}>
                          {NEIGHBORHOODS.map(n => <option key={n} value={n}>{n}</option>)}
                        </select>
                      </label>
                      <label className="span">
                        Venue address {!eventForm.isHouseParty && <span aria-hidden="true">*</span>}
                        <input
                          className="board-text-field"
                          value={eventForm.address}
                          onChange={e => setEventForm(f => ({ ...f, address: e.target.value }))}
                          required={!eventForm.isHouseParty}
                          placeholder={eventForm.isHouseParty ? "Optional for house parties" : "Street address"}
                        />
                      </label>
                      <label>
                        Start <span aria-hidden="true">*</span>
                        <input className="board-text-field" type="datetime-local" value={eventForm.dateStart} onChange={e => setEventForm(f => ({ ...f, ...moveEventStart(f, e.target.value) }))} required />
                        <span className="submit-optional">{prideDayFromDate(eventForm.dateStart) ? `${prideDayFromDate(eventForm.dateStart)} · ` : ""}Pacific time</span>
                      </label>
                      <label>
                        End <span aria-hidden="true">*</span>
                        <input className="board-text-field" type="datetime-local" value={eventForm.dateEnd} min={eventForm.dateStart || undefined} onChange={e => setEventForm(f => ({ ...f, dateEnd: e.target.value }))} required />
                        <span className="submit-optional">Pacific time. For overnight events, choose the following date.</span>
                      </label>
                      </div>
                    </FormSection>
                  </ScrollReveal>

                  <ScrollReveal delay={80}>
                    <FormSection
                      number={needsApplication ? 4 : 3}
                      title="Entry and event details"
                      help="Set access details, then add any tags or flags that help people decide."
                    >
                      <div className="gifting-form-grid">
                      <label>
                        Age
                        <select className="board-text-field" data-event-age value={eventForm.ageRequirement} onChange={e => setEventForm(f => ({ ...f, ageRequirement: e.target.value }))}>
                          <option value="UNVERIFIED">Not confirmed</option>
                          <option value="ALL_AGES">All ages</option>
                          <option value="18_PLUS">18+</option>
                          <option value="21_PLUS">21+</option>
                        </select>
                      </label>
                      <label>
                        Admission
                        <select className="board-text-field" value={eventForm.admission} onChange={e => setEventForm(f => ({ ...f, admission: e.target.value }))}>
                          {ADMISSION_OPTIONS.map(opt => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Ticket / RSVP link{ticketRequired ? " *" : ""}
                        <input
                          className="board-text-field"
                          value={eventForm.ticketUrl}
                          onChange={e => setEventForm(f => ({ ...f, ticketUrl: e.target.value }))}
                          type="url"
                          placeholder="https://eventbrite.com/..."
                          required={ticketRequired}
                        />
                        <div className="submit-field-hint">
                          {ticketRequired
                            ? "Required for ticketed events."
                            : admissionHint || "Optional: add a link if you have one."}
                        </div>
                      </label>
                      </div>
                      <details className="submit-choice-group">
                        <summary>Optional categories and tags</summary>
                        <div className="submit-choice-group__label">Categories <span>Choose any that fit</span></div>
                        <div className="submit-choice-row">
                          {EVENT_TYPES.map(t => (
                            <BoardFilterChip key={t} active={eventForm.selectedTypes.includes(t)} onClick={() => toggleType(t)} accent="lime">
                              {t}
                            </BoardFilterChip>
                          ))}
                        </div>
                      <div className="submit-choice-group">
                        <div className="submit-choice-group__label">Tags <span>Choose any that apply</span></div>
                        <div className="submit-choice-row">
                          <EventTypeTag label="HOUSE PARTY" interactive active={eventForm.isHouseParty} onClick={() => setEventForm(f => ({ ...f, isHouseParty: !f.isHouseParty }))} testId="toggle-house-party" />
                          <EventTypeTag label="SEX POSITIVE" interactive active={eventForm.isSexPositive} onClick={() => setEventForm(f => ({ ...f, isSexPositive: !f.isSexPositive }))} testId="toggle-sex-positive" />
                          <EventTypeTag label="NUDITY OK" interactive active={eventForm.nudityOk} onClick={() => setEventForm(f => ({ ...f, nudityOk: !f.nudityOk }))} testId="toggle-nudity-ok" />
                        </div>
                        {eventForm.isHouseParty && (
                          <div className="submit-warning" data-testid="house-party-warning">
                            <span className="submit-warning__mark" aria-hidden="true">!</span>
                            <div>
                              <div className="submit-warning__title">House parties are public</div>
                              <div className="submit-warning__body">
                                There is no invite-only option. Anyone browsing Zaylist can see it and show up. Only post if you are open to the community attending.
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                      </details>
                      {builder && <EntryGuideFields value={eventForm.entryGuide} collapseDetails
                        onChange={entryGuide => setEventForm(f => ({ ...f, entryGuide }))} />}
                    </FormSection>
                  </ScrollReveal>

                  {!builder && <ScrollReveal delay={100}>
                    <div className="submit-review-bar">
                      <div>
                        <strong>{isApproved ? "Ready to publish?" : "Ready for review?"}</strong>
                        <span>Check the dates, public location, access details, and flyer before sending.</span>
                      </div>
                      <StatusChipEl chip={submitChip} />
                    </div>
                    <InlineFormError message={formError} />
                    <Button
                      type="submit"
                      disabled={sendingApplication || eventMutation.isPending}
                      variant="solid"
                      accent="lime"
                      size="lg"
                      arrow
                      block
                      data-testid="submit-button"
                    >
                      {eventMutation.isPending
                        ? "Submitting..."
                        : isApproved
                          ? "Submit event"
                          : "Submit event for review"}
                    </Button>
                  </ScrollReveal>}
                </EventForm>
              </>
            )}
          </section>
        )}

        {/* ── APPLY AS PROMOTER ── */}
        {mode === "apply" && (flowSuccess === "apply" ? (
          <div className="submit-success submit-success--purple">
            <div className="submit-success__check" aria-hidden="true"><Check size={28} /></div>
            <div className="submit-success__title">Application submitted</div>
            <p className="submit-success__body">
              We will review your promoter request and be in touch. You will get a message when you are approved.
            </p>
            {receiptDetails}
            <button type="button" onClick={backToLanding} className="submit-hub-link">Back to hub</button>
          </div>
        ) : (
          <section className="gifting-form-panel gifting-form-panel--makeover pdx-glass-rebind">
            <button type="button" className="submit-hub-link" style={{ marginBottom: 20 }} onClick={backToLanding}><ArrowLeft size={14} aria-hidden="true" /> Back to hub</button>
            <RoomKicker room="eventz" accent="var(--panel-purple, #b06bff)" as="div">Promoter verification</RoomKicker>
            <h2 className="display section-heading">Apply as promoter</h2>
            <p className="board-copy-sm">
              A reviewer checks your application. Verified promoters can publish eligible events directly. Possible duplicates still go to review.
            </p>
            {promoterStatus === "pending" && (
              <p className="board-copy-sm">Your promoter application is in the admin queue. You will be notified when it is reviewed.</p>
            )}
            <div className="submit-chip-note" style={{ marginBottom: 22 }}>
              <StatusChipEl chip={applyChip} />
              <span className="submit-chip-note__text">One-time review. No event to post yet.</span>
            </div>
            <form
              className="submit-guided-form"
              onInput={() => formError && setFormError(null)}
              onInvalidCapture={() => setFormError("Tell us about your promoter background, then try again.")}
              onSubmit={e => { e.preventDefault(); setFormError(null); if (!user) { openAuth(); return; } applyMutation.mutate(); }}
            >
              <FormProgress items={applyProgress} accent="purple" />
              <FormSection number={1} title="Your account" help="These details come from your Zaylist account." accent="purple">
                <div className="gifting-form-grid">
                  <label>
                    Your name
                    <input className="board-text-field" value={user?.displayName || user?.username || ""} placeholder="Log in to autofill" disabled />
                  </label>
                  <label>
                    Email
                    <input className="board-text-field" value={user?.email || ""} placeholder="Log in to autofill" disabled />
                  </label>
                </div>
              </FormSection>
              <FormSection number={2} title="Promoter background" help="A human reviews this once. Specific links make verification easier." accent="purple">
                <div className="gifting-form-grid">
                  <label className="span">
                    Organization or event name <span className="submit-optional">Optional</span>
                    <input className="board-text-field" value={submitterOrg} onChange={e => setSubmitterOrg(e.target.value)} placeholder="e.g. After Dark PDX" />
                  </label>
                  <label className="span">
                    Website, Instagram, or portfolio link <span className="submit-optional">Optional</span>
                    <input className="board-text-field" value={promoterForm.proofUrl} onChange={e => setPromoterForm(f => ({ ...f, proofUrl: e.target.value }))} type="url" inputMode="url" placeholder="https://..." />
                  </label>
                  <label className="span">
                    Tell us about you as a promoter <span aria-hidden="true">*</span>
                    <textarea
                      className="board-text-field"
                      value={promoterForm.appReason}
                      onChange={e => setPromoterForm(f => ({ ...f, appReason: e.target.value }))}
                      rows={5}
                      required
                      placeholder="What do you run or have you run? Your connection to the PDX scene? Links or proof of your work."
                    />
                  </label>
                </div>
              </FormSection>
              <InlineFormError message={formError} />
              <Button type="submit" disabled={applyMutation.isPending} variant="solid" accent="cyan" size="lg" arrow block>
                {applyMutation.isPending ? "Submitting..." : "Submit application"}
              </Button>
              <p className="submit-form-foot">
                We review every application. You will get a message when you are approved.
              </p>
            </form>
          </section>
        ))}

        {/* ── SPOTTED AN EVENT ── */}
        {mode === "suggest" && (flowSuccess === "suggest" ? (
          <div className="submit-success submit-success--magenta">
            <div className="submit-success__check" aria-hidden="true"><Check size={28} /></div>
            <div className="submit-success__title">Tip received</div>
            <p className="submit-success__body">
              We will review it and may add the event to Zaylist. Thanks for the heads up.
            </p>
            {receiptDetails}
            <button type="button" onClick={backToLanding} className="submit-hub-link">Back to hub</button>
          </div>
        ) : (
          <section className="gifting-form-panel gifting-form-panel--makeover pdx-glass-rebind">
            <button type="button" className="submit-hub-link" style={{ marginBottom: 20 }} onClick={backToLanding}><ArrowLeft size={14} aria-hidden="true" /> Back to hub</button>
            <RoomKicker room="eventz" accent="var(--board-spotted, #FF1FA0)" as="div">Community tip</RoomKicker>
            <h2 className="display section-heading">Spotted an event</h2>
            <p className="board-copy-sm">
              Saw a Pride event we are missing? Tip us off. You just need a free account, no promoter status required. We review every tip, approved ones go live as unclaimed listings.
            </p>
            <div className="submit-chip-note" style={{ marginBottom: 22 }}>
              <StatusChipEl chip={suggestChip} />
              <span className="submit-chip-note__text">Free account required. No promoter status needed.</span>
            </div>
            <form
              className="submit-guided-form"
              onInput={() => formError && setFormError(null)}
              onInvalidCapture={() => setFormError("Add the event name, then try again.")}
              onSubmit={e => { e.preventDefault(); setFormError(null); if (!user) { openAuth(); return; } eventMutation.mutate({ type: "SUGGEST" }); }}
            >
              <FormProgress items={suggestProgress} accent="magenta" />
              <FormSection number={1} title="The event" help="Share the event name and date, plus anything else you know." accent="magenta">
                <div className="gifting-form-grid">
                  <label className="span">
                    Event name <span aria-hidden="true">*</span>
                    <input className="board-text-field" value={eventForm.title} onChange={e => setEventForm(f => ({ ...f, title: e.target.value }))} required placeholder="e.g. Dance Night at Wonder Ballroom" />
                  </label>
                  <label>
                    Venue or location <span className="submit-optional">If known</span>
                    <input className="board-text-field" value={eventForm.venueName} onChange={e => setEventForm(f => ({ ...f, venueName: e.target.value }))} placeholder="Venue name or neighborhood" />
                  </label>
                  <label>
                    Event date <span aria-hidden="true">*</span>
                    <input
                      className="board-text-field"
                      type="date"
                      value={suggestDate}
                      onChange={e => setSuggestDate(e.target.value)}
                      required
                    />
                    <span className="submit-optional">Pacific date. Add any known times in the note below.</span>
                  </label>
                </div>
              </FormSection>
              <FormSection number={2} title="Where you found it" help="A source helps the team verify the event faster." accent="magenta">
                <div className="gifting-form-grid">
                  <label className="span">
                    Link <span className="submit-optional">Optional</span>
                    <input className="board-text-field" value={eventForm.ticketUrl} onChange={e => setEventForm(f => ({ ...f, ticketUrl: e.target.value }))} type="url" inputMode="url" placeholder="https://..." />
                  </label>
                  <label className="span">
                    Where did you spot this? <span className="submit-optional">Optional</span>
                    <textarea
                      className="board-text-field"
                      value={promoterForm.suggestNote}
                      onChange={e => setPromoterForm(f => ({ ...f, suggestNote: e.target.value }))}
                      rows={3}
                      placeholder="Instagram, a flyer, word of mouth. Any context helps."
                    />
                  </label>
                </div>
              </FormSection>
              <InlineFormError message={formError} />
              <Button type="submit" disabled={sendingApplication || eventMutation.isPending} variant="solid" accent="pink" size="lg" arrow block>
                {eventMutation.isPending ? "Sending..." : "Send tip"}
              </Button>
              <p className="submit-form-foot">
                Tips go to the team only, never posted publicly with your name.
              </p>
            </form>
          </section>
        ))}

        {/* ── CLAIM EXISTING EVENT ── */}
        {mode === "claim" && (flowSuccess === "claim" ? (
          <div className="submit-success submit-success--cyan">
            <div className="submit-success__check" aria-hidden="true"><Check size={28} /></div>
            <div className="submit-success__title">{receipt?.title}</div>
            <p className="submit-success__body">
              {receipt?.desc}
            </p>
            {receiptDetails}
            <button type="button" onClick={backToLanding} className="submit-hub-link">Back to hub</button>
          </div>
        ) : (
          <section className="gifting-form-panel gifting-form-panel--makeover pdx-glass-rebind">
            <button type="button" className="submit-hub-link" style={{ marginBottom: 20 }} onClick={backToLanding}><ArrowLeft size={14} aria-hidden="true" /> Back to hub</button>
            <RoomKicker room="placez" as="div">Host your listing</RoomKicker>
            <h2 className="display section-heading">Claim an event</h2>
            <div className="submit-chip-note" style={{ marginBottom: 22 }}>
              <StatusChipEl chip={claimChip} />
              <span className="submit-chip-note__text">{claimNote}</span>
            </div>
            <form
              className="submit-guided-form"
              onInput={() => formError && setFormError(null)}
              onInvalidCapture={() => setFormError("Choose a listing and explain your connection to it, then try again.")}
              onSubmit={e => { e.preventDefault(); setFormError(null); if (!user) { openAuth(); return; } eventMutation.mutate({ type: "CLAIM" }); }}
            >
              <FormProgress items={claimProgress} accent="cyan" />
              <FormSection number={1} title="Choose the listing" help="Only unclaimed events appear here." accent="cyan">
                <div className="gifting-form-grid">
                  <label className="span">
                    Event to claim <span aria-hidden="true">*</span>
                    <select
                      className="board-text-field"
                      value={promoterForm.claimEventId}
                      onChange={e => setPromoterForm(f => ({ ...f, claimEventId: e.target.value }))}
                      required
                      data-testid="select-claim-event"
                    >
                      <option value="">Select an unclaimed event...</option>
                      {unclaimedEvents.map(ev => (
                        <option key={ev.id} value={ev.id}>{ev.title} · {ev.venueName} · {ev.dayOfWeek || "TBD"}</option>
                      ))}
                    </select>
                    {unclaimedError ? (
                      <div className="submit-field-hint submit-field-hint--warn" role="alert">
                        Could not load unclaimed events.{" "}
                        <button type="button" onClick={() => refetchUnclaimed()} className="submit-inline-retry">Retry</button>
                      </div>
                    ) : unclaimedEvents.length === 0 && (
                      <div className="submit-field-hint">No unclaimed events are available right now.</div>
                    )}
                  </label>
                </div>
              </FormSection>
              <FormSection number={2} title="Confirm your connection" help="Give the team enough detail to verify that you represent this event." accent="cyan">
                <div className="gifting-form-grid">
                  <label className="span">
                    How are you connected to this event? <span aria-hidden="true">*</span>
                    <textarea
                      className="board-text-field"
                      value={promoterForm.claimReason}
                      onChange={e => setPromoterForm(f => ({ ...f, claimReason: e.target.value }))}
                      rows={4}
                      required
                      placeholder="Your organizer role, plus a website, ticketing dashboard, or social link as proof."
                    />
                  </label>
                </div>
              </FormSection>
              <InlineFormError message={formError} />
              <Button type="submit" disabled={sendingApplication || eventMutation.isPending} variant="solid" accent="cyan" size="lg" arrow block data-testid="submit-button">
                {eventMutation.isPending
                  ? "Submitting..."
                  : "Submit claim for review"}
              </Button>
            </form>
          </section>
        ))}

      </div>

      {mode === "landing" && (
        <section className="submit-participate" aria-labelledby="submit-participate-title">
          <div className="submit-participate__copy">
            <span className="submit-participate__kicker">For the community</span>
            <h2 id="submit-participate-title">Want to participate?</h2>
            <p>Help keep Portland’s queer scene visible. Find an event to attend, or tell us about one missing from Zaylist.</p>
          </div>
          <div className="submit-participate__actions">
            <a className="submit-participate__button submit-participate__button--primary" href="/events">Find an event</a>
            <button className="submit-participate__button" type="button" onClick={() => goMode("suggest")}>Share a missing event</button>
          </div>
        </section>
      )}

      {mode === "landing" && (
        <BoardCloseSeam
          line="Submit it. Claim it. Keep the nights ours."
          url="zaylist.com/submit"
        />
      )}
    </div>
  );
}
