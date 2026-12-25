import { useLayoutEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ShowSummary } from "@/components/events/EventReview";
import { ADMISSION_OPTIONS, admissionRequiresTicketUrl } from "@shared/admission";
import { SUBMIT_EVENT_TYPE_OPTIONS } from "@shared/eventTypeTags";
import { distinctRooms } from "@shared/submissionMatch";
import { z } from "zod";
import { Link } from "wouter";
import { useAuth } from "@/context/AuthContext";
import AuthModal from "@/components/AuthModal";
import Submit, {type EventDraft, type EventFormProps} from "@/pages/Submit";
import { apiRequest } from "@/lib/queryClient";
import { EntryGuideFields } from "@/components/events/EntryGuide";
import { entryGuideError, blankGuide, eventEntryGuideSchema } from "@shared/eventEntryGuide";
import { eventDatesError, moveEventStart } from "@shared/eventIntakeDates";
import { eventPath } from "@shared/eventSlug";
import { pacificCalendarDate } from "@shared/missedConnections";
import type { EventListing } from "@shared/multiDayEvents";
import { hasPublicEventFlags } from "@shared/publicEventVisibility";
import { useBuilderClose } from "./builders";
import "./EventBuilder.css";

const stages = ["Details", "Time", "Review"] as const;
type Stage = typeof stages[number];
type Props = {onClose: () => void};

// A deliberate Save draft is tab-local and scoped to the signed-in account.
// Never restore permissions, workflow state, a receipt or a submission token.
const draftKey = (account: number) => "eventz:builder:v1:" + account;
const text = z.string();
const draftSchema = z.object({
  event: z.object({
    entryGuide: eventEntryGuideSchema.default(() => blankGuide()),
    title: text, description: text, venueName: text, roomName: text.default(""), address: text, neighborhood: text,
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

function Review({draft}:{draft:EventDraft}) {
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
    && pacificCalendarDate(row.dateStart) === date && !distinctRooms(event,row));
  return <>
    <ShowSummary event={event}/>
    {draft.submitterOrg && <p>Organizer · {draft.submitterOrg}</p>}
    {event.isHouseParty && <p>Anyone can see this listing. Only post if community attendance is welcome.</p>}
    {listings.isPending && <p role="status">Checking for similar events…</p>}
    {similar && <article><h3>Possible duplicate</h3><p>{similar.title} · {similar.venueName} {similar.roomName}</p>
      <Link href={eventPath(similar.id,similar.title,similar.dayOfWeek,date)} target="_blank" rel="noopener noreferrer">Check the listing</Link>
    </article>}
    {listings.isError && <p>We couldn’t load similar events. The reviewer can still check your submission.</p>}
    <label className="ev-confirm"><input type="checkbox" required/>I checked the date, public location and entry information.</label>
  </>;
}

function EventSteps({flyer, draft, change, organization, uploading, sending, error,
  clearError, invalid, submit, close}: EventFormProps) {
  "use memo";
  const {user} = useAuth();
  const [stage, setStage] = useState<Stage>("Details");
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
  function requestClose() {
    if (busy) { setMessage(uploading ? "Finishing your flyer…" : "Sending your submission…"); return; }
    if (changed) setLeaving(true);
    else close?.();
  }
  useBuilderClose(requestClose);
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
    if (stage === "Details") {
      if (![draft.event.title,draft.event.description,draft.event.venueName].every(v=>v.trim())) {
        setIssue("Enter a title, description and venue."); return;
      }
      move("Time"); return;
    }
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
  const {event} = draft;
  const choices = event.selectedTypes;
  const toggle=(label:string)=>change({selectedTypes:choices.includes(label)?choices.filter(v=>v!==label):[...choices,label]});
  return <form key={stage} ref={form} className="ev-publish" data-eventz={"EV"+(step+1)} aria-busy={busy}
    onInput={e=>{
      e.currentTarget.querySelector('[data-ui-cue="field"]')?.removeAttribute("data-ui-cue");
      clearError(); setIssue(""); setMessage("");
    }}
    onInvalidCapture={e=>{
      invalid();
      const first = e.currentTarget.querySelector<HTMLElement>('input:invalid, select:invalid, textarea:invalid');
      if (e.target === first) cueField(first,false);
    }}
    onSubmit={e=>{e.preventDefault();advance();}}>
    <header><div>Eventz / {["Create","Time","Submission"][step]}</div>
      <h2 tabIndex={-1} ref={heading}>{leaving ? "Keep your changes?" :
        ["Post an event","Time and admission","Review event"][step]}</h2>
      <p>{leaving ? "Your saved draft stays in this tab for this account." :
        ["Start with the show and its venue. Add the room if there’s more than one.",
          "Check both dates for overnight shows. All times are Pacific.",
          "Your event will appear publicly only after approval."][step]}</p>
    </header>
    {leaving ? <div className="ev-actions">
      <button type="button" className="ev-main" onClick={()=>save(true)}>Save draft and close</button>
      <button type="button" onClick={()=>setLeaving(false)}>Keep editing</button>
      <button type="button" className="ev-text" onClick={close}>Discard unsaved changes</button>
    </div> : stage==="Details" ? <>
      <label className="ev-box">Title<input required maxLength={200} value={event.title} placeholder="Event title"
        onChange={e=>change({title:e.target.value})}/></label>
      <label className="ev-box">Description<textarea required rows={2} maxLength={5000} value={event.description}
        placeholder="What should people expect?" onChange={e=>change({description:e.target.value})}/></label>
      <label className="ev-box">Venue<input required maxLength={200} value={event.venueName}
        placeholder="Venue name" onChange={e=>change({venueName:e.target.value})}/></label>
      <label className="ev-box">Room<input maxLength={120} value={event.roomName}
        placeholder="Optional room or stage" onChange={e=>change({roomName:e.target.value})}/></label>
      <details><summary>Flyer and venue details</summary>
        <div className="ev-extra">
          {flyer}
          <label className="ev-box">Street address<input maxLength={200} value={event.address}
            placeholder="Public street address" onChange={e=>change({address:e.target.value})}/></label>
          <label className="ev-box">Neighborhood<input maxLength={80} value={event.neighborhood}
            onChange={e=>change({neighborhood:e.target.value})}/></label>
          <label className="ev-box">Organization<input maxLength={120} value={draft.submitterOrg}
            onChange={e=>organization(e.target.value)}/></label>
        </div>
      </details>
    </> : stage==="Time" ? <>
      <label className="ev-box">Starts<input required type="datetime-local" value={event.dateStart}
        onChange={e=>change(moveEventStart(event,e.target.value))}/></label>
      <label className="ev-box">Ends<input required type="datetime-local" value={event.dateEnd}
        onChange={e=>change({dateEnd:e.target.value})}/></label>
      <label className="ev-box">Admission<select value={event.admission} onChange={e=>change({admission:e.target.value})}>
        {ADMISSION_OPTIONS.map(o=><option key={o.value} value={o.value}>{o.value==="TICKETED" ? "Ticket required":o.label}</option>)}
      </select></label>
      <label className="ev-box">Age<select data-event-age value={event.ageRequirement} onChange={e=>change({ageRequirement:e.target.value})}>
        <option value="UNVERIFIED">Not confirmed</option><option value="ALL_AGES">All ages</option>
        <option value="18_PLUS">18+</option><option value="21_PLUS">21+</option>
      </select></label>
      {admissionRequiresTicketUrl(event.admission) &&
        <label className="ev-box">Ticket link<input type="url" required
          placeholder="https://" value={event.ticketUrl} onChange={e=>change({ticketUrl:e.target.value})}/></label>}
      <details open={event.entryGuide.showOnZayDark || undefined}><summary>Categories and entry details</summary>
        <div className="ev-extra">
          {!admissionRequiresTicketUrl(event.admission) &&
            <label className="ev-box">Optional link<input type="url" placeholder="https://" value={event.ticketUrl}
              onChange={e=>change({ticketUrl:e.target.value})}/></label>}
          <div className="ev-chips submit-choice-group" role="group" aria-label="Categories">
            {SUBMIT_EVENT_TYPE_OPTIONS.map(({label})=><button key={label} type="button" aria-pressed={choices.includes(label)}
              onClick={()=>toggle(label)}>{label}</button>)}
          </div>
          <div className="ev-chips">
            <button type="button" aria-pressed={event.isHouseParty} onClick={()=>change({isHouseParty:!event.isHouseParty})}>House party</button>
            <button type="button" aria-pressed={event.isSexPositive} onClick={()=>change({isSexPositive:!event.isSexPositive})}>Sex positive</button>
            <button type="button" aria-pressed={event.nudityOk} onClick={()=>change({nudityOk:!event.nudityOk})}>Nudity OK</button>
          </div>
          {event.isHouseParty && <p>This listing is public. Only post a house party open to the community.</p>}
          <EntryGuideFields value={event.entryGuide} collapseDetails onChange={entryGuide=>change({entryGuide})}/>
        </div>
      </details>
    </> : <Review draft={draft}/>}
    {(issue || error) && <p role="alert">{issue || error}</p>}
    {message && <p role="status">{message}</p>}
    {!leaving && <div className="ev-actions">
      <button type="submit" disabled={busy} className="ev-main" data-testid={stage==="Review" ? "submit-button":undefined}>
        {sending ? "Submitting…" : uploading ? "Reading flyer…" : ["Continue","Review event","Submit for review"][step]}</button>
      <button type="button" disabled={busy} onClick={()=>step>0 ? move(stages[step-1]) : requestClose()}>
        {["Back to Eventz","Back to details","Edit event"][step]}</button>
      <button type="button" disabled={busy} className="ev-text" onClick={()=>save(false)}>Save draft in this tab</button>
    </div>}
  </form>;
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
    for (const path of ["/api/events/mine/submitted","/api/admin/queue","/api/admin/submissions"]) void cache.invalidateQueries({queryKey:[path]});
    requestAnimationFrame(() => {
      root.current?.closest(".b-builder__body")?.scrollTo(0,0);
      root.current?.focus({preventScroll:true});
    });
  }
  return <div className="eb" ref={root} tabIndex={-1}>
    {draft && !resume ? <div className="ev-publish">
      <h2>Continue your draft?</h2>
      <p>{draft.event.title || "Untitled event"}</p>
      <button className="ev-text" type="button" onClick={() => setResume(true)}>Continue saved draft</button>
      <button className="ev-text" type="button" onClick={clear}>Discard draft and start fresh</button>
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
