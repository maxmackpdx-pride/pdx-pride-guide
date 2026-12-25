import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, MapPin, UsersRound, Utensils } from "lucide-react";
import type { FriendPlan } from "@shared/friendPlans";
import { pacificTodayDate } from "@shared/missedConnections";
import { DinnerDelivery, dinnerRevision, tableSize, useDinnerAction } from "@/components/plans/PlanDinner";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import type { Business } from "@/pages/Directory";
import { dinnerAnchor, dinnerDistance, dinnerInstant, filterDinner, type Dinner } from "./dinner";
import { PlaceArt, publicWebsite } from "./DiscoveryPlace";
import { defaultFilters, discoveryListing, matchingListings, visiblePlace, type Listing } from "./discoveryListing";
import { pacificTime, searchable } from "./placezDiscovery";
import { usePlacezClock } from "./usePlacezClock";

const timeZone = "America/Los_Angeles";
const local = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const date = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", month: "short", day: "numeric" });
const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
const sizes = [1, 2, 3, 4, 5] as const;
const sizeFor = (n: number) => sizes.find(size => size === n) ?? (n > 4 ? 5 : 1);
const hoursFor = (item: Listing) => item.place.hours || item.locations[0]?.hours;

function DinnerArt({ item, detail = false }: { item: Listing; detail?: boolean }) {
  return <span className={detail ? "fp-dinner-art" : "fp-dinner-thumb"} aria-hidden>
    <PlaceArt item={item} detail={detail} />
    <Utensils size={detail ? 40 : 24} />
  </span>;
}

type Props = { plan: FriendPlan; onBack: () => void };

// A focused Placez view inside the same plan. Keep personal saves, votes and
// travel choices out of the dinner request, including on a notification retry.
export default function PlanDinnerPicker({ plan, onBack }: Props) {
  const [initial] = useState(() => ({
    revision: dinnerRevision(plan), dinner: plan.dinner, date: pacificTodayDate(plan.startsAt),
  }));
  const [hour, setHour] = useState(() => local.format(initial.dinner?.startsAt ?? plan.startsAt));
  const [party, setParty] = useState(() => sizeFor(initial.dinner?.partySize ??
    new Set([plan.creator.id, ...plan.members.filter(m => m.status !== "declined").map(m => m.id)]).size));
  const [query, setQuery] = useState("");
  const [near, setNear] = useState(true);
  const [limit, setLimit] = useState(8);
  const [selected, select] = useState<number>();
  const title = useRef<HTMLHeadingElement>(null);
  const optionId = useId();
  const now = usePlacezClock();
  const save = useDinnerAction(plan);
  const directory = useQuery<Business[]>({
    queryKey: ["/api/directory", "browse", plan.creator.id],
    queryFn: async () => {
      const rows = await (await apiRequest("GET", "/api/directory")).json();
      if (!Array.isArray(rows)) throw Error("Directory unavailable");
      return rows.filter(visiblePlace);
    },
    retry: false, refetchOnMount: "always", enabled: !save.isSuccess,
  });
  const when = initial.date + "T" + hour;
  const at = dinnerInstant(when);
  const valid = at !== null && at > now;
  const items = useMemo(() => {
    const slot = pacificTime(at ?? plan.startsAt);
    return (directory.data ?? []).filter(visiblePlace).map(row => discoveryListing(row, slot));
  }, [directory.data, at, plan.startsAt]);
  const show = plan.poll?.choices.find(c => c.eventId === plan.poll?.pick)?.show;
  const anchors = show?.venue ? items.filter(item => searchable(item.place.name) === searchable(show.venue)
    && dinnerAnchor(item)) : [];
  const anchor = anchors.length === 1 ? anchors[0].place : null;
  const filters: Dinner = { when, party, anchorId: near && anchor ? anchor.id : null, radius: 1 };
  const candidates = matchingListings(items, { ...defaultFilters, query }).filter(item => item.locations.length <= 1);
  const options = valid ? filterDinner(candidates, items, filters) : [];
  const chosen = options.find(item => item.place.id === selected);
  const unchanged = initial.dinner && initial.dinner.placeId === selected &&
    initial.dinner.startsAt === at && initial.dinner.partySize === party;
  const stale = dinnerRevision(plan) !== initial.revision;
  const website = chosen && publicWebsite(chosen.place.website);
  const saved = plan.dinner;
  const changing = !!initial.dinner;
  const summary = (at === null ? "Choose a time" : time.format(at)) + " · Table for " + tableSize(party);
  const back = <button type="button" onClick={onBack} disabled={save.isPending}>Back to plan</button>;
  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.closest("dialog")?.scrollTo(0, 0);
  }, [selected, save.isSuccess]);

  if (save.isSuccess) {
    const current = saved && saved.placeId === selected && saved.startsAt === at && saved.partySize === party;
    return <section className="fp-stack fp-dinner" data-plan="W516">
      <p className="fp-k">Hub / {plan.name}</p>
      <h2 ref={title} tabIndex={-1}>{current ? saved.name : "Check your plan"}</h2>
      {current ? <>
        <p role="status" className="fp-dinner-added"><Check size={20} aria-hidden />
          {changing ? "Dinner updated" : "Added"} · {summary}</p>
        <p>Everyone in the plan can see this dinner. Confirm your table with the restaurant.</p>
        <p>Recheck your departure time. Everyone keeps their own travel choices.</p>
        <DinnerDelivery plan={plan} pending={save.data.deliveryPending} />
      </> : <p role="status">Dinner changed. Check the latest stop in your plan.</p>}
      {back}
    </section>;
  }

  const error = directory.isError ? <div className="fp-stack">
    <p role="alert">Placez couldn’t load. Your time and party size are still here.</p>
    <button type="button" onClick={() => void directory.refetch()}>Try again</button>
  </div> : null;

  if (selected !== undefined) return <section className="fp-stack fp-dinner" data-plan={changing ? "W076" : "W075"}>
    <p className="fp-k">Placez / {plan.name}</p>
    <h2 ref={title} tabIndex={-1}>{chosen?.place.name ?? "Check dinner"}</h2>
    {stale ? <p role="alert">Dinner changed while you were looking. Check the latest stop in your plan.</p>
      : error || (!chosen ? <p role="alert">This place is unavailable at that time. Try another place or time.</p>
      : <>
        <DinnerArt item={chosen} detail />
        <div className="fp-dinner-visit">
          <h3>{summary}</h3>
          <p>{date.format(plan.startsAt)} · Pacific time</p>
          {chosen.place.address && <p>{chosen.place.address}</p>}
          <p>Posted hours · {hoursFor(chosen)}</p>
          {website && <a href={website} target="_blank" rel="noopener noreferrer">
            Restaurant website <ArrowUpRight size={16} aria-hidden /></a>}
        </div>
        <div className="fp-dinner-share" data-plan="W516">
          <UsersRound size={20} aria-hidden />
          <p>{changing ? "Only dinner changes. " : ""}Everyone in {plan.name} sees this stop.
            Your saved places stay private. Book directly with the restaurant.</p>
        </div>
        {save.isError && <p role="alert">{parseApiError(save.error, "Couldn’t save dinner. Try again.")}</p>}
        <button type="button" className="fp-cta" disabled={!!unchanged || save.isPending}
          onClick={() => save.mutate({ action: "dinner", placeId: chosen.place.id, startsAt: when,
            partySize: party, expectedRevision: initial.revision })}>
          {unchanged ? "Already in plan" : save.isPending ? "Saving…" : changing ? "Save to " + plan.name : "Add to plan"}
        </button>
      </>)}
    {!stale && <button type="button" disabled={save.isPending} onClick={() => { save.reset(); select(undefined); }}>
      <ChevronLeft size={16} aria-hidden />Back to results
    </button>}
    {back}
  </section>;

  return <section className="fp-stack fp-dinner" data-plan="W074">
    <div className="fp-dinner-top">
      <p className="fp-k">Placez / {plan.name}</p>
      <h2 ref={title} tabIndex={-1}>{changing ? "Change dinner" : "Pick dinner"}</h2>
      <p>{date.format(plan.startsAt)} · Pacific time</p>
    </div>
    <div className="fp-dinner-controls">
      <label>Dinner time<input type="time" value={hour} onChange={e => setHour(e.target.value)} /></label>
      <label>Table for<select aria-label="Party size" value={party} onChange={e => setParty(sizeFor(Number(e.target.value)))}>
        {sizes.map(n => <option key={n} value={n}>{tableSize(n)}</option>)}
      </select></label>
    </div>
    <input type="search" value={query} onChange={e => { setQuery(e.target.value); setLimit(8); }}
      aria-label="Search Placez" placeholder="Search Placez" maxLength={80} />
    {anchor && <button type="button" className="fp-dinner-near" aria-pressed={near} onClick={() => setNear(!near)}>
      <MapPin size={16} aria-hidden />Near {anchor.name} · 1 mi
    </button>}
    {stale ? <p role="alert">Dinner changed. Return to the plan to see the latest stop.</p>
      : !valid ? <p role="alert">Choose a valid time later than now on {date.format(plan.startsAt)}.</p>
      : directory.isPending ? <p role="status">Checking posted hours…</p>
      : error || (!options.length ? <p role="status">No matching places with posted hours then. Try another time or area.</p>
      : <div className="fp-dinner-list">
        <p>Open at {time.format(at)} by posted hours. Check seating directly.</p>
        {options.slice(0, limit).map(item => {
          const distance = dinnerDistance(item, items, filters);
          const id = optionId + "-" + item.place.id;
          return <button key={item.place.id} type="button" className="fp-dinner-option"
            aria-label={"View " + item.place.name} aria-describedby={id + "-area " + id + "-hours"}
            onClick={() => select(item.place.id)}>
            <DinnerArt item={item} />
            <span><strong>{item.place.name}</strong>
              <small id={id + "-area"}>{[distance, item.area].filter(Boolean).join(" · ")}</small>
              <small id={id + "-hours"}>{hoursFor(item)}</small></span>
            <ChevronRight size={18} aria-hidden />
          </button>;
        })}
        {options.length > limit && <button type="button" onClick={() => setLimit(limit + 8)}>More places</button>}
      </div>)}
    {back}
  </section>;
}
