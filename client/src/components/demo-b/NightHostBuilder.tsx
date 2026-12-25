import { useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { VipSummary } from "@/components/afterz/VipOptions";
import { previewDoor } from "@/components/afterz/AfterzDoor";
import { PlanChips } from "@/components/afterz/AfterzPlan";
import { base } from "@/components/afterz/AfterzInvitations";
import NightOptions, { defaultOptions, useEligibleAfterzEvents, type EligibleAfterzEvent } from "@/components/afterz/NightOptions";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import type { PlaceType } from "@shared/partyDoor";
import type { ReusableSettings } from "@/components/afterz/hostSettings";

type Props = {
  start: "now" | "later" | EligibleAfterzEvent;
  placeType: PlaceType;
  draft: ReusableSettings | null;
  back: () => void;
  open: (id: string) => void;
};

// The production service supports private links and event-linked gatherings.
// The room owns location sharing and guest approval. Neither belongs in the invite.
export default function NightHostBuilder({ start, back, open, placeType, draft }: Props) {
  "use memo";
  const events = useEligibleAfterzEvents();
  const cache = useQueryClient();
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState<"event" | "details" | "review">(start === "later" ? "event" : "details");
  const [title, setTitle] = useState("");
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState<typeof defaultOptions>(() => ({
    ...defaultOptions, placeType, ...draft,
    ...(typeof start === "object" && { eventId: start.id, occurrence: start.date }),
  }));
  const [uploading, setUploading] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const event = events.data?.find(item => item.id === options.eventId && item.date === options.occurrence);
  const unavailable = !!options.eventId && (!event || events.isError);
  const preview = previewDoor(options,event);
  const matches = events.data?.filter(item => (item.title + " " + item.date).toLowerCase().includes(search.trim().toLowerCase()));

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest(".mobile-home__body")?.scrollTo(0, 0);
  }, [step]);

  const create = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", base, {
        ...options, title: title.trim(), requestId, confirmed18: confirmed,
      });
      const result = await response.json() as { id: string };
      if (!result.id) throw Error("Couldn’t confirm your gathering. Retry to check.");
      return result.id;
    },
    onSuccess: id => {
      for (const key of [base, "/api/afterz/nights", "/api/afterz/discovery", "/api/afterz/board"]) {
        void cache.invalidateQueries({ queryKey: [key] });
      }
      open(id);
    },
    onError: () => { if (options.eventId) void events.refetch(); },
    retry: false, gcTime: 0,
  });
  function link(item?: EligibleAfterzEvent) {
    setOptions({ ...options, eventId: item?.id, occurrence: item?.date });
    setStep("details");
  }
  function previous() {
    if (step === "review") { setConfirmed(false); create.reset(); setStep("details"); }
    else if (step === "event" && (start === "now" || options.eventId)) setStep("details");
    else back();
  }
  return <div className="bn-host az-catalog">
    <div className="bn-plan">
      <button className="bn-btn" type="button" aria-label="Back" disabled={uploading || create.isPending} onClick={previous}><ChevronLeft aria-hidden /></button>
      <div>
        <div className="az-kicker">Host / {options.placeType} / {options.eventId ? "Event" : "Private"}</div>
        <h2 tabIndex={-1} ref={heading}>{step === "event" ? "Host after an event" : step === "review" ? "Review invite" : draft ? "New gathering" : "Host a gathering"}</h2>
      </div>
    </div>
    {step === "event" ? <>
      <label>Find an event<input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Event name or date" autoComplete="off"/></label>
      <p>Pick an event within three days. Discovery stays open until 30 minutes after it ends.</p>
      <button type="button" className="bn-btn" onClick={() => link()}>Use a private link instead</button>
      {events.isError ? <button type="button" className="bn-btn" onClick={() => void events.refetch()}>Retry events</button>
        : events.isPending ? <p role="status">Finding events…</p>
        : !matches?.length ? <p role="status">{search.trim() ? "No match. Try another name or date." : "No eligible events right now."}</p>
        : matches.map(item => <button type="button" className="bn-row" key={item.id + "|" + item.date} onClick={() => link(item)}>
          <span>{item.title}<small>{item.date}</small></span><ChevronRight aria-hidden />
        </button>)}
    </> : <>
      {unavailable && <p role="alert">We couldn’t verify this event. Pick another event or switch to a private link.</p>}
      {draft && step === "details" && <section className="az-account">
        <h3>Rules and limits copied</h3>
        <p>Check your guest limit and last entry. This draft starts without an address, guest list or prior access.</p>
      </section>}
      {step === "details" ? <form className="afterz-drawer" onSubmit={e => {
        e.preventDefault();
        if (title.trim() && !uploading && !unavailable && preview) setStep("review");
      }}>
        <label>Gathering title<input value={title} placeholder="Name your Afterz" autoComplete="off" maxLength={80} required onChange={e => setTitle(e.target.value)} /></label>
        <small>Guests can see your name and title. Keep the address private.</small>
        <button className="bn-row" type="button" disabled={uploading} onClick={() => setStep("event")}>
          <span>{options.eventId ? "Change event" : "Link an event"}<small>{event ? event.date : options.eventId ? "Unavailable" : "Private invite link only"}</small></span><ChevronRight aria-hidden />
        </button>
        {!options.eventId && <p>Private invites close by 6 AM Pacific.</p>}
        <NightOptions privateOnly={!options.eventId} scopedTitle={event?.title ?? "your selected event"} options={options} onChange={setOptions} onUploading={setUploading} />
        <button className="bn-btn bn-primary" disabled={uploading || unavailable || !title.trim() || !preview}>{uploading ? "Uploading…" : "Review invite"}</button>
      </form> : <form onSubmit={e => {
        e.preventDefault();
        if (confirmed && !create.isPending && !unavailable) create.mutate();
      }}>
        <section className="az-review-header">
          <div className="az-kicker">{options.eventId ? "After an event" : "Private link"} · 18+</div>
          <h2>{title.trim()}</h2>
          {event && <p>{event.title} · {event.date}</p>}
          {preview && <p>Ends {new Date(preview.endsAt).toLocaleString("en-US",{timeZone:"America/Los_Angeles",weekday:"short",hour:"numeric",minute:"2-digit"})} PT</p>}
        </section>
        <PlanChips plan={{...options,door:preview}}/>
        {options.houseRules?.trim() && <section className="az-account"><h3>House rules</h3><p>{options.houseRules}</p></section>}
        {options.instructions?.trim() && <p>Confirmed guests only · {options.instructions}</p>}
        <p>Max Spots · {options.capacity} · Automatic waitlist
          {(options.sexPositive || options.theme === "sex party") && " · Sex positive"}{options.nudityOk && " · Nudity OK"}</p>
        {options.eventId && <>
          {options.poster && <img className="afterz-room-poster" src={options.poster} alt="Invite card preview" />}
          <p>{options.vibe === "party" ? "The party continues" : options.vibe === "chill" ? "Chill / relax" : "Hang out"}
            {(options.sexPositive || options.theme === "sex party" || options.glow) && " · Waypoint glow"}</p>
          <p>Eligible event guests can discover your invite.</p>
        </>}
        <VipSummary/>
        <p>Save the address in the room after you create it. Approved guests who confirm attendance can see it starting 24 hours before the night.</p>
        <label><input type="checkbox" required checked={confirmed} disabled={create.isPending} onChange={e => setConfirmed(e.target.checked)} />I’m 18 or older.</label>
        {create.isError && <p role="alert">{parseApiError(create.error, "Couldn’t create your room. Try again.")}</p>}
        <button className="bn-btn bn-primary" disabled={!confirmed || unavailable || create.isPending}>{create.isPending ? "Creating…" : "Create Afterz & invite"}</button>
      </form>}
    </>}
  </div>;
}
