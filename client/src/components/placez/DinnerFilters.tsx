import {useId, useLayoutEffect, useRef, useState} from "react";
import {ChevronLeft, MapPin, SlidersHorizontal, Utensils, X} from "lucide-react";
import {pacificTodayDate} from "@shared/missedConnections";
import type {Listing} from "./discoveryListing";
import {defaultDinner, dinnerAnchor, dinnerArea, dinnerInstant, dinnerTime, filterDinner, type Dinner} from "./dinner";
import "./DinnerFilters.css";

type Props = {
  items: Listing[];
  candidates: Listing[];
  value: Dinner | null;
  onChange: (value: Dinner | null) => void;
  clock: number;
  loading: boolean;
  failed: boolean;
  retry: () => void;
};

export default function DinnerFilters({items, candidates, value, onChange, clock, loading, failed, retry}: Props) {
  const [draft, setDraft] = useState<Dinner | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = useId();
  const opened = !!draft;
  useLayoutEffect(() => {
    if (opened) heading.current?.focus();
  }, [opened]);

  const close = () => {
    setDraft(null);
    requestAnimationFrame(() => trigger.current?.focus({preventScroll: true}));
  };
  const clear = () => {
    onChange(null);
    close();
  };
  if (!draft) return <div className="pzr-dinner" data-placez="U3">
    {value && <div className="pzd-heading">
      <h2>{value.anchorId === null ? "Dinner nearby" : "Dinner " + dinnerArea(value, items)}</h2>
      <span>{dinnerTime(value).replace(" · ", " / ")}</span>
    </div>}
    <button type="button" aria-label="Dinner filters" aria-expanded="false" ref={trigger}
      onClick={() => setDraft(value ?? defaultDinner(clock))}>
      {value ? <SlidersHorizontal size={20}/> : <><Utensils size={16}/>Dinner filters</>}
    </button>
    {value && <button type="button" aria-label="Clear dinner filters" onClick={clear}><X size={20}/></button>}
  </div>;

  const anchors = items.filter(dinnerAnchor).sort((a,b) => a.place.name.localeCompare(b.place.name));
  const missing = draft.anchorId !== null && !anchors.some(item => item.place.id === draft.anchorId);
  const at = dinnerInstant(draft.when);
  const problem = at === null ? "Choose a valid Pacific date and time."
    : at + 60_000 <= clock ? "Choose a time that hasn’t passed."
    : missing ? "That place is no longer available. Choose a different area." : null;
  const count = loading || failed || problem ? 0 : filterDinner(candidates, items, draft).length;
  return <form className="pzr-dinner pzd-panel" data-placez="U70" aria-labelledby={title} onSubmit={e => {
    e.preventDefault();
    if (!count) return;
    onChange(draft);
    close();
  }} onKeyDown={e => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
  }}>
    <div className="pzd-top">
      <button type="button" onClick={close} aria-label="Close dinner filters"><ChevronLeft size={20}/></button>
      <div className="pzd-heading">
        <span>Placez / Discover</span>
        <h2 id={title} ref={heading} tabIndex={-1}>Dinner filters</h2>
      </div>
    </div>
    <label>When <small>Pacific time</small>
      <input type="datetime-local" required aria-label="Dinner time" min={pacificTodayDate(clock) + "T00:00"}
        value={draft.when} onChange={e => setDraft({...draft, when:e.target.value})}/>
    </label>
    <div role="group" aria-label="Table for">
      <h3>Table for</h3>
      <div className="pzd-party">
        {([1,2,3,4,5] as const).map(party => <button type="button" key={party} aria-pressed={draft.party===party}
          onClick={() => setDraft({...draft, party})}>{party===5 ? "5+" : party}</button>)}
      </div>
    </div>
    <div className="pzd-area">
      <MapPin size={20} aria-hidden="true"/>
      <label>Near
        <select aria-label="Near" value={draft.anchorId ?? ""} onChange={e =>
          setDraft({...draft, anchorId: e.target.value ? Number(e.target.value) : null})}>
          <option value="">Current area</option>
          {missing && <option disabled value={draft.anchorId!}>Place unavailable</option>}
          {anchors.map(({place}) => <option value={place.id} key={place.id}>{place.name}</option>)}
        </select>
      </label>
      {draft.anchorId !== null && <label>Within
        <select aria-label="Within" value={draft.radius} onChange={e => setDraft({...draft, radius:Number(e.target.value)})}>
          {[0.5,1,2,5].map(n => <option key={n} value={n}>{n} {n === 1 ? "mile" : "miles"}</option>)}
        </select>
      </label>}
    </div>
    <div aria-live="polite" className="pzd-results">
      {loading ? <p>Counting results…</p> : failed ? <>
        <p role="alert">Places couldn’t load.</p>
        <button type="button" className="pzd-apply" onClick={retry}>Try again</button>
      </> : problem ? <p>{problem}</p> : !count ?
        <p>No matching places with posted hours. Try another time or area.</p> : <>
          <p>Based on posted hours. Check with the venue for seating.</p>
          <button type="submit" className="pzd-apply">Show {count} {count===1 ? "place" : "places"}</button>
        </>}
    </div>
    <button type="button" onClick={clear}>Clear filters</button>
  </form>;
}
