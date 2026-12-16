import { fullMapHref } from "@/components/demo-b/fullMap";
import { useContext } from "react";
import { RidezMapSelection } from "./sharedMapWorld";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/queryClient";
import { ArrowUpRight, Car, ChevronLeft, ChevronRight, House, MapPin } from "lucide-react";
import { Link, useLocation } from "wouter";
import { RidezPage, type RideChoice } from "@/components/map-drawers/RidezPages";

type Waypoint = {
  id: number; title: string; eventId: number; lat: number | null; lng: number | null;
  leaveBy: number | null; remaining: number; kind: "carpool" | "home" | "afterz";
};
const waypoints = "/api/night/ride-waypoints";
const time = new Intl.DateTimeFormat("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" });

// The ride board owns polling and permissions. Share its account-scoped result,
// and map only the public event. A pickup or private destination never enters a URL.
function RideVenues() {
  "use memo";
  const { user } = useAuth();
  const offers = useQuery<Waypoint[]>({
    queryKey: [waypoints, user?.id], enabled: !!user, gcTime: 0, staleTime: 15_000,
    queryFn: () => apiRequest("GET", waypoints).then(r => r.json()),
  });
  if (!user || !offers.isSuccess) return null;
  const mapped = offers.data.filter(o => o.remaining > 0 && Number.isSafeInteger(o.eventId) && o.eventId > 0 &&
    Number.isFinite(o.lat) && Number.isFinite(o.lng)).slice(0, 12);
  if (!mapped.length) return null;
  return <section className="bn-list" aria-label="Map a ride">
    <h3>Map a ride</h3>
    <div className="bn-rail">
      {mapped.map(o => <Link key={o.id} href={fullMapHref("ridez", "/placez/map?mode=mapz&event=" + o.eventId)}>
        <small>{o.kind === "carpool" ? "Going" : "Departing"} · {o.remaining} {o.remaining === 1 ? "seat" : "seats"}</small>
        <strong>{o.title}</strong>
        {o.leaveBy != null && Number.isFinite(o.leaveBy) && <small>Leave by {time.format(o.leaveBy)} PT</small>}
        <span><MapPin aria-hidden size={16}/> Event map</span>
      </Link>)}
    </div>
  </section>;
}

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
    <RideVenues />
  </>;
}

export default function NightRidez() {
  "use memo";
  const [path] = useLocation();
  const selected = useContext(RidezMapSelection);
  return <>
    <RidezPage launcher={RideLaunch} selection={selected ? { ...selected.selection, kind:"carpool" } : undefined} onSelectionClose={selected?.onClose}/>
    {!["/map","/placez/map"].includes(path) && <Link className="bn-row" href={fullMapHref("ridez")}>
      <MapPin aria-hidden />Open Ridez on the map<ArrowUpRight aria-hidden />
    </Link>}
  </>;
}
