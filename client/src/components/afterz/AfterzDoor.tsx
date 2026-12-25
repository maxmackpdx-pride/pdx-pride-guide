import { findLocationArea, locationAreas } from "@shared/locationDisclosure";
import { useState } from "react";
import type { AfterzDoor } from "@shared/afterzPlans";
import { afterzClosesAt } from "@shared/afterzWindow";
import { capHint, placeMax, placeTypes, validArrivalWindow, type PlaceType } from "@shared/partyDoor";
import { parsePacificDateTime } from "@shared/missedConnections";
import { X } from "lucide-react";
import { houseRuleTools, ruleLength, tagLimit } from "./hostSettings";
import "./host-catalog.css";

const localTime = new Intl.DateTimeFormat("en-US", {
  weekday:"short",hour:"numeric",minute:"2-digit",timeZone:"America/Los_Angeles",
});
const format = (t:number) => localTime.format(t);
type DoorFields = {
  placeType: PlaceType;
  neighborhood?: string;
  whoFor?: string;
  houseRules?: string;
  instructions?: string;
  startsAt?: number;
  arriveFrom?: number;
  arriveBy?: number;
  entryCutoff?: number;
  endsAt?: number;
};

export function previewDoor(options: DoorFields, event?: { startsAt?: number; endsAt?: number }) {
  const now = Date.now();
  const startsAt = options.startsAt ?? Math.max(now,event?.endsAt ?? now);
  const latest = afterzClosesAt(event?.endsAt ?? startsAt);
  const endsAt = options.endsAt ?? latest;
  const arriveBy = options.arriveBy ?? options.entryCutoff ?? endsAt;
  const door = {
    placeType: options.placeType, neighborhood: findLocationArea(options.neighborhood)?.label ?? "",
    whoFor: options.whoFor?.trim() ?? "", startsAt, endsAt,
    arriveFrom: options.arriveFrom ?? startsAt, arriveBy, entryCutoff: options.entryCutoff ?? null,
  };
  return startsAt >= (event?.startsAt ?? now-60000) && arriveBy>now && endsAt<=latest && validArrivalWindow(door)
    ? door : undefined;
}

export function DoorSummary({ door }: {door: AfterzDoor}) {
  return <span className="az-door-summary">
    <strong>{door.placeType[0].toUpperCase()+door.placeType.slice(1)}{door.neighborhood && " · "+door.neighborhood}</strong>
    <span>Starts {format(door.startsAt)} PT</span>
    <span>Arrive {format(door.arriveFrom)} to {format(door.arriveBy)} PT</span>
    {door.entryCutoff && <strong>No more entry after {format(door.entryCutoff)} PT</strong>}
    {door.whoFor && <span>{door.whoFor}</span>}
  </span>;
}

function wallTime(time: number | undefined) {
  if (!time || !Number.isFinite(time)) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit",
    hourCycle:"h23",hour:"2-digit",minute:"2-digit",
  }).formatToParts(time);
  const value = (name:string) => parts.find(p=>p.type===name)?.value;
  return `${value("year")}-${value("month")}-${value("day")}T${value("hour")}:${value("minute")}`;
}

const timeFields = [
  ["startsAt","Starts"],["endsAt","Ends"],["arriveFrom","Arrive from"],
  ["arriveBy","Arrive by"],["entryCutoff","No more entry after (optional)"],
] as const;

export type { DoorFields };

function RuleTools({ value, change }: { value: string; change: (rules: string) => void }) {
  const [tag, setTag] = useState("");
  const rules = houseRuleTools(value);
  const candidate = rules.addTag(tag);
  const add = () => {
    if (candidate === null) return;
    change(candidate);
    setTag("");
  };
  return <fieldset className="az-rules">
    <legend>At this gathering</legend>
    {rules.controls.map(({label, checked, specified, next}) => (
      <button key={label} type="button" role="switch" aria-label={label} aria-checked={checked}
        disabled={next.length > ruleLength} onClick={() => change(next)}>
        {label}<span>{checked ? "Yes" : specified ? "No" : "Not set"}</span>
      </button>
    ))}
    <strong>{rules.tags.length} of {tagLimit} custom tags</strong>
    {!!rules.tags.length && <div className="az-custom-tags">
      {rules.tags.map((item,i) => <button type="button" key={i} aria-label={"Remove " + item.slice(2)}
        onClick={() => change(rules.removeTag(item))}>{item.slice(2)} <X size={16} aria-hidden /></button>)}
    </div>}
    {rules.tags.length < tagLimit && <div className="az-new-tag">
      <input aria-label="Custom house rule" value={tag} placeholder="No photos" maxLength={40}
        onChange={e => setTag(e.target.value)}
        onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
      <button type="button" disabled={candidate === null} onClick={add}>Add tag</button>
    </div>}
    <small>Guests agree to the rules below before they request a spot.</small>
  </fieldset>;
}

export function DoorFieldsEditor({options, patch, event}: {
  options: DoorFields & {capacity:number};
  patch: (value:Partial<DoorFields & {capacity:number}>)=>void;
  event?: { startsAt?: number; endsAt?: number };
}) {
  const [invalid,setInvalid] = useState("");
  const preview = previewDoor(options,event);
  const hint = capHint(options.placeType,options.capacity);
  return <>
    <label>Place type
      <select value={options.placeType} onChange={e=>patch({placeType:e.target.value as PlaceType})}>
        {placeTypes.map(type=><option key={type} value={type}>{type[0].toUpperCase()+type.slice(1)}</option>)}
      </select>
    </label>
    <label>Max Spots
      <input type="number" inputMode="numeric" min={1} max={placeMax(options.placeType)} required
        value={options.capacity||""} onChange={e=>patch({capacity:Number(e.target.value)})}/>
    </label>
    <small>Up to {placeMax(options.placeType)} guests. Everyone else goes on your private waitlist.</small>
    {options.capacity > placeMax(options.placeType) && <p role="alert">Lower the guest limit or choose another place type.</p>}
    {hint && <p role="status">{hint}</p>}
    <label>Neighborhood
      <select aria-label="Neighborhood" value={findLocationArea(options.neighborhood)?.label ?? ""} onChange={e=>patch({neighborhood:e.target.value})}>
        <option value="">Location withheld</option>
        {locationAreas.map(area => <option key={area.id}>{area.label}</option>)}
      </select>
    </label>
    <label>Who it’s for
      <input maxLength={140} placeholder="Friends, first-timers, night owls…"
        value={options.whoFor??""} onChange={e=>patch({whoFor:e.target.value})}/>
    </label>
    <details className="az-host-door" open={invalid ? true : undefined}>
      <summary>Arrival window &amp; last entry</summary>
      <small>Pacific time. Leave blank to start {event ? "at the end of the event" : "now"} and close at 6 AM. Arrival times are flexible unless you set a cutoff.</small>
      {timeFields.map(([key,label])=><label key={key}>{label}
        <input type="datetime-local" value={wallTime(options[key])}
          onChange={e=>{
            const time=e.target.value ? parsePacificDateTime(e.target.value) : undefined;
            setInvalid(time===null ? "That Pacific time doesn’t exist. Pick a different time." : "");
            patch({[key]:time??undefined});
          }}/>
      </label>)}
      {invalid && <p role="alert">{invalid}</p>}
    </details>
    {preview ? <DoorSummary door={preview}/> : <p role="alert">Check your Pacific times. Arrive after the start and before the cutoff. Finish by 6 AM.</p>}
    <RuleTools value={options.houseRules ?? ""} change={houseRules => patch({houseRules})} />
    <label>House rules
      <textarea maxLength={ruleLength} rows={3} placeholder="Write any other house rules here"
        value={options.houseRules??""} onChange={e=>patch({houseRules:e.target.value})}/>
    </label>
    <label>Door instructions
      <textarea maxLength={500} rows={2} placeholder="Shown with the address to confirmed guests"
        value={options.instructions??""} onChange={e=>patch({instructions:e.target.value})}/>
    </label>
  </>;
}

export function EditCapacity({capacity,placeType,working,save}:{
  capacity:number;placeType:PlaceType;working:boolean;save:(next:number)=>void;
}) {
  const [next,setNext]=useState(capacity);
  const hint=capHint(placeType,next);
  return <form onSubmit={e=>{e.preventDefault();save(next);}}>
    <label>Max Spots
      <input name="capacity" type="number" required min={1} max={placeMax(placeType)}
        value={next||""} onChange={e=>setNext(Number(e.target.value))}/>
    </label>
    {hint && <p role="status">{hint}</p>}
    <button disabled={working}>Update room</button>
  </form>;
}
