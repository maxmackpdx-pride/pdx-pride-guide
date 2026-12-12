import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, ChevronRight, Info, MapPin } from "lucide-react";
import { Link } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import AuthModal from "@/components/AuthModal";
import { useDrawerClock } from "@/components/drawers/useDrawerClock";
import NightDrawer, { useAfterzNights } from "@/components/afterz/NightDrawer";
import { base, privateRead, HostForm, readableStatus, type Gathering } from "@/components/afterz/AfterzInvitations";
import type { AfterzListing } from "@/components/afterz/AfterzNightCard";
import { useEligibleAfterzEvents, type EligibleAfterzEvent } from "@/components/afterz/NightOptions";
import { afterzWindowState } from "@shared/afterzWindow";
import { apiRequest } from "@/lib/queryClient";

const discoveryPath = "/api/afterz/discovery";
type Tab = "Host" | "Going" | "Invites" | "Info";
type Member = { id: number; username: string; displayName: string };

function GuestLists({ account }: { account: number }) {
  "use memo";
  const vip = useQuery<{members: Member[]}>({
    queryKey: ["/api/afterz/vip", account],
    queryFn: ({signal}) => privateRead("/api/afterz/vip", signal),
    gcTime: 0, retry: false,
  });
  return <div className="bn-list">
    <h3>Private VIP list</h3>
    {vip.isError ? <button type="button" className="bn-btn" onClick={() => void vip.refetch()}>Retry VIP list</button>
      : vip.isPending ? <p role="status">Opening your list…</p>
      : vip.data.members.length ? vip.data.members.map(person =>
        <Link className="bn-row" key={person.id} href={"/u/" + encodeURIComponent(person.username)}>
          {person.displayName}<ArrowUpRight aria-hidden/>
        </Link>) : <p>Add people to your VIP list from their profiles.</p>}
  </div>;
}

function PlanLater({ select }: { select: (event: EligibleAfterzEvent) => void }) {
  "use memo";
  const events = useEligibleAfterzEvents();
  return <div className="bn-list">
    <h3>Host after an event</h3>
    {events.isError ? <button type="button" className="bn-btn" onClick={() => void events.refetch()}>Retry events</button>
      : events.isPending ? <p role="status">Finding events…</p>
      : !events.data.length ? <p>No upcoming events are available for hosting yet.</p>
      : events.data.map(event => <button type="button" className="bn-row" key={event.id + "|" + event.date} onClick={() => select(event)}>
          <span>{event.title}<small>{event.date}</small></span><ChevronRight aria-hidden />
        </button>)}
  </div>;
}

function Invitation({ room, open }: { room: AfterzListing; open: () => void }) {
  "use memo";
  return <button type="button" className="bn-row bn-invite" onClick={open}>
    {room.poster && <img src={room.poster} alt="" loading="lazy" />}
    <span>
      <small>{readableStatus[room.role]}</small>
      <strong>{room.title}</strong>
      <small>Hosted by {room.hostName}{room.eventTitle && " · After " + room.eventTitle}</small>
    </span>
    <ChevronRight aria-hidden />
  </button>;
}

export default function NightAfterz() {
  "use memo";
  const { user } = useAuth();
  const { openSheet } = useInboxSheet();
  const { open } = afterzWindowState(useDrawerClock());
  const cache = useQueryClient();
  const [tab, setTab] = useState<Tab>("Host");
  const [login, setLogin] = useState(false);
  const [lists, setLists] = useState(false);
  const [room, setRoom] = useState<string | null>(null);
  const [plan, setPlan] = useState<"now" | "later" | EligibleAfterzEvent | null>(null);
  const nights = useAfterzNights();
  const mine = useQuery<Gathering[]>({
    queryKey: [base, "mine", user?.id], queryFn: ({signal}) => privateRead(base, signal),
    enabled: !!user, retry: false, refetchInterval: 15_000, gcTime: 0,
  });
  const access = useQuery<{confirmed:boolean}>({
    queryKey: [discoveryPath, user?.id], queryFn: ({signal}) => privateRead(discoveryPath, signal),
    enabled: !!user, retry: false, gcTime: 0,
  });
  const confirm = useMutation({
    mutationFn: () => apiRequest("POST", discoveryPath, {confirmed18:true}),
    onSuccess: () => Promise.all([access.refetch(), nights.refetch(), cache.invalidateQueries({queryKey:["/api/afterz/board"]})]),
  });
  const rooms = new Map<string, AfterzListing>();
  if (mine.isSuccess) for (const item of mine.data) rooms.set(item.id, item);
  if (access.data?.confirmed && nights.isSuccess) for (const item of nights.data) rooms.set(item.id, item);
  const filtered = Array.from(rooms.values()).filter(item => {
    if (item.role === "host") return tab === "Host";
    if (item.role === "accepted") return tab === "Going";
    return tab === "Invites";
  });
  function selectRoom(id: string | null) {
    setPlan(null);
    setRoom(id);
  }
  if (room) return <NightDrawer roomId={room} onRoomChange={selectRoom} showWordmark={false} />;
  const picked = typeof plan === "object" ? plan : null;
  const busy = mine.isPending || nights.isPending || access.isPending;
  const failed = mine.isError || nights.isError || access.isError;
  return <>
    <nav className="bn-tabs" aria-label="Afterz">
      {(["Host", "Going", "Invites", "Info"] as const).map(name =>
        <button key={name} type="button" aria-pressed={tab === name} aria-label={name}
          onClick={() => { setTab(name); setPlan(null); }}>
          {name === "Info" ? <Info size={19} aria-hidden/> : name}
        </button>)}
    </nav>
    {tab === "Host" && <>
      <section className="bn-orbit-card">
        <i className="bn-orbit" aria-hidden />
        <small>Afterz / 18+ · {open ? "Until 6 AM" : "Opens at 9 PM"} PT</small>
        <h2>Host an Afterz</h2>
        <p>Text friends a link. You approve each spot.</p>
        <div className="bn-actions">
          <button className="bn-btn bn-primary" type="button" onClick={() => user ? setPlan(plan === "now" ? null : "now") : setLogin(true)}>
            {plan === "now" ? "Close form" : "Host now"}
          </button>
          <button className="bn-btn" type="button" onClick={() => user ? setPlan(plan === "later" ? null : "later") : setLogin(true)}>
            {plan === "later" ? "Close events" : picked ? "Change event" : "Plan for later"}
          </button>
        </div>
      </section>
      {user && plan === "later" && <PlanLater select={setPlan}/>}
      {user && (plan === "now" || picked) && <div className="afterz-drawer bn-host">
        <HostForm key={picked ? picked.id + "|" + picked.date : "now"} eventId={picked?.id} occurrence={picked?.date} select={selectRoom} />
      </div>}
    </>}
    {tab === "Info" ? <section className="bn-list">
        <h2>Invite only</h2>
        <p>Share a private link. Your guests request a spot and you decide who gets the address.</p>
        <p>Hosting after an event? Choose Plan for later and pick the main event.</p>
      </section> : !user ? tab !== "Host" && <button type="button" className="bn-btn bn-primary" onClick={() => setLogin(true)}>Sign in to see your invites</button>
      : <>
        {tab === "Invites" && access.data?.confirmed === false && <button className="bn-btn" type="button" disabled={confirm.isPending}
          onClick={() => confirm.mutate()}>I’m 18 or older · Show event invites</button>}
        {confirm.isError && <p role="alert">Couldn’t confirm your age. Try again.</p>}
        {failed ? <button type="button" className="bn-btn" onClick={() => void Promise.all([mine.refetch(),nights.refetch(),access.refetch()])}>Retry invitations</button>
          : busy ? <p role="status">Loading your invitations…</p>
          : !filtered.length && tab !== "Host" && <p>{tab === "Going" ? "No plans yet." : "No invitations right now."}</p>}
        {filtered.map(item => <Invitation key={item.id} room={item} open={() => selectRoom(item.id)}/>)}
      </>}
    <div className="bn-actions">
      <button className="bn-btn" type="button" aria-expanded={lists} onClick={() => user ? setLists(!lists) : setLogin(true)}>VIP list</button>
      <button className="bn-btn" type="button" onClick={e => user ? openSheet({ view: "inbox", account: "personal" }, e.currentTarget) : setLogin(true)}>Inbox</button>
    </div>
    {user && lists && <GuestLists account={user.id} />}
    <Link className="bn-row" href="/map?mode=afterz"><MapPin aria-hidden />Afterz map<ArrowUpRight aria-hidden /></Link>
    {login && !user && <AuthModal onClose={() => setLogin(false)}/>}
  </>;
}
