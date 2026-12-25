import type { AfterzPlan, GuestProfile } from "@shared/afterzPlans";
import { DoorLabel, GuestRequestStatus, PlanChips, useGuestConsent } from "./AfterzPlan";
import AfterzTextInvite from "./AfterzTextInvite";
import { VipSummary } from "./VipOptions";
import { useInboxSheet } from "@/context/InboxSheetContext";
import AfterzPrivateLocation, { showRelease } from "./AfterzPrivateLocation";
import { AddPrivateStop } from "@/components/plans/FriendPlans";
import { EditCapacity } from "./AfterzDoor";
import { ArrivalAlerts, GatheringLocation } from "@/components/GatheringLocation";
import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/queryClient";
import "./invitations.css";
import { CatalogRow } from "@/components/catalog/CatalogRow";
import { ChevronLeft, LogOut, MessageCircle } from "lucide-react";
import "./room.css";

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
export type Gathering = { attendanceConfirmed?: boolean; neighborhood?:string; houseRules?:string; entryClosed?:boolean; plan?: AfterzPlan; guestProfile?: GuestProfile; hostName: string; id: string; title: string; closesAt: number; reminded?: boolean; role: Role };
type Details = Gathering & {
  hostName: string;
  capacity?: number;
  instructions?: string;
  greeter?: boolean;
  nominated?: boolean;
  stillComing?: boolean;
  canConfirm?: boolean;
  addressReady?: boolean;
  addressReleaseAt?: number | null;
  admitted?: boolean;
  doorList?: Guest[];
  night?: {
    capacity: number;
    poster: string | null;
    eventId: number;
    occurrence: string;
    sexPositive: number;
    nudityOk: number;
  };
  renewed?: boolean;
  requests?: Guest[];
};
type Guest = {
    confirmedAt?: number;
    admittedAt?: number;
    nominated?: boolean;
    cohost?: boolean;
    userId: number | string;
    profileShared: boolean;
    username?: string;
    name: string;
    interests?: string;
    bio?: string;
    status: "pending" | "accepted" | "waitlisted";
    renewed?: number;
};
type ChatMessage = { id: number; name: string; body: string; createdAt?: number };

const messageTime = new Intl.DateTimeFormat("en-US", {
  timeZone:"America/Los_Angeles", weekday:"short", day:"numeric", month:"short",
  hour:"numeric", minute:"2-digit",
});

function AddressTiming({ id, account }: { id: string; account: number }) {
  const [open,setOpen] = useState(false);
  const path = base + "/" + encodeURIComponent(id);
  const release = useQuery({
    queryKey:[path, account, "address-timing"],
    enabled:open, retry:false, gcTime:0, staleTime:0,
    queryFn:async ({signal}) => {
      const {addressReleaseAt, entryClosed} = await privateRead<Details>(path,signal);
      return {addressReleaseAt, entryClosed};
    },
  });
  const stamp = release.data?.addressReleaseAt;
  return <div className="az-chat-timing">
    <button type="button" className="az-action" aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? "Hide address timing" : "Check address timing"}
    </button>
    {open && <p role="status">{release.isFetching ? "Checking timing…" :
      release.isError ? "Timing unavailable. Try again." :
      release.data?.entryClosed ? "Entry is closed." :
      stamp ? <>Approved guests who confirm attendance can see the address in their room from <time
        dateTime={new Date(stamp).toISOString()}>{showRelease.format(stamp)}</time>.</> :
      "The host hasn’t set a release time."}</p>}
  </div>;
}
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
export function GatheringReport({ id, zaydark = false, chat = false, messageId }: { id: string; zaydark?: boolean; chat?: boolean; messageId?: number }) {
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
        {messageId ? "Report message" : chat ? "Report this chat" : "Report this gathering"}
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
            partyMessage: messageId ? {kind:zaydark?"zd":"afterz",partyId:id,messageId} : undefined,
          }).then((response) => response.json());
          setReceipt(result.receiptId);
          setBody("");
          void client.invalidateQueries({
            queryKey: ["/api/me/report-receipts"],
          });
        } catch {
          setError(messageId ? "Message unavailable. You can still report this chat." : "Could not confirm your report. Please try again.");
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
        {messageId ? "The owner keeps this message and your note for review after the room closes."
          : "The site owner receives your note and this gathering’s link."} Replies go to your personal inbox.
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
    {!zaydark && <AddressTiming id={id} account={userId}/>}
    {chat.data.length ? <ol ref={log} className="afterz-chat" aria-label="Messages" onScroll={event => {
        const el = event.currentTarget;
        follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
      }}>
      {chat.data.map(m=><li key={m.id}><strong>{m.name}</strong>
        {!zaydark && !!m.createdAt && <time dateTime={new Date(m.createdAt).toISOString()}>
          {messageTime.format(m.createdAt)}
        </time>}{" "}{m.body}
        <div className="az-chat-report"><GatheringReport id={id} zaydark={zaydark} chat messageId={m.id}/></div>
      </li>)}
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
  onBackToInvites = done,
  showBack = true,
  sharePath = "/map",
}: {
  id: string;
  signIn: (tab: "register" | "login") => void;
  done: () => void;
  onBackToInvites?: () => void;
  showBack?: boolean;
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
  const consent = useGuestConsent(room.data?.guestProfile, user?.displayName || user?.username, room.data?.houseRules, room.data?.hostName);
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
  const roomRef = useRef<HTMLElement>(null);
  const attending = inside && role === "accepted" && !!room.data?.attendanceConfirmed;
  useEffect(() => {
    // An addressed invitation is its own reading surface. The release timer never resets it.
    const drawer = roomRef.current?.closest(".mobile-home__body");
    if (drawer) drawer.scrollTop = 0;
  }, [attending, id, room.isPending]);
  const back = showBack && <button type="button" className="az-room-back" aria-label="Back to Afterz" onClick={done}>
    <ChevronLeft size={20} aria-hidden/>
  </button>;
  if (room.isPending) return <div className="az-opening">{back}<p role="status">Opening invitation…</p></div>;
  if (room.isError || !room.data)
    return (
      <div className="az-opening">{back}
        <p role="alert">{room.error?.message || "Gathering unavailable."}{" "}
          <button type="button" onClick={() => void room.refetch()}>Retry</button>
        </p>
      </div>
    );
  const details = room.data;
  const canEnter = !details.entryClosed || role==="host" || details.greeter;
  const admit = (guest:Guest) => guest.admittedAt ? <small>Admitted</small>
    : details.plan?.door && !details.entryClosed && Date.now()>=details.plan.door.startsAt
      ? <button disabled={working} onClick={()=>void action("/admit",{guest:guest.userId})}>Mark admitted</button> : null;
  const guestView = attending && canEnter;
  const roomActions = inside && <div className="az-room-actions">
    <CatalogRow icon={MessageCircle} title="Party chat" detail="Room members only"
      aria-label="Party chat in Inbox" onClick={(event) => openSheet({
        view:"chats", account:"personal", group:{kind:"AFTERZ",id,title:details.title},
      }, event.currentTarget)}/>
    {canEnter && details.plan?.door && <AddPrivateStop gatheringId={id}/>}
    {role === "accepted" && <button type="button" className="az-room-leave"
      disabled={working} onClick={() => void action("/leave", {})}>
      <LogOut aria-hidden size={20}/> Leave gathering
    </button>}
  </div>;
  return (
    <section className="afterz-room" ref={roomRef} data-role={role} data-going={guestView || undefined}>
      <header className="az-room-heading">
        {back}
        <div>
          <span>{attending ? "Going" : role === "host" ? "Hosting" : role === "guest" ? "Invitation" : readableStatus[details.role]}  /  Private room</span>
          <h3 className="az-room-title">{details.title}</h3>
        </div>
      </header>
      {guestView && <AfterzPrivateLocation path={path} host={false} userId={user!.id}
        neighborhood={details.plan?.door?.neighborhood || details.neighborhood}
        instructions={details.instructions}>
        {roomActions}
      </AfterzPrivateLocation>}
      {guestView && <h4 className="az-room-further">Room details</h4>}
      {details.night?.poster && (
        <img className="afterz-room-poster" src={details.night.poster} alt="" />
      )}
      <PlanChips plan={details.plan}/>
      {!details.plan?.door && details.neighborhood && <p>{details.neighborhood}</p>}
      {details.entryClosed && <p role="status">Entry is closed.</p>}
      {details.houseRules && role!=="guest" && role!=="passed" &&
        <details className="az-host-door"><summary>House rules</summary><p>{details.houseRules}</p></details>}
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
            disabled={working || details.renewed || details.entryClosed}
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
      {!details.entryClosed && (role === "guest" || role === "passed") &&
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
            <p>Request a spot. Once approved, confirm attendance to see the address starting 24 hours before the night.</p>
            <button className="az-action az-primary" type="button" onClick={()=>signIn("register")}>Join Zaylist</button>
            <button className="az-action" type="button" onClick={()=>signIn("login")}>Sign in</button>
          </div>
        ))}
      {(role === "pending" || role === "declined" || role === "revoked") && (
        <GuestRequestStatus role={role} onBackToInvites={onBackToInvites}
          working={working} withdraw={() => void action("/leave", {})}>
          {!details.entryClosed && <ArrivalAlerts/>}
        </GuestRequestStatus>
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
          {details.capacity !== undefined && <EditCapacity key={details.capacity} capacity={details.capacity}
            placeType={details.plan?.door?.placeType??"house"} working={working} save={capacity=>void action("/capacity",{capacity})}/>}
          {details.requests?.some(g=>g.status==="accepted") && <p>
            {details.requests.filter(g=>g.confirmedAt).length} confirmed · {details.requests.filter(g=>g.admittedAt).length} admitted
          </p>}
          <nav className="afterz-list-jumps" aria-label="Guest list sections">
            {(["pending", "accepted", "waitlisted"] as const).map((state, index) => {
              const count = details.requests?.filter(guest => guest.status === state).length ?? 0;
              if (state === "waitlisted" && !count && !details.capacity) return null;
              return <button key={state} type="button" className="az-action" onClick={() => {
                const section = document.getElementById("afterz-guests-" + id + "-" + state);
                section?.focus({preventScroll:true});
                section?.scrollIntoView({block:"start"});
              }}>
                {state === "pending" && count > 0 && <span key={count} className="ui-request-cue" aria-hidden />}
                {["Requests","Accepted","Waitlist"][index]} · {count}
              </button>;
            })}
          </nav>
          {(["pending", "accepted", "waitlisted"] as const).map(state => {
            const group = details.requests?.filter(guest => guest.status === state) ?? [];
            if (state === "waitlisted" && !group.length && !details.capacity) return null;
            const label = state === "accepted" ? "Accepted" : state === "pending" ? "Guest requests" : "Waitlist";
            return <section key={state} id={"afterz-guests-" + id + "-" + state} tabIndex={-1} className="afterz-guest-section" aria-label={label}>
              <h4>{label} · {group.length}{state === "accepted" && details.capacity && " / " + details.capacity}</h4>
              {group.map((guest) => (
              <div className="afterz-guest" key={guest.userId}>
                <span>
                  {guest.profileShared && guest.username
                    ? <Link href={"/u/" + encodeURIComponent(guest.username)}>{guest.name}</Link>
                    : guest.name}
                  <small> · {guest.profileShared ? "Profile shared" : guest.bio || guest.interests ? "ZayDark card" :
                    typeof guest.userId === "string" ? "Alias only" : "Name only"}</small>
                  {guest.interests && <small> · {guest.interests}</small>}
                  {guest.bio && <small> · {guest.bio}</small>}
                  {guest.renewed ? " · Second please" : ""}
                  {guest.confirmedAt && " · Confirmed"}{guest.cohost && " · Greeter"}{guest.nominated && " · Greeter invited"}
                </span>
                {guest.status === "accepted" && <>
                  {admit(guest)}
                  {guest.cohost || guest.nominated ?
                    <button disabled={working} onClick={()=>void action("/cohost",{action:"remove"})}>
                      {guest.cohost ? "Remove greeter" : "Cancel greeter invite"}
                    </button> :
                    !details.entryClosed && details.plan?.door && !details.requests?.some(g=>g.nominated || g.cohost) &&
                    <button disabled={working} onClick={()=>void action("/cohost",{action:"invite",guest:guest.userId})}>
                      Invite as greeter
                    </button>}
                </>}
                {guest.status !== "accepted" && (
                  <button
                    disabled={working || guest.status === "waitlisted" || details.entryClosed}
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
          {role==="accepted" && details.canConfirm && <section className="az-host-door">
            <h4>{!details.attendanceConfirmed ? "Confirm attendance" : details.stillComing ? "You’re going" : "Still coming?"}</h4>
            {!details.attendanceConfirmed && <p>You’re approved. Confirm to see the address starting 24 hours before the night.</p>}
            <button type="button" className="az-action az-primary" disabled={working || details.stillComing}
              onClick={()=>void action("/confirm",{})}>{details.stillComing?"Confirmed":details.attendanceConfirmed?"Yes, I’m coming":"I’m going"}</button>
          </section>}
          {role==="accepted" && details.nominated && !details.entryClosed && <section className="az-host-door">
            <h4>Help at the door?</h4>
            <p>As cohost you can check approved guests in and see locations guests choose to share.</p>
            <button disabled={working} onClick={()=>void action("/cohost",{action:"accept"})}>Accept greeter invite</button>
            <button disabled={working} onClick={()=>void action("/cohost",{action:"remove"})}>Decline</button>
          </section>}
          {details.greeter && <section aria-label="Door list">
            <h4>Door list</h4>
            {details.doorList?.filter(g=>!g.cohost).map(guest=><div key={guest.userId} className="afterz-guest">
              <span>{guest.name}{guest.confirmedAt && " · Confirmed"}</span>
              {admit(guest)}
            </div>)}
            <button disabled={working} onClick={()=>void action("/cohost",{action:"remove"})}>Step down as greeter</button>
          </section>}
          {details.addressReady && details.plan?.door && !details.entryClosed && (!details.admitted || details.greeter) &&
            <GatheringLocation kind="afterz" roomId={details.id} viewer={role==="host" || details.greeter ? "host" : "guest"}/>}
          {role === "host" && <AfterzPrivateLocation path={path} host userId={user!.id}
            neighborhood={details.plan?.door?.neighborhood || details.neighborhood}
            instructions={details.instructions} entryClosed={details.entryClosed}/>}
          {role === "host" && details.instructions && <div className="az-host-door"><h4>Door instructions</h4><p>{details.instructions}</p></div>}
          {!guestView && roomActions}
          {role === "host" &&
            (confirmClose ? (
              <div>
                <p>Close this room? Chat disappears. Reported messages stay with the owner for review.</p>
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
          <VipSummary/>
          {!options.eventId && (
            <p>
              The link shows your name and title. Keep the address private. Closes by 6 AM Pacific.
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
