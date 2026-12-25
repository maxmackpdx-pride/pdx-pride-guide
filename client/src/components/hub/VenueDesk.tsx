import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Bell, BriefcaseBusiness, ChevronRight, DoorOpen } from "lucide-react";
import { isPlacezType } from "@shared/directoryTheme";
import { pushCopyIssue } from "@shared/hostPushPolicy";
import { manageHref } from "@shared/workInbox";
import { parsePacificDateTime } from "@shared/missedConnections";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { useAuth } from "@/context/AuthContext";

import type { HostEvent } from "../zaylist/HostCard";
import { useHubAccess } from "./useHubAccess";
import "./VenueDesk.css";

type Venue = { id: number; name: string; type?: string; roomOnly?: boolean; eventIds?: number[] };
type Room = {
  id: number;
  name: string;
  type: string;
  entrance: string;
  revision: number;
  eventIds: number[];
  editorUsername?: string | null;
};
type Rooms = { owner: boolean; rooms: Room[] };
type Panel = { code: "B43" | "B51" } | { code: "H68"; room?: Room };
type Preview = { title: string; body: string; requestKey: string; reachable: number };
type Receipt = {
  id: number;
  devices: number;
  queued: number;
  sending: number;
  sent: number;
  failed: number;
  skipped: number;
  unconfirmed: number;
};
type Back = { back: () => void };

export function PanelCard({
  code,
  title,
  label,
  children,
}: {
  code: string;
  title: string;
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [code]);
  return (
    <section data-venue={code} ref={ref} className="venue-desk" tabIndex={-1} aria-label={title}>
      <header>
        <span>{label}</span>
        <h3>{title}</h3>
      </header>
      {children}
    </section>
  );
}

function Entrance({
  venue,
  room,
  owner,
  path,
  back,
}: { venue: Venue; room?: Room; owner: boolean; path: string } & Back) {
  const qc = useQueryClient();
  const [name, setName] = useState(room?.name || "");
  const [type, setType] = useState(room?.type || "");
  const [entrance, setEntrance] = useState(room?.entrance || "");
  const original = room?.editorUsername || "";
  const [editor, setEditor] = useState(original);
  const editorChanged = owner && editor.trim() !== original;
  const save = useMutation({
    mutationFn: async () => {
      const changes = {
        entrance: entrance.trim(),
        ...(editorChanged ? { editorUsername: editor.trim() } : {}),
      };
      const result = room
        ? await apiRequest("PATCH", path + "/" + room.id, { ...changes, revision: room.revision })
        : await apiRequest("POST", path, { ...changes, name: name.trim(), type: type.trim() });
      return result.json() as Promise<Room>;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [path] });
      void qc.invalidateQueries({ queryKey: ["/api/directory", venue.id, "rooms"] });
    },
    onError: () => {
      void qc.invalidateQueries({ queryKey: [path] });
    },
  });
  const saved = save.data;
  if (saved)
    return (
      <PanelCard code="H69" title={room ? "Entrance updated" : "Room added"} label={"Placez / " + venue.name}>
        <div className="venue-block">
          <h4>{saved.name}</h4>
          <p>{saved.entrance}</p>
        </div>
        <p role="status">The room listing and building directory now show the same directions.</p>
        {owner && editorChanged && (
          <p>
            {saved.editorUsername
              ? "@" + saved.editorUsername + " can edit this entrance."
              : "Editor access removed."}
          </p>
        )}
        <div className="venue-block">
          <h4>No other edits</h4>
          <p>The venue address, other entrances and show times stayed the same.</p>
        </div>
        <button className="primary" onClick={back}>
          Back to review
        </button>
      </PanelCard>
    );
  const valid =
    name.trim() && type.trim() && entrance.trim() && (entrance.trim() !== room?.entrance || editorChanged);
  return (
    <PanelCard code="H68" title={room ? "Update entrance" : "Add a room"} label={"Editor / " + venue.name}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !save.isPending) save.mutate();
        }}
      >
        {room ? (
          <>
            <div>
              <h4>{room.name}</h4>
              <p>
                {room.type} / {venue.name}
              </p>
            </div>
            <div className="venue-block">
              <span>Current directions</span>
              <p>{room.entrance}</p>
            </div>
          </>
        ) : (
          <>
            <label>
              Room name
              <input required maxLength={90} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Room type
              <input required maxLength={50} value={type} onChange={(e) => setType(e.target.value)} />
            </label>
          </>
        )}
        <label>
          Proposed directions
          <input required maxLength={200} value={entrance} onChange={(e) => setEntrance(e.target.value)} />
        </label>
        {owner && (
          <details>
            <summary>{original ? "Edit room access" : "Assign a room editor"}</summary>
            <label>
              Editor username
              <input
                maxLength={50}
                autoCapitalize="none"
                autoComplete="off"
                value={editor}
                onChange={(e) => setEditor(e.target.value)}
              />
            </label>
            <p>They can edit this entrance only.{original && " Clear the username to remove access."}</p>
          </details>
        )}
        <p>
          Only this room and its directory entry will change. Other entrances and show times stay the same.
        </p>
        {save.isError && (
          <p role="alert">
            {parseApiError(save.error, "Couldn’t save the room. Check your access and try again.")}
          </p>
        )}
        <button type="submit" className="primary" disabled={!valid || save.isPending}>
          {save.isPending ? "Saving…" : room ? "Update " + room.name + " only" : "Add room"}
        </button>
        <button type="button" disabled={save.isPending} onClick={back}>
          Back to review
        </button>
      </form>
    </PanelCard>
  );
}

type Audience = {id:number;name:string;attendees?:boolean};
function UpdateResult({ venue, receipt, back }: { venue: Audience; receipt: Receipt } & Back) {
  const { user } = useAuth();
  const status = useQuery({
    queryKey: ["/api/hub/push/receipt", user?.id, receipt.id],
    initialData: receipt,
    queryFn: async () =>
      (await apiRequest("GET", "/api/hub/push/" + receipt.id + "/receipt")).json() as Promise<Receipt>,
    refetchInterval: (q) => (q.state.data?.queued || q.state.data?.sending ? 2500 : false),
  });
  const data = status.data;
  const waiting = data.queued + data.sending;
  return (
    <PanelCard
      code={venue.attendees ? "B50" : "B53"}
      title={waiting ? "Update queued" : data.sent ? "Update sent" : "Check delivery"}
      label={(venue.attendees ? "Eventz / " : "Placez / ") + venue.name}
    >
      <div className="venue-block">
        <h4>One alert per eligible account</h4>
        <p>
          This update is for {venue.name} {venue.attendees ? "attendees" : "subscribers"} only. Each account gets at most one alert, even with
          multiple roles.
        </p>
      </div>
      <p role="status">
        {data.sent} sent · {waiting} pending · {data.skipped} skipped · {data.failed} failed ·{" "}
        {data.unconfirmed} unconfirmed
      </p>
      {status.isError && (
        <p role="alert">
          Delivery status unavailable. <button onClick={() => void status.refetch()}>Refresh status</button>
        </p>
      )}
      <button className="primary" onClick={back}>
        Back to {venue.name}
      </button>
    </PanelCard>
  );
}

export function AudienceUpdate({ venue, back }: { venue: Audience } & Back) {
  const audience=venue.name+(venue.attendees ? " attendees" : " subscribers");
  const label=venue.attendees ? "Hub / Organizer" : "Hub / Venue owner";
  const qc = useQueryClient();
  const [body, setBody] = useState("");
  const path = "/api/hub/push/" + (venue.attendees ? "events/" : "venues/") + venue.id;
  const preview = useMutation({
    mutationFn: async () =>
      (await apiRequest("POST", path + "/preview", { body })).json() as Promise<Preview>,
  });
  const send = useMutation({
    mutationFn: async ({ requestKey, body }: Preview) =>
      (await apiRequest("POST", path + "/send", { requestKey, body })).json() as Promise<Receipt>,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["/api/hub/push"] });
    },
  });
  if (send.data) return <UpdateResult venue={venue} receipt={send.data} back={back} />;
  const review = preview.data;
  if (review)
    return (
      <PanelCard code={venue.attendees?"B49":"B52"} title="Check before sending" label={label}>
        <div className="venue-block">
          <span>To / {audience}</span>
          <p>{review.body}</p>
        </div>
        <p>
          {review.reachable} eligible {review.reachable === 1 ? "account" : "accounts"} right now. We check
          consent again at send time. Each account gets one alert. The recipient list stays private.
        </p>
        {send.isError && (
          <p role="alert">
            {parseApiError(send.error, "We couldn’t confirm the send. Retry here to avoid duplicates.")}
          </p>
        )}
        <button className="primary" disabled={send.isPending} onClick={() => send.mutate(review)}>
          {send.isPending ? "Sending…" : "Confirm send"}
        </button>
        <button
          disabled={send.isPending}
          onClick={() => {
            preview.reset();
            send.reset();
          }}
        >
          Back to draft
        </button>
      </PanelCard>
    );
  const issue = pushCopyIssue(venue.name.slice(0, 40), body);
  return (
    <PanelCard code={venue.attendees?"B48":"B51"} title="Send an update" label={label}>
      <dl className="venue-block">
        <div>
          <dt>Audience</dt>
          <dd>{audience}</dd>
        </div>
        <div>
          <dt>Delivery</dt>
          <dd>By preference</dd>
        </div>
      </dl>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!issue && body.trim() && !preview.isPending) preview.mutate();
        }}
      >
        <label>
          Message
          <textarea
            required
            maxLength={110}
            readOnly={preview.isPending}
            value={body}
            onChange={(e) => {
              preview.reset();
              setBody(e.target.value);
            }}
          />
        </label>
        <p>{venue.attendees ? "Only eligible attendees can receive this. Following the venue alone doesn’t count." : "Only eligible venue subscribers can receive this. An event RSVP alone doesn’t count."}</p>
        {(issue || preview.isError) && (
          <p role="alert">
            {issue || parseApiError(preview.error, "Couldn’t check this audience. Try again.")}
          </p>
        )}
        <button className="primary" disabled={!!issue || !body.trim() || preview.isPending}>
          {preview.isPending ? "Checking…" : "Preview update"}
        </button>
        <button type="button" onClick={back}>
          Back to {venue.name}
        </button>
      </form>
    </PanelCard>
  );
}

function ShowRoom({ venueId, eventId, rooms }: { venueId: number; eventId: number; rooms: Room[] }) {
  const qc = useQueryClient();
  const path = "/api/hub/workspace/places/" + venueId;
  const current = rooms.find((room) => room.eventIds?.includes(eventId))?.id ?? null;
  const [change, setChange] = useState<{ roomId: number | null; previousRoomId: number | null }>();
  const save = useMutation({
    mutationFn: async (selection: NonNullable<typeof change>) => {
      await apiRequest("PATCH", path + "/shows/" + eventId, selection);
    },
    onSettled: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: [path + "/rooms"] }),
        qc.invalidateQueries({ queryKey: ["/api/directory", venueId, "rooms"] }),
      ]);
      setChange(undefined);
    },
  });
  return (
    <>
      <label className="venue-show-room">
        Room
        <select
          value={(change ? change.roomId : current) ?? ""}
          disabled={save.isPending}
          onChange={(e) => {
            save.reset();
            const roomId = e.target.value ? Number(e.target.value) : null;
            setChange(roomId === current ? undefined : { roomId, previousRoomId: current });
          }}
        >
          <option value="">Unassigned</option>
          {rooms.map((room) => (
            <option key={room.id} value={room.id}>
              {room.name}
            </option>
          ))}
        </select>
      </label>
      {change && (
        <button type="button" disabled={save.isPending} onClick={() => save.mutate(change)}>
          {save.isPending ? "Saving…" : "Save room"}
        </button>
      )}
      {save.isError && (
        <p role="alert">
          {parseApiError(save.error, "Couldn’t save. Check the current room and try again.")}
        </p>
      )}
      {save.isSuccess && <p role="status">Room saved. Show time unchanged.</p>}
    </>
  );
}

function VenueTools({ venue, events, chooser }: { venue: Venue; events: HostEvent[]; chooser: ReactNode }) {
  const { user } = useAuth();
  const { canPush, push } = useHubAccess();
  const [panel, setPanel] = useState<Panel>({ code: "B43" });
  const [selected, setSelected] = useState<number>();
  const shows = events.filter((e) => venue.eventIds?.includes(e.id));
  const event = selected ? shows.find((e) => e.id === selected) : shows[0];
  const stamp = event && parsePacificDateTime(event.dateStart);
  const when =
    stamp != null
      ? new Intl.DateTimeFormat("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZone: "America/Los_Angeles",
        }).format(stamp)
      : "";
  const path = "/api/hub/workspace/places/" + venue.id + "/rooms";
  const placez = venue.roomOnly || (!!venue.type && isPlacezType(venue.type) && venue.type !== "campground");
  const rooms = useQuery({
    queryKey: [path, user?.id],
    enabled: placez,
    queryFn: async () => (await apiRequest("GET", path)).json() as Promise<Rooms>,
  });
  const owner = !venue.roomOnly && rooms.data?.owner === true;
  const back = () => setPanel({ code: "B43" });
  if (panel.code === "H68")
    return <Entrance venue={venue} room={panel.room} path={path} owner={owner} back={back} />;
  if (panel.code === "B51" && owner && canPush) return <AudienceUpdate venue={venue} back={back} />;
  const state = { fromDrawer: true };
  return (
    <PanelCard code="B43" label={venue.roomOnly ? "Placez / Room editor" : "Hub / Manage"} title={venue.name}>
      {chooser}
      {!venue.roomOnly && (
        <>
          {shows.length > 1 && (
            <label>
              Show
              <select value={event?.id || ""} onChange={(e) => setSelected(Number(e.target.value))}>
                {!event && (
                  <option value="" disabled>
                    Choose an event
                  </option>
                )}
                {shows.map((show) => (
                  <option key={show.id} value={show.id}>
                    {show.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {event && (
            <div className="venue-block">
              <Link state={state} href={manageHref("events") + "&event=" + event.id}>
                <strong>{event.title}</strong>
                <small>{when}</small>
                <ChevronRight aria-hidden />
              </Link>
              {owner && rooms.data && !rooms.isError && rooms.data.rooms.length > 0 && (
                <ShowRoom key={event.id} venueId={venue.id} eventId={event.id} rooms={rooms.data.rooms} />
              )}
              <h4>Night System</h4>
              <p>Passes, staffing and live operations</p>
              <Link
                className="venue-primary"
                state={state}
                href={manageHref("events") + "&event=" + event.id + "&night=1"}
              >
                Run tonight
              </Link>
            </div>
          )}
          <Link state={state} href={manageHref("gigz")}>
            <BriefcaseBusiness aria-hidden />
            <strong>Gigz</strong>
            <ChevronRight aria-hidden />
          </Link>
          {owner && canPush && (
            <button onClick={() => setPanel({ code: "B51" })}>
              <Bell aria-hidden />
              <span>
                Notify venue followers<small>Only eligible {venue.name} subscribers</small>
              </span>
              <ChevronRight aria-hidden />
            </button>
          )}
          {owner && push.isError && (
            <p role="alert">
              Subscriber tools unavailable. <button onClick={() => void push.refetch()}>Retry</button>
            </p>
          )}
        </>
      )}
      {placez && (
        <>
          <h4>Room entrances</h4>
          {rooms.isPending ? (
            <p role="status">Checking room access…</p>
          ) : rooms.isError ? (
            <p role="alert">
              Room access unavailable. <button onClick={() => void rooms.refetch()}>Retry</button>
            </p>
          ) : (
            rooms.data.rooms.map((room) => (
              <button key={room.id} onClick={() => setPanel({ code: "H68", room })}>
                <DoorOpen aria-hidden />
                <span>
                  {room.name}
                  <small>{room.entrance}</small>
                </span>
                <ChevronRight aria-hidden />
              </button>
            ))
          )}
          {owner && <button onClick={() => setPanel({ code: "H68" })}>Add a room</button>}
        </>
      )}
      {!venue.roomOnly && (
        <Link state={state} href="/hub?tab=work&tool=venues">
          <strong>Venue details</strong>
          <ChevronRight aria-hidden />
        </Link>
      )}
    </PanelCard>
  );
}

export default function VenueDesk() {
  const { workspace } = useHubAccess();
  const [id, setId] = useState<number>();
  const venues = workspace.data?.venues ?? [];
  const venue = id ? venues.find((v) => v.id === id) : venues[0];
  const chooser =
    venues.length > 1 || !venue ? (
      <label>
        Venue
        <select value={venue?.id || ""} onChange={(e) => setId(Number(e.target.value))}>
          {!venue && (
            <option disabled value="">
              Choose another venue
            </option>
          )}
          {venues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </label>
    ) : null;
  if (!venue)
    return (
      <>
        <p role="status">Venue unavailable.</p>
        {chooser}
      </>
    );
  return (
    <VenueTools
      key={venue.id + ":" + !!venue.roomOnly}
      venue={venue}
      events={workspace.data?.events ?? []}
      chooser={chooser}
    />
  );
}
