import { ArrowUpRight, Car, ChevronLeft, ChevronRight, House, MapPin } from "lucide-react";
import { Link } from "wouter";
import { RidezPage, type RideChoice } from "@/components/map-drawers/RidezPages";

// Demo B's two launch panels drive the same destination/event planner as the map.
const modes = [
  { intent: "need", label: "I need a ride", Icon: MapPin },
  { intent: "offer", label: "I’m offering a ride", Icon: Car },
] as const;
function RideLaunch({ choice, choose }: { choice: RideChoice | null; choose: (next: RideChoice | null) => void }) {
  "use memo";
  if (choice) {
    const label = choice.home ? "Ride home" : choice.intent === "need" ? "Get a ride" : "Give a ride";
    const scope = choice.scope ?? "events";
    return <>
      <div className="bn-plan">
        <button type="button" onClick={() => choose(null)} aria-label="Change ride type"><ChevronLeft aria-hidden /></button>
        <h2>{label}</h2>
        {!choice.home && <div className="bn-when" role="group" aria-label="Departure">
          {(["now","later"] as const).map(timing => <button type="button" key={timing}
            aria-pressed={choice.timing === timing}
            onClick={() => choose({ ...choice, timing, scope: timing === "later" && scope === "nearby" ? "events" : scope })}>
            {timing === "now" ? "Now" : "Later"}
          </button>)}
        </div>}
      </div>
      {choice.home ? <p>Choose the event you’re leaving. You need to be checked in there for ride matching.</p> : <>
        <nav className="bn-tabs" aria-label="Ride destination">
          {(["events","outzide","nearby"] as const).map(value => value === "nearby" && choice.timing !== "now" ? null :
            <button type="button" key={value} aria-pressed={scope === value} onClick={() => choose({...choice, scope: value})}>
              {value === "events" ? "Events" : value === "nearby" ? "Nearby" : "Outzide"}
            </button>)}
        </nav>
        {scope !== "nearby" && <p>{scope === "outzide" ? "Ride posts appear on the public destination wall." :
          choice.intent === "offer" ? "Pick an event to set your departure area, seats and meeting spot." : "Pick an event to look for seats or request a ride."}</p>}
      </>}
      <small>Meet in public. Share exact pickup details privately after matching.</small>
    </>;
  }
  return <>
    <div className="bn-modes">
      {modes.map(({intent, label, Icon}) => (
        <section className="bn-mode" key={intent} aria-label={label}>
          <h2><Icon aria-hidden />{label}</h2>
          <div>
            {(["now", "later"] as const).map(timing =>
              <button type="button" key={timing} aria-label={label + " " + timing} onClick={() => choose({ intent, timing, scope: "events" })}>
                {timing === "now" ? "Now" : "Later"}
              </button>)}
          </div>
        </section>
      ))}
    </div>
    <button className="bn-home" type="button" onClick={() => choose({intent: "need", timing: "now", home: true, scope: "events"})}>
      <House aria-hidden />Ride home<ChevronRight aria-hidden />
    </button>
  </>;
}

export default function NightRidez() {
  "use memo";
  return <>
    <RidezPage launcher={RideLaunch}/>
    <Link className="bn-row" href="/placez/map?mode=mapz&drawer=ridez">
      <MapPin aria-hidden />Open Ridez on the map<ArrowUpRight aria-hidden />
    </Link>
  </>;
}
