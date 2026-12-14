import { useLayoutEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, ImagePlus } from "lucide-react";
import { z } from "zod";
import { Link } from "wouter";
import { useAuth } from "@/context/AuthContext";
import AuthModal from "@/components/AuthModal";
import Submit, {type EventDraft, type EventFormProps} from "@/pages/Submit";
import { apiRequest } from "@/lib/queryClient";
import { eventAge, eventPrice } from "@/lib/eventFacts";
import { eventDateLabel, eventTimeLabel } from "@/lib/eventDisplay";
import { EntryGuideSummary } from "@/components/events/EntryGuide";
import { entryGuideError, blankGuide, eventEntryGuideSchema } from "@shared/eventEntryGuide";
import { eventDatesError } from "@shared/eventIntakeDates";
import { eventPath } from "@shared/eventSlug";
import { pacificCalendarDate } from "@shared/missedConnections";
import type { EventListing } from "@shared/multiDayEvents";
import { hasPublicEventFlags } from "@shared/publicEventVisibility";
import { useBuilderClose } from "./builders";
import "./EventBuilder.css";

const stages = ["Flyer", "Details", "Review"] as const;
type Stage = typeof stages[number];
type Props = {onClose: () => void};

// A deliberate Save draft is tab-local and scoped to the signed-in account.
// Never restore permissions, workflow state, a receipt or a submission token.
const draftKey = (account: number) => "eventz:builder:v1:" + account;
const text = z.string();
const draftSchema = z.object({
  event: z.object({
    entryGuide: eventEntryGuideSchema.default(() => blankGuide()),
    title: text, description: text, venueName: text, address: text, neighborhood: text,
    dateStart: text, dateEnd: text, ageRequirement: text, admission: text, ticketUrl: text,
    posterImageUrl: text, isPublic: z.literal(true), isHouseParty: z.boolean(),
    isSexPositive: z.boolean(), nudityOk: z.boolean(), selectedTypes: z.array(text),
  }),
  submitterOrg: text, proofUrl: text, appReason: text,
});
function readDraft(account: number): EventDraft | undefined {
  try {
    const value = sessionStorage.getItem(draftKey(account));
    return value ? draftSchema.parse(JSON.parse(value)) : undefined;
  } catch { return undefined; }
}
function clearDraft(account: number) {
  try { sessionStorage.removeItem(draftKey(account)); } catch { /* The browser blocks storage. */ }
}

function Review({draft, applying}: {draft: EventDraft; applying: boolean}) {
  "use memo";
  const {event} = draft;
  const listings = useQuery<EventListing[]>({
    queryKey: ["/api/events","public-browse"],
    queryFn: () => apiRequest("GET","/api/events?visibility=public").then(r => r.json()),
    select: rows => rows.filter(hasPublicEventFlags),
    staleTime: 60_000,
  });
  const date = pacificCalendarDate(event.dateStart);
  const similar = listings.data?.find(row => row.title.trim().toLowerCase() === event.title.trim().toLowerCase()
    && pacificCalendarDate(row.dateStart) === date);
  const flags = [...event.selectedTypes, event.isHouseParty && "House party", event.isSexPositive && "Sex positive",
    event.nudityOk && "Nudity OK"].filter(Boolean);
  return <div className="eb-review">
    <article className="eb-preview">
      {event.posterImageUrl && <img src={event.posterImageUrl} alt="Your event flyer"/>}
      <div>
        <span>{eventDateLabel(event.dateStart)} · {eventTimeLabel(event.dateStart)} PT</span>
        <h3>{event.title}</h3>
        <strong>{event.venueName}</strong>
        <p>{event.address || event.neighborhood}</p>
      </div>
    </article>
    <dl>
      <dt>Starts</dt><dd>{event.dateStart.slice(0,10)} · {eventTimeLabel(event.dateStart)} PT</dd>
      <dt>Ends</dt><dd>{event.dateEnd.slice(0,10)} · {eventTimeLabel(event.dateEnd)} PT</dd>
      <dt>Entry</dt><dd>{eventPrice(event.admission)} · {eventAge(event.ageRequirement)}</dd>
      {event.ticketUrl && <><dt>Tickets</dt><dd>{event.ticketUrl}</dd></>}
      {flags.length > 0 && <><dt>Tags</dt><dd>{flags.join(" · ")}</dd></>}
      {event.entryGuide.showOnZayDark && <><dt>Also shown on</dt><dd>ZayDark</dd></>}
      {draft.submitterOrg && <><dt>Organizer</dt><dd>{draft.submitterOrg}</dd></>}
    </dl>
    <p className="eb-copy">{event.description}</p>
    <EntryGuideSummary guide={event.entryGuide}/>
    {applying && <details><summary>Promoter application</summary>
      <p className="eb-copy">{draft.appReason}</p>{draft.proofUrl && <p>{draft.proofUrl}</p>}
    </details>}
    {event.isHouseParty && <p className="eb-alert">This house party will be public. Anyone can see the listing and attend.</p>}
    {listings.isPending && <p role="status">Checking for similar events…</p>}
    {similar && <div className="eb-alert">A listing with this title already exists on this date at {similar.venueName}.{" "}
      <Link href={eventPath(similar.id,similar.title,similar.dayOfWeek,date)} target="_blank" rel="noopener noreferrer">Check the listing</Link>
      <p>Similar entries may go to review.</p>
    </div>}
    {listings.isError && <p>We couldn’t check for similar events here. You can still submit for review.</p>}
    <label className="eb-confirm"><input type="checkbox" required />I checked the date, public location and entry information.</label>
  </div>;
}

function EventSteps({children, flyer, draft, approved, promoterPending, uploading, sending, error,
  clearError, invalid, submit, close}: EventFormProps) {
  "use memo";
  const {user} = useAuth();
  const [stage, setStage] = useState<Stage>("Flyer");
  const [baseline, setBaseline] = useState(() => JSON.stringify(draft));
  const [message, setMessage] = useState("");
  const [issue, setIssue] = useState("");
  const [leaving, setLeaving] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  function cueField(field: HTMLElement | null | undefined, focus = true) {
    if (!field) return;
    form.current?.querySelector('[data-ui-cue="field"]')?.removeAttribute("data-ui-cue");
    field.dataset.uiCue = "field";
    if (focus) field.focus();
  }
  const busy = uploading || sending;
  const changed = baseline !== JSON.stringify(draft);
  useBuilderClose(() => {
    if (busy) { setMessage(uploading ? "Finishing your flyer…" : "Sending your submission…"); return; }
    if (changed) setLeaving(true);
    else close?.();
  });
  useLayoutEffect(() => {
    heading.current?.closest(".b-builder__body")?.scrollTo(0,0);
    heading.current?.focus({preventScroll:true});
  }, [stage,leaving]);
  function save(quit: boolean) {
    if (!user || busy) return;
    const value = JSON.stringify(draft);
    try {
      sessionStorage.setItem(draftKey(user.id),value);
    } catch {
      setIssue("Draft storage isn’t available in this tab. Keep this window open to continue.");
      return;
    }
    setBaseline(value);
    setMessage("Draft saved in this tab.");
    if (quit) close?.();
  }
  function move(next: Stage) {
    setIssue(""); setMessage(""); clearError(); setStage(next);
  }
  function advance() {
    if (busy || !user || leaving) return;
    if (stage === "Flyer") { move("Details"); return; }
    if (stage === "Review") { void submit(); return; }
    const {event} = draft;
    const dateError = eventDatesError(event);
    const guideError = entryGuideError(event);
    if (dateError || guideError) {
      setIssue(dateError || guideError || "");
      if (dateError) {
        const dates = form.current?.querySelectorAll<HTMLElement>('input[type="datetime-local"]');
        cueField(dates?.[1]);
      } else if (event.entryGuide?.showOnZayDark && event.ageRequirement !== "18_PLUS" && event.ageRequirement !== "21_PLUS") {
        cueField(form.current?.querySelector<HTMLElement>('select[data-event-age]'));
      }
      return;
    }
    if (event.ticketUrl && !/^https?:\/\//i.test(event.ticketUrl.trim())) {
      setIssue("Enter an http or https address for the ticket link."); return;
    }
    move("Review");
  }

  const step = stages.indexOf(stage);
  const applying = !approved && !promoterPending;
  return <div className="eb-flow">
    <ol className="eb-steps" aria-label="Post an event">
      {stages.map((label,index) => <li key={label} aria-current={stage === label ? "step" : undefined}>
        <span>{index < step ? <Check size={16} aria-hidden /> : index+1}</span>{label}
      </li>)}
    </ol>
    <h2 tabIndex={-1} ref={heading}>{leaving ? "Keep your changes?" : stage === "Flyer" ? "Start with a flyer" :
      stage === "Details" ? "Event details" : "Check your event"}</h2>
    {leaving && <div className="eb-leaving">
      <p>A saved draft is available to this account until you close this tab.</p>
      <button type="button" className="eb-btn eb-primary" onClick={() => save(true)}>Save draft and close</button>
      <button type="button" className="eb-btn" onClick={() => setLeaving(false)}>Keep editing</button>
      <button type="button" className="eb-text" onClick={close}>Discard unsaved changes</button>
    </div>}
    <form key={stage} ref={form} hidden={leaving} className="eb-form" onInput={event => {
      event.currentTarget.querySelector('[data-ui-cue="field"]')?.removeAttribute("data-ui-cue");
      clearError(); setIssue(""); setMessage("");
    }}
      onInvalidCapture={event => {
        invalid();
        const first = event.currentTarget.querySelector<HTMLElement>('input:invalid, select:invalid, textarea:invalid');
        if (event.target === first) cueField(first, false);
      }} onSubmit={e => {e.preventDefault(); advance();}}>
      {stage === "Flyer" ? <>
        <p>Upload the poster and we’ll fill in what we can. You can also enter everything by hand.</p>
        <div className="eb-drop">
          <ImagePlus size={32} aria-hidden />
          {flyer}
        </div>
      </> : <>
        <p>{approved ? "Verified promoter. Your event can go live immediately unless it needs a duplicate check." :
          promoterPending ? "Your promoter application is pending. This event goes to review." :
          "Your promoter application and event go to review together."}</p>
        {stage === "Details" ? <div className="eb-fields">
          {draft.event.posterImageUrl && <details className="eb-reference">
            <summary>Check the flyer</summary>
            <img src={draft.event.posterImageUrl} alt="Your uploaded flyer for checking the details"/>
          </details>}
          {children}
        </div> : <Review draft={draft} applying={applying}/>}
      </>}
      {(error || issue) && <div className="eb-alert" role="alert">{issue || error}</div>}
      <div className="eb-actions">
        {step > 0 && <button type="button" disabled={busy} className="eb-btn" onClick={() => move(stages[step-1])}>
          <ArrowLeft size={16} aria-hidden />{stage === "Details" ? "Flyer" : "Edit details"}
        </button>}
        <button type="submit" disabled={busy} className="eb-btn eb-primary" data-testid={stage === "Review" ? "submit-button" : undefined}>
          {sending ? "Submitting…" : uploading ? "Reading flyer…" : stage === "Flyer" ? "Continue to details" :
            stage === "Details" ? "Review details" : approved ? "Submit event" : "Submit for review"}<ArrowRight size={16} aria-hidden/>
        </button>
      </div>
      {stage !== "Flyer" && <button className="eb-text" type="button" disabled={busy} onClick={() => save(false)}>Save draft in this tab</button>}
      {message && <p role="status">{message}</p>}
    </form>
    {leaving && issue && <div className="eb-alert" role="alert">{issue}</div>}
  </div>;
}

function AccountBuilder({account, onClose}: Props & {account: number}) {
  "use memo";
  const cache = useQueryClient();
  const [draft, setDraft] = useState(() => readDraft(account));
  const [resume, setResume] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  function clear() {
    clearDraft(account);
    setDraft(undefined);
  }
  function submitted() {
    clear();
    void cache.invalidateQueries({queryKey:["/api/events"]});
    requestAnimationFrame(() => {
      root.current?.closest(".b-builder__body")?.scrollTo(0,0);
      root.current?.focus({preventScroll:true});
    });
  }
  return <div className="eb" ref={root} tabIndex={-1}>
    {draft && !resume ? <div className="eb-leaving">
      <h2>Continue your draft?</h2>
      <p>{draft.event.title || "Untitled event"}</p>
      <button className="eb-btn eb-primary" type="button" onClick={() => setResume(true)}>Continue saved draft</button>
      <button className="eb-btn" type="button" onClick={clear}>Discard draft and start fresh</button>
    </div> : <Submit builder={{Form:EventSteps, onClose, draft, onSubmitted:submitted}} />}
  </div>;
}

export default function EventBuilder({onClose}: Props) {
  "use memo";
  const {user, loading} = useAuth();
  if (loading) return <p className="b-builder__wait" role="status">Checking your account…</p>;
  if (!user) return <AuthModal defaultTab="login" onClose={reason => { if (reason !== "success") onClose(); }} />;
  return <AccountBuilder key={user.id} account={user.id} onClose={onClose}/>;
}
