import { useLayoutEffect, useRef, useState } from "react";
import { confirmSheet } from "@/components/ConfirmSheet";
import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { Link } from "wouter";
import { MeetingScheduler } from "@/components/ui/meeting-scheduler";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import {
  beachCheckinDateOptions, defaultDepartHour, formatBeachCheckinDateLabel, formatRiverBratsHour, formatRiverBratsWindow,
} from "@shared/riverBrats";
import { useBuilderClose } from "./builders";
import { Retry } from "./DiscoverCommon";
import { destination, useDestinations } from "./DiscoverOutzide";

type Spot = {id: string; name: string};
type Props = { onClose: () => void };
type Checkin = {
  id: number; isMine: boolean; isAnonymous: boolean; note?: string | null; arrivalHour: number; departHour: number;
};
const endpoint = "/api/outz/checkins";

function Trip({ spot, back, onClose }: Props & { spot: Spot; back: () => void }) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [allowed] = useState(() => beachCheckinDateOptions());
  const [dates, setDates] = useState([allowed[0]]);
  const [arrival, setArrival] = useState(10);
  const [departure, setDeparture] = useState(13);
  const [note, setNote] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [removed, setRemoved] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);

  // Share OutzPlace's account-specific cache. Only the viewer's own records
  // can seed an edit. A selection of multiple dates updates all of them.
  const checks = useQueries({
    queries: dates.map(date => ({
      queryKey: [endpoint, spot.id, date, user?.id],
      queryFn: async () => {
        const params = new URLSearchParams({ place:spot.id, date });
        const response = await apiRequest("GET", endpoint + "?" + params);
        return await response.json() as Checkin[];
      },
      staleTime: 0, retry:false,
    })),
  });
  const mine = checks.flatMap((query, index) => {
    const item = query.data?.find(check => check.isMine);
    return item ? [{ ...item, date:dates[index] }] : [];
  });
  const failure = checks.find(query => query.isError);
  const loading = checks.some(query => query.isFetching);
  const update = useMutation({
    mutationFn: (action: {remove: number; date: string} | {save: true}) => "remove" in action ?
      apiRequest("DELETE", endpoint + "/" + action.remove) : apiRequest("POST", endpoint, {
        placeId:spot.id, dates, arrivalHour:arrival, departHour:departure, note:note.trim(), isAnonymous:anonymous,
      }),
    onSuccess: (_, action) => {
      if ("remove" in action) setRemoved("Removed check-in for " + formatBeachCheckinDateLabel(action.date).toLowerCase() + ".");
      for (const path of [endpoint, "/api/outz/chat", "/api/outz/upcoming", "/api/chats/mine", "/api/hub/feed", "/api/hub/feed/head"]) {
        void cache.invalidateQueries({ queryKey: [path] });
      }
    },
    gcTime: 0, retry:false,
  });
  const saved = update.isSuccess && "save" in update.variables;
  const discard = async () => !update.isPending && (saved || !dirty || await confirmSheet({ kicker: "OUTZIDE · TRIP", title: "Discard your trip changes?", confirmLabel: "Discard", cancelLabel: "Keep editing", destructive: true }));
  useBuilderClose(() => { void discard().then(ok => { if (ok) onClose(); }); });
  useLayoutEffect(() => {
    heading.current?.focus({preventScroll: true});
    heading.current?.closest(".b-builder__body")?.scrollTo(0, 0);
  }, [saved]);

  async function schedule() {
    if (!dates.length || loading || failure || update.isPending) return;
    if (mine.length) {
      const change = !anonymous && mine.some(item => item.isAnonymous);
      const prompt = change ? "This will replace an anonymous check-in with one that shows your profile." :
        "This replaces existing check-ins on these dates with the times, note and privacy setting shown here.";
      if (!(await confirmSheet({ kicker: "OUTZIDE · CHECK-IN", title: "Replace your check-ins?", body: prompt, confirmLabel: "Replace", cancelLabel: "Keep them" }))) return;
    }
    update.mutate({ save:true });
  }
  function edit(item: Checkin & {date: string}) {
    setArrival(item.arrivalHour);
    setDeparture(item.departHour);
    setDates([item.date]);
    setAnonymous(item.isAnonymous);
    setNote(item.note ?? "");
    setDirty(true);
  }
  return <>
    <h2 ref={heading} tabIndex={-1}>{spot.name}</h2>
    {saved ? <>
      <p role="status">{anonymous ? "Anonymous check-in saved." : "Checked in. You can join the destination chat."}</p>
      <strong>{dates.map(date => formatBeachCheckinDateLabel(date)).join(" · ")} · {formatRiverBratsWindow(arrival, departure)} PT</strong>
      <Link className="bdraft-save" href={destination(spot.id,"Your Trip")}>Open your trip</Link>
      <button className="bdraft-link" type="button" onClick={onClose}>Done</button>
    </> : <>
      <button type="button" className="bdraft-link" onClick={() => { void discard().then(ok => { if (ok) back(); }); }}>Change destination</button>
      {mine.map(item => <div key={item.id} className="bdraft-existing">
        <strong>{formatBeachCheckinDateLabel(item.date)} · {formatRiverBratsWindow(item.arrivalHour,item.departHour)} PT</strong>
        <p>{item.isAnonymous ? "Anonymous" : "Profile visible"}{item.note && " · " + item.note}</p>
        <button className="bdraft-link" type="button" disabled={update.isPending} onClick={() => edit(item)}>Edit check-in</button>
        <button className="bdraft-link" type="button" disabled={update.isPending} onClick={() => {
          void confirmSheet({ kicker: "OUTZIDE · CHECK-IN", title: "Remove this check-in?", confirmLabel: "Remove", cancelLabel: "Keep it", destructive: true }).then(ok => { if (ok) update.mutate({remove:item.id, date:item.date}); });
        }}>Remove</button>
      </div>)}
      {removed && <p role="status">{removed}</p>}
      {failure && <Retry retry={() => void failure.refetch()}>Couldn’t check your existing visits.</Retry>}
      <fieldset disabled={update.isPending || loading || !!failure} className="bdraft-stack" onChange={() => setDirty(true)}>
        <label>Trip note (optional)<input maxLength={80} value={note} placeholder="Bringing a picnic blanket"
          onChange={event => setNote(event.target.value)} autoComplete="off" /></label>
        <MeetingScheduler title="When are you going?"
          description="Pick one or more days in Pacific time. A visible check-in opens the chat and shows your profile to others checked in."
          allowedDates={allowed} selectedDates={dates} arrivalHour={arrival} departHour={departure}
          anonymous={anonymous} formatHour={formatRiverBratsHour}
          onDatesChange={next => {setDates(next); setDirty(true); setRemoved("");}}
          onArrivalChange={hour => {setArrival(hour); setDeparture(current => Math.max(current, defaultDepartHour(hour)));}}
          onDepartChange={setDeparture} onAnonymousChange={setAnonymous} onSchedule={schedule}
          pending={update.isPending && "save" in update.variables} />
      </fieldset>
      {update.isError && <p role="alert">{parseApiError(update.error, "Couldn’t save changes. Try again.")}</p>}
    </>}
  </>;
}

export default function DiscoverTripBuilder({onClose}: Props) {
  "use memo";
  const { rows, catalog, snapshot } = useDestinations();
  const [spot, setSpot] = useState<Spot | null>(null);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(12);
  const term = search.trim().toLowerCase();
  const matches = rows.filter(row => [row.name, row.area, row.label].join(" ").toLowerCase().includes(term));
  if (spot) return <Trip spot={spot} onClose={onClose} back={() => setSpot(null)} />;
  return <>
    <h2>Where are you headed?</h2>
    <label>Destination<input type="search" placeholder="Search trails, beaches or towns" value={search}
      autoComplete="off" onChange={event => {setSearch(event.target.value); setLimit(12);}} /></label>
    {catalog.isError && <Retry retry={() => void catalog.refetch()}>Can’t load the catalog.</Retry>}
    {snapshot.isError && <Retry retry={() => void snapshot.refetch()}>Destination updates unavailable.</Retry>}
    {!matches.length && !catalog.isError && <p role="status">{catalog.isPending ? "Loading destinations…" : "No matching destinations."}</p>}
    <div>{matches.slice(0,limit).map(row =>
      <button key={row.id} type="button" className="bdraft-choice" onClick={() => setSpot({id:row.id,name:row.name})}>
        <span><strong>{row.name}</strong>{row.area}</span><ChevronRight size={18} aria-hidden />
      </button>)}</div>
    {matches.length > limit && <button type="button" className="bdraft-link" onClick={() => setLimit(n => n+12)}>More destinations</button>}
  </>;
}
