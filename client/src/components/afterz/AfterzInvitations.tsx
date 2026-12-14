import type { AfterzPlan, GuestProfile } from "@shared/afterzPlans";
import { DoorLabel, PlanChips, useGuestConsent } from "./AfterzPlan";
import AfterzTextInvite from "./AfterzTextInvite";
import { useInboxSheet } from "@/context/InboxSheetContext";
import AfterzPrivateLocation from "./AfterzPrivateLocation";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/queryClient";
import "./invitations.css";

import NightOptions, { defaultOptions, useEligibleAfterzEvents, type EligibleAfterzEvent } from "./NightOptions";
import AroundInvitePopup from "@/components/invites/AroundInvitePopup";

export type Role =
  | "passed"
  | "waitlisted"
  | "guest"
  | "host"
  | "pending"
  | "accepted"
  | "declined"
  | "revoked";
export type Gathering = { plan?: AfterzPlan; guestProfile?: GuestProfile; hostName: string; id: string; title: string; closesAt: number; reminded?: boolean; role: Role };
type Details = Gathering & {
  hostName: string;
  capacity?: number;
  night?: {
    capacity: number;
    poster: string | null;
    eventId: number;
    occurrence: string;
    sexPositive: number;
    nudityOk: number;
  };
  renewed?: boolean;
  requests?: {
    userId: number | string;
    name: string;
    interests?: string;
    bio?: string;
    status: "pending" | "accepted" | "waitlisted";
    renewed?: number;
  }[];
};
type ChatMessage = { id: number; name: string; body: string };
export const base = "/api/afterz/gatherings";
export const readableStatus: Record<Role, string> = {
  host: "Hosting",
  passed: "Not going",
  guest: "Guest",
  pending: "Requested",
  waitlisted: "On the waitlist",
  accepted: "Accepted",
  declined: "Declined",
  revoked: "Access ended",
};
export function privateRead<T>(url: string, signal: AbortSignal): Promise<T> {
  return fetch(url, {
    signal,
    credentials: "same-origin",
    cache: "no-store",
  }).then(async (response) => {
    if (!response.ok)
      throw Error(
        (await response.json().catch(() => ({}))).error ||
          "Gathering unavailable.",
      );
    return response.json();
  });
}
export function GatheringReport({ id, zaydark = false, chat = false }: { id: string; zaydark?: boolean; chat?: boolean }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [receipt, setReceipt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (receipt)
    return (
      <p role="status">
        Report #{receipt} received. You can read private replies in your inbox.
      </p>
    );
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)}>
        {chat ? "Report this chat" : "Report this gathering"}
      </button>
    );
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy || !body.trim()) return;
        setBusy(true);
        setError("");
        try {
          const result = await apiRequest("POST", "/api/feedback", {
            category: "FEEDBACK",
            severity: "HIGH",
            message: zaydark ? "ZayDark party report: " + id + " " + body.trim()
              : (chat ? "Afterz party chat report: " : "Afterz gathering report: ") + body.trim(),
            pageUrl: zaydark ? "/b?drawer=zaydark" : "/map?mode=afterz&gathering=" + encodeURIComponent(id),
            inAppReplies: true,
          }).then((response) => response.json());
          setReceipt(result.receiptId);
          setBody("");
          void client.invalidateQueries({
            queryKey: ["/api/me/report-receipts"],
          });
        } catch {
          setError("Could not confirm your report. Please try again.");
        }
        setBusy(false);
      }}
    >
      <label>
        What happened?
        <textarea
          value={body}
          maxLength={1900}
          required
          disabled={busy}
          onChange={(e) => setBody(e.target.value)}
        />
      </label>
      <p>
        The site owner receives your note and this gathering’s link. You can
        read and reply to your report in your personal inbox.
      </p>
      <button disabled={busy || !body.trim()}>
        {busy ? "Sending…" : "Send private report"}
      </button>
      <button type="button" disabled={busy} onClick={() => setOpen(false)}>
        Cancel
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

// Render only within Inbox. Re-key on identity and room changes so a draft
// can never move to another party. The private endpoint enforces membership.
export function AfterzChat({id,zaydark=false}:{id:string;zaydark?:boolean}) {
  const {user} = useAuth();
  return user ? <PartyChat key={String(zaydark)+":"+id+":"+user.id} id={id} userId={user.id} zaydark={zaydark}/> : null;
}

function PartyChat({id,userId,zaydark}:{id:string;userId:number;zaydark:boolean}) {
  const endpoint = (zaydark ? "/api/maps/v1/zaydark/parties" : base) + "/" + encodeURIComponent(id) + "/chat";
  const chat = useQuery<ChatMessage[]>({
    queryKey:[endpoint,userId],
    queryFn:({signal}) => privateRead(endpoint,signal),
    refetchInterval:5_000, retry:false, gcTime:0, refetchOnMount:"always",
  });
  const [message,setMessage] = useState("");
  const [requestId,setRequestId] = useState(()=>crypto.randomUUID());
  const [sending,setSending] = useState(false);
  const [failure,setFailure] = useState("");
  const log = useRef<HTMLOListElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    if (log.current && follow.current) log.current.scrollTop = log.current.scrollHeight;
  }, [chat.data?.at(-1)?.id, chat.isFetchedAfterMount]);
  if(chat.isError)return <p role="alert">Chat unavailable. Only the host and accepted guests can enter an open gathering. <button type="button" onClick={()=>void chat.refetch()}>Retry</button></p>;
  if(chat.isPending || !chat.isFetchedAfterMount)return <p role="status">Opening party chat…</p>;
  return <section className="az-inbox-party" aria-label={zaydark ? "ZayDark party chat" : "Afterz group chat"}>
    {chat.data.length ? <ol ref={log} className="afterz-chat" aria-label="Messages" onScroll={event => {
        const el = event.currentTarget;
        follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
      }}>
      {chat.data.map(m=><li key={m.id}><strong>{m.name}</strong> {m.body}</li>)}
    </ol> : <p>No messages yet.</p>}
    <form onSubmit={async e=>{
      e.preventDefault();
      if(sending || !message.trim())return;
      setSending(true);
      setFailure("");
      try {
        await apiRequest("POST",endpoint,{body:message.trim(),requestId});
        follow.current = true;
        setMessage("");setRequestId(crypto.randomUUID());
        await chat.refetch();
      } catch (err) {
        setFailure(err instanceof Error ? err.message.replace(/^\d+:\s*/, "") : "Message failed. Try again.");
        void chat.refetch();
      } finally {
        setSending(false);
      }
    }}>
      <textarea aria-label="Message the group" placeholder="Message the group" maxLength={1000} value={message} disabled={sending} required
        onChange={e=>{setMessage(e.target.value);setRequestId(crypto.randomUUID());}} />
      <button type="submit" className="az-action az-primary" disabled={!message.trim()||sending}>{sending?"Sending…":"Send"}</button>
    </form>
    {failure && <p role="alert">{failure}</p>}
    <div className="az-chat-report"><GatheringReport id={id} zaydark={zaydark} chat/></div>
  </section>;
}

export function GatheringRoom({
  id,
  signIn,
  done,
  sharePath = "/map",
}: {
  id: string;
  signIn: (tab: "register" | "login") => void;
  done: () => void;
  sharePath?: string;
}) {
  const { user } = useAuth(),
    client = useQueryClient(),
    path = base + "/" + encodeURIComponent(id);
  const { openSheet } = useInboxSheet();
  const roomKey = [base, id, user?.id],
    chatKey = [path + "/chat", user?.id];
  const room = useQuery<Details>({
    queryKey: roomKey,
    queryFn: ({ signal }) => privateRead(path, signal),
    gcTime: 0, staleTime: 0, refetchOnMount: "always", refetchOnWindowFocus: "always",
    refetchInterval: 6_000,
    retry: false,
  });
  const role = room.data?.role;
  const inside = !!user && !room.isError && (role === "accepted" || role === "host");
  const consent = useGuestConsent(room.data?.guestProfile, user?.displayName || user?.username);
  const [working, setWorking] = useState(false),
    [failure, setFailure] = useState(""),
    [confirmClose, setConfirmClose] = useState(false),
    [around, setAround] = useState(false);
  useEffect(() => {
    if (!inside) client.removeQueries({ queryKey: chatKey, exact: true });
  }, [inside, id, user?.id, client]);
  const action = async (suffix: string, payload: object) => {
    if (working) return;
    setWorking(true);
    setFailure("");
    try {
      await apiRequest("POST", path + suffix, payload);
      if (suffix === "/request" || suffix === "/leave") consent.reset();
      if (suffix === "/close") {
        client.removeQueries({ queryKey: [base, id] });
        done();
      }
      await Promise.all([
        client.invalidateQueries({ queryKey: [base] }),
        client.invalidateQueries({ queryKey: chatKey }),
        client.invalidateQueries({ queryKey: ["/api/afterz/nights"] }),
      ]);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Could not save. Try again.");
      void room.refetch();
    }
    setWorking(false);
  };
  if (room.isPending) return <p role="status">Opening invitation…</p>;
  if (room.isError || !room.data)
    return (
      <p role="alert">
        {room.error?.message || "Gathering unavailable."}{" "}
        <button onClick={() => void room.refetch()}>Retry</button>
      </p>
    );
  const details = room.data;
  return (
    <section className="afterz-room">
      {details.night?.poster && (
        <img className="afterz-room-poster" src={details.night.poster} alt="" />
      )}
      <h3 className="az-room-title">{details.title}</h3>
      <PlanChips plan={details.plan}/>
      {role === "accepted" && <p role="status"><DoorLabel role="accepted"/></p>}
      {(details.night || details.plan) && (
        <p>
          {[
            (details.plan?.sexPositive ?? details.night?.sexPositive) && "Sex positive",
            (details.plan?.nudityOk ?? details.night?.nudityOk) && "Nudity OK",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      {role === "waitlisted" && (
        <section>
          <p>Room full. You are on the waitlist.</p>
          <button
            disabled={working || details.renewed}
            onClick={() => void action("/second", {})}
          >
            {details.renewed ? "Second please sent" : "Second please"}
          </button>
          <button disabled={working} onClick={() => void action("/leave", {})}>
            Leave waitlist
          </button>
        </section>
      )}
      <p>
        Hosted by {details.hostName} · Closes{" "}
        {new Date(details.closesAt).toLocaleString(undefined, {
          hour: "numeric",
          minute: "2-digit",
          timeZoneName: "short",
          timeZone: "America/Los_Angeles",
        })}
      </p>
      {(role === "guest" || role === "passed") &&
        (user ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (consent.valid) void action("/request", consent.payload);
            }}
          >
            {consent.fields}
            <button className="az-action az-primary" disabled={!consent.valid || working}><DoorLabel role="guest"/></button>
          </form>
        ) : (
          <div className="az-guest-entry">
            <p>Request a spot after joining. The host approves access to chat and directions.</p>
            <button className="az-action az-primary" type="button" onClick={()=>signIn("register")}>Join Zaylist</button>
            <button className="az-action" type="button" onClick={()=>signIn("login")}>Sign in</button>
          </div>
        ))}
      {role === "pending" && (
        <p role="status">
          Your request is waiting for the host.{" "}
          <button disabled={working} onClick={() => void action("/leave", {})}>
            Withdraw request
          </button>
        </p>
      )}
      {(role === "declined" || role === "revoked") && (
        <p role="status">
          {role === "declined"
            ? "The host declined your request."
            : "Your access to this gathering has ended."}
        </p>
      )}
      {role === "host" && (
        <>
          <h4><DoorLabel role="host"/></h4>
          <AfterzTextInvite id={id} title={details.title} sharePath={sharePath}/>
          {details.night && (
            <button type="button" className="az-action" onClick={() => setAround(true)}>
              Invite people around you
            </button>
          )}
          {details.capacity !== undefined && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void action("/capacity", {
                  capacity: Number(
                    new FormData(e.currentTarget).get("capacity"),
                  ),
                });
              }}
            >
              <label>
                Max Spots
                <input
                  key={details.capacity}
                  name="capacity"
                  type="number"
                  required
                  min={1}
                  max={500}
                  defaultValue={details.capacity}
                />
              </label>
              <button disabled={working}>Update room</button>
            </form>
          )}
          {(["accepted", "pending", "waitlisted"] as const).map(state => {
            const group = details.requests?.filter(guest => guest.status === state) ?? [];
            if (state === "waitlisted" && !group.length && !details.capacity) return null;
            const label = state === "accepted" ? "Accepted" : state === "pending" ? "Guest requests" : "Waitlist";
            return <section key={state} aria-label={label}>
              <h4>{label} · {group.length}{state === "accepted" && details.capacity && " / " + details.capacity}</h4>
              {group.map((guest) => (
              <div className="afterz-guest" key={guest.userId}>
                <span>
                  {guest.name}
                  {guest.interests && <small> · {guest.interests}</small>}
                  {guest.bio && <small> · {guest.bio}</small>}
                  {guest.renewed ? " · Second please" : ""}
                </span>
                {guest.status !== "accepted" && (
                  <button
                    disabled={working || guest.status === "waitlisted"}
                    onClick={() =>
                      void action("/guests/" + guest.userId, {
                        status: "accepted",
                      })
                    }
                  >
                    Accept
                  </button>
                )}
                <button
                  disabled={working}
                  onClick={() =>
                    void action("/guests/" + guest.userId, {
                      status:
                        guest.status === "accepted" ? "revoked" : "declined",
                    })
                  }
                >
                  {guest.status === "accepted" ? "Remove guest" : "Decline"}
                </button>
              </div>
              ))}
              {state === "waitlisted" && <p>When a spot opens, waitlisted guests move back to requests for approval.</p>}
            </section>;
          })}
        </>
      )}
      {inside && (
        <>
          <h4>Inside the room</h4>
          <button type="button" className="az-action az-primary" onClick={(event)=>openSheet({
            view:"chats",account:"personal",group:{kind:"AFTERZ",id,title:details.title},
          }, event.currentTarget)}>Party chat in Inbox</button>
          <AfterzPrivateLocation path={path} host={role==="host"} userId={user!.id}/>
          {role === "accepted" && (
            <button
              disabled={working}
              onClick={() => void action("/leave", {})}
            >
              Leave gathering
            </button>
          )}
          {role === "host" &&
            (confirmClose ? (
              <div>
                <p>Close the gathering and erase its chat for everyone?</p>
                <button
                  disabled={working}
                  onClick={() => void action("/close", {})}
                >
                  Close gathering
                </button>{" "}
                <button onClick={() => setConfirmClose(false)}>
                  Keep open
                </button>
              </div>
            ) : (
              <button onClick={() => setConfirmClose(true)}>
                End gathering…
              </button>
            ))}
        </>
      )}
      {user && <GatheringReport id={id} />}
      {failure && <p role="alert">{failure.replace(/^\d+:\s*/, "")}</p>}
      {around && details.night && (
        <AroundInvitePopup
          gatheringId={id}
          eventId={details.night.eventId}
          title={details.title}
          onClose={() => setAround(false)}
        />
      )}
    </section>
  );
}
export function HostForm({ select, eventId, occurrence }: { select: (id: string) => void; eventId?: number; occurrence?: string | null }) {
  const events = useEligibleAfterzEvents();
  if (eventId && events.isPending) return <p role="status">Opening host form…</p>;
  if (eventId && events.isError) return <p role="alert">Could not check this event. <button onClick={() => void events.refetch()}>Retry</button></p>;
  const event = eventId ? events.data?.find(item => item.id === eventId && item.date === occurrence) ?? null : undefined;
  return <GatheringForm select={select} event={event}/>;
}
function GatheringForm({ select, event }: { select: (id: string) => void; event?: EligibleAfterzEvent | null }) {
  const client = useQueryClient();
  const [title, setTitle] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [options, setOptions] = useState(() => event ? { ...defaultOptions, eventId: event.id, occurrence: event.date } : defaultOptions),
    [uploading, setUploading] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  return (
        <form className="afterz-host-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            setBusy(true);
            setError("");
            try {
              const { id } = await apiRequest("POST", base, {
                ...options,
                title,
                confirmed18: confirmed,
                requestId: key,
              }).then((r) => r.json());
              await Promise.all([client.invalidateQueries({ queryKey: [base] }), client.invalidateQueries({ queryKey: ["/api/afterz/nights"] })]);
              select(id);
            } catch (e) {
              setError(
                e instanceof Error
                  ? e.message
                  : "Could not create the gathering.",
              );
            }
            setBusy(false);
          }}
        >
          <label>
            Gathering title
            <input placeholder="Name your Afterz"
              value={title}
              maxLength={80}
              required
              onChange={(e) => {
                setTitle(e.target.value);
                setKey(crypto.randomUUID());
              }}
            />
          </label>
          <NightOptions
            scopedTitle={event === undefined ? undefined : event?.title ?? null}
            options={options}
            onChange={setOptions}
            onUploading={setUploading}
          />
          {!options.eventId && (
            <p>
              The link shows your name and title. Keep the address private. Closes at 6 AM Pacific.
            </p>
          )}
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              required
            />{" "}
            I’m 18 or older.
          </label>
          <button disabled={busy || uploading || !confirmed || !title.trim()}>
            {busy ? "Creating…" : "Create Afterz & invite"}
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
  );
}
