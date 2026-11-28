/**
 * Five Map Drawers — AFTERZ room. Invitation-first, always.
 *
 * The wide invitation card leads the room — before any list, any form.
 * The three Yes decisions from the Afterz spec map onto the real
 * gathering actions (POST /api/afterz/gatherings/:id/...):
 *   "I want to come"  → /request (with the 18+ confirm production requires)
 *   "You're in"       → the accepted state, with the inside-room chat
 *   "Remind me"       → a local reminded state — there is no reminder
 *                       endpoint behind gatherings yet; flagged in the
 *                       handoff as a gap, never faked as saved.
 * Host side: guest requests with Accept / Pass. A Pass lands somewhere
 * (Round 3 ruling): the row stays, in a passed state, with the line the
 * requester sees. NO ride controls inside this room, ever. The room runs
 * 9 PM – 6 AM.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MAP_DRAWER_ROOMS } from "./config";
import { MapDrawerShell, type DrawerSubPage } from "./MapDrawerShell";
import { DrawerBoard } from "./DrawerBoard";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/context/AuthContext";

const BASE = "/api/afterz/gatherings";
type Role = "host" | "passed" | "guest" | "pending" | "waitlisted" | "accepted" | "declined" | "revoked";
type Gathering = { hostName: string; id: string; title: string; closesAt: number; role: Role };
type Details = Gathering & {
  night?: { capacity: number; poster: string | null; eventId: number; occurrence: string };
  requests?: { userId: number; name: string; status: "pending" | "accepted" | "waitlisted"; renewed?: number }[];
};

function pacificHour(now: number) {
  return Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: "America/Los_Angeles" }).format(now));
}

function useGatherings() {
  const { user } = useAuth();
  return useQuery<Gathering[]>({
    queryKey: [BASE, user?.id ?? null],
    queryFn: () => apiRequest("GET", BASE).then(r => r.json()),
    enabled: !!user,
  });
}

function useDetails(id: string | null) {
  return useQuery<Details>({
    queryKey: [BASE, id],
    enabled: !!id,
    queryFn: async () => {
      const res = await fetch(`${BASE}/${id}`, { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) throw new Error("Gathering unavailable.");
      return res.json();
    },
  });
}

function InsideRoomChat({ id }: { id: string }) {
  const client = useQueryClient();
  const [body, setBody] = useState("");
  const chat = useQuery<{ id: number; name: string; body: string }[]>({
    queryKey: [BASE, id, "chat"],
    queryFn: async ({ signal }) => {
      const res = await fetch(`${BASE}/${id}/chat`, { signal, credentials: "same-origin", cache: "no-store" });
      if (!res.ok) throw new Error("Chat unavailable.");
      return res.json();
    },
    refetchInterval: 5_000,
    retry: false,
    gcTime: 0,
  });
  const send = useMutation({
    mutationFn: () => apiRequest("POST", `${BASE}/${id}/chat`, { body, requestId: crypto.randomUUID() }),
    onSuccess: () => {
      setBody("");
      void client.invalidateQueries({ queryKey: [BASE, id, "chat"] });
    },
  });
  return (
    <div className="md-room-chat">
      <h4>Inside the room</h4>
      {chat.isError && <p className="md-status">Chat opens once you're inside.</p>}
      {(chat.data ?? []).map(m => (
        <p key={m.id} className="md-room-chat__msg"><strong>{m.name}</strong> {m.body}</p>
      ))}
      <form
        onSubmit={e => {
          e.preventDefault();
          if (body.trim()) send.mutate();
        }}
      >
        <input value={body} onChange={e => setBody(e.target.value)} placeholder="Say it to the room" aria-label="Room chat message" />
        <button type="submit" disabled={send.isPending}>Send</button>
      </form>
    </div>
  );
}

function InvitationCard({ gathering }: { gathering: Gathering }) {
  const client = useQueryClient();
  const [reminded, setReminded] = useState(false);
  const [confirm18, setConfirm18] = useState(false);
  const [passedRows, setPassedRows] = useState<Set<number>>(new Set());
  const details = useDetails(gathering.role === "host" ? gathering.id : null);
  const act = useMutation({
    mutationFn: ({ suffix, payload }: { suffix: string; payload: object }) =>
      apiRequest("POST", `${BASE}/${gathering.id}${suffix}`, payload),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: [BASE] });
      void client.invalidateQueries({ queryKey: ["/api/afterz/nights"] });
    },
  });
  const busy = act.isPending;

  return (
    <article className="md-invite">
      <span className="md-invite__kicker">INVITATION · TONIGHT</span>
      <strong className="md-invite__title">{gathering.title}</strong>
      <span className="md-invite__host">Hosted by {gathering.hostName}</span>

      {gathering.role === "accepted" && (
        <>
          <p className="md-invite__state">YOU'RE IN</p>
          <p className="md-invite__line">Meeting point shared once you're in.</p>
          <InsideRoomChat id={gathering.id} />
        </>
      )}
      {gathering.role === "host" && <InsideRoomChat id={gathering.id} />}
      {gathering.role === "pending" && <p className="md-invite__state">REQUESTED — the host has it from here.</p>}
      {gathering.role === "waitlisted" && <p className="md-invite__state">ON THE WAITLIST — a spot opens, you're next.</p>}
      {(gathering.role === "guest" || gathering.role === "passed") && (
        <div className="md-invite__trio">
          <button type="button" className={reminded ? "md-yes md-yes--on" : "md-yes"} onClick={() => setReminded(v => !v)}>
            Remind me
          </button>
          <label className="md-invite__confirm">
            <input type="checkbox" checked={confirm18} onChange={e => setConfirm18(e.target.checked)} /> I confirm I am 18+
          </label>
          <button
            type="button"
            className="md-yes md-yes--primary"
            disabled={busy || !confirm18}
            onClick={() => act.mutate({ suffix: "/request", payload: { confirmed18: confirm18 } })}
          >
            I want to come
          </button>
          {act.isError && <p role="alert">That could not send. Try again.</p>}
        </div>
      )}
      {gathering.role === "host" && (
        <div className="md-manage">
          <h4>Guest requests</h4>
          {details.isPending && <p className="md-status" role="status">Loading requests…</p>}
          {details.data && !details.data.requests?.length && <p className="md-status">No requests yet.</p>}
          {(details.data?.requests ?? []).map(guest => (
            <div className="md-manage__row" key={guest.userId}>
              <span>{guest.name} · {guest.status}{guest.renewed ? " · Second please" : ""}</span>
              {passedRows.has(guest.userId)
                ? <span className="md-manage__passed">Passed — They see: not this time — the spot stays open.</span>
                : (
                  <>
                    {guest.status !== "accepted" && (
                      <button type="button" disabled={busy} onClick={() => act.mutate({ suffix: `/guests/${guest.userId}`, payload: { status: "accepted" } })}>
                        Accept
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        act.mutate({ suffix: `/guests/${guest.userId}`, payload: { status: guest.status === "accepted" ? "revoked" : "declined" } });
                        setPassedRows(prev => new Set(prev).add(guest.userId));
                      }}
                    >
                      {guest.status === "accepted" ? "Remove guest" : "Pass"}
                    </button>
                  </>
                )}
            </div>
          ))}
          {details.data?.night && (
            <form
              className="md-manage__capacity"
              onSubmit={e => {
                e.preventDefault();
                const capacity = Number(new FormData(e.currentTarget).get("capacity"));
                act.mutate({ suffix: "/capacity", payload: { capacity } });
              }}
            >
              <label>
                Guest spots
                <input name="capacity" type="number" min={1} max={500} defaultValue={details.data.night.capacity} required />
              </label>
              <button type="submit" disabled={busy}>Update room</button>
            </form>
          )}
        </div>
      )}
    </article>
  );
}

function HostForm() {
  const client = useQueryClient();
  const [title, setTitle] = useState("");
  const [done, setDone] = useState(false);
  const create = useMutation({
    mutationFn: () =>
      apiRequest("POST", BASE, { title, confirmed18: true, requestId: crypto.randomUUID() }).then(r => r.json()),
    onSuccess: () => {
      setDone(true);
      void client.invalidateQueries({ queryKey: [BASE] });
    },
  });
  if (done) return <p className="md-invite__state">HOST REQUEST SENT — your room appears here when it's live.</p>;
  return (
    <form
      className="md-host-form"
      onSubmit={e => {
        e.preventDefault();
        if (title.trim()) create.mutate();
      }}
    >
      <h3>Host an Afterz</h3>
      <label>
        Name the night
        <input value={title} onChange={e => setTitle(e.target.value)} required placeholder="Afterz at ours" />
      </label>
      <button type="submit" className="md-action" disabled={create.isPending}>
        {create.isPending ? "Sending…" : "Request to host"}
      </button>
      {create.isError && <p role="alert">The request could not send. Try again.</p>}
    </form>
  );
}

export default function AfterzRoom() {
  const room = MAP_DRAWER_ROOMS.afterz;
  const { user } = useAuth();
  const gatherings = useGatherings();
  const hour = pacificHour(Date.now());
  const open = hour >= 21 || hour < 6;
  const [sub] = useState<DrawerSubPage>(null);

  return (
    <MapDrawerShell
      room={room}
      sub={sub}
      onCloseSub={() => {}}
      pages={[
        {
          id: "room",
          label: "AFTERZ",
          node: (
            <div className="md-room">
              <p className="md-window" role="status">
                {open ? "OPEN NOW · 9 PM – 6 AM" : "OPENS 9 PM · UNTIL 6 AM"}
              </p>
              {!user && <p className="md-status">Sign in to see your invitations.</p>}
              {gatherings.isPending && <p className="md-status" role="status">Loading invitations…</p>}
              {gatherings.isError && <p className="md-status" role="alert">Invitations could not load.</p>}
              <div className="md-stack">
                {(gatherings.data ?? []).map(g => <InvitationCard key={g.id} gathering={g} />)}
              </div>
              {gatherings.isSuccess && !gatherings.data?.length && (
                <p className="md-status">No invitations tonight. Hosting starts below.</p>
              )}
              <HostForm />
            </div>
          ),
        },
        {
          id: "board",
          label: "BOARD",
          node: (
            <DrawerBoard
              posts={[]}
              loading={false}
              emptyText="The Afterz board has no production feed yet — see the handoff gap list. Nothing is faked here."
            />
          ),
        },
      ]}
    />
  );
}
