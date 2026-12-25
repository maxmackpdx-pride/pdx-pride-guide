import { lazy, useState, type ReactNode } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { manageHref } from "@shared/workInbox";
import { parsePacificDateTime } from "@shared/missedConnections";
import { workAssignment } from "../demo-b/hubDestinations";
import type { HostEvent } from "../zaylist/HostCard";
import { AudienceUpdate, PanelCard } from "./VenueDesk";
import { useHubAccess } from "./useHubAccess";
import "./EventDesk.css";

const NightDesk = lazy(() => import("./NightDesk"));
const EventTimeEditor = lazy(() => import("./EventTimeEditor"));
const state = { fromDrawer: true };

function Selected({
  event,
  work,
  chooser,
  startNight,
}: {
  event: HostEvent;
  work: ReactNode;
  chooser: ReactNode;
  startNight: boolean;
}) {
  const { workspace, canPush, push } = useHubAccess();
  const [panel, setPanel] = useState<"home" | "night" | "edit" | "notice">(
    startNight && event.night ? "night" : "home",
  );
  const back = () => setPanel("home");
  const operator = event.night === "operator";
  const venue = workspace.data?.venues.find((v) => v.eventIds?.includes(event.id));
  const notice = operator && !!(event.canEditEvent || event.canManageTeam);
  const restricted = event.night === "door" || event.night === "bar";
  if (panel === "notice" && notice && canPush)
    return <AudienceUpdate venue={{ id: event.id, name: event.title, attendees: true }} back={back} />;
  if (panel === "edit" && event.canEditEvent) return <EventTimeEditor event={event} onBack={back} />;
  if (panel === "night" && event.night) return <NightDesk event={event} back={back} />;
  const time = parsePacificDateTime(event.dateStart);
  const when =
    time != null
      ? new Intl.DateTimeFormat("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZone: "America/Los_Angeles",
        }).format(time)
      : null;
  const role =
    venue && event.canEditEvent
      ? "Venue owner + organizer"
      : venue
        ? "Venue owner"
        : event.canEditEvent
          ? "Organizer"
          : restricted
            ? event.night + " shift"
            : event.role;
  return (
    <PanelCard code="B44" title={event.title} label={"Eventz / " + role}>
      {chooser}
      <div className="venue-block">
        {event.venueName && <h4>{event.venueName}</h4>}
        {when && <p>{when}</p>}
        {venue && event.canEditEvent && (
          <p>You run this venue and organize this event. Both views use the same show.</p>
        )}
      </div>
      {event.night && (
        <button className="primary" onClick={() => setPanel("night")}>
          {restricted ? (event.night === "door" ? "Door check" : "Bar service") : "Run tonight"}
        </button>
      )}
      {notice && canPush && <button onClick={() => setPanel("notice")}>Preview attendee update</button>}
      {notice && push.isError && (
        <p role="alert">
          Audience unavailable. <button onClick={() => void push.refetch()}>Try again</button>
        </p>
      )}
      {event.canEditEvent && <button onClick={() => setPanel("edit")}>Change show time</button>}
      {!restricted && (
        <Link state={state} href={"/hub?tab=work&tool=list&event=" + event.id}>
          {operator ? "Guest list & passes" : "My guest spots"}
        </Link>
      )}
      {operator && (
        <>
          <Link state={state} href={"/hub?tab=work&tool=event&event=" + event.id}>
            Event details
          </Link>
          <details>
            <summary>Organizer tools</summary>
            {work}
          </details>
        </>
      )}
    </PanelCard>
  );
}

export default function EventDesk({ work }: { work: ReactNode }) {
  const { workspace } = useHubAccess();
  const [, navigate] = useLocation();
  const params = new URLSearchParams(useSearch());
  const events = workspace.data?.events ?? [];
  const event = workAssignment(events, params.get("event"));
  const chooser =
    events.length > 1 || !event ? (
      <label>
        Assigned event
        <select
          value={event?.id ?? ""}
          onChange={(e) =>
            navigate(manageHref("events") + "&event=" + e.target.value, { replace: true, state })
          }
        >
          {!event && (
            <option value="" disabled>
              Choose another event
            </option>
          )}
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title} · {e.dateStart.slice(0, 10)}
            </option>
          ))}
        </select>
      </label>
    ) : null;
  if (!event)
    return (
      <>
        <p role="status">This assignment is unavailable.</p>
        {chooser}
      </>
    );
  const startNight = params.get("night") === "1";
  return (
    <Selected
      key={event.id + ":" + event.night + ":" + startNight}
      event={event}
      work={work}
      chooser={chooser}
      startNight={startNight}
    />
  );
}
