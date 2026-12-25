import { useEffect, useId, useMemo, useRef, useState, type ComponentType } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { useAuth } from "@/context/AuthContext";
import AuthModal from "@/components/AuthModal";
import DockDrawer, { type DockStop } from "@/components/dock/DockDrawer";
import { apiRequest } from "@/lib/queryClient";
import { pacificCalendarDate } from "@shared/missedConnections";
import { afterzWindowState } from "@shared/afterzWindow";
import { base, GatheringReport, GatheringRoom, HostForm, privateRead, type Gathering } from "./AfterzInvitations";
import AfterzInviteFace from "@/components/invites/AfterzInviteFace";
import AfterzWordmark from "./AfterzWordmark";
import AfterzNightCard, { type AfterzListing } from "./AfterzNightCard";

export type AfterzCard = AfterzListing & {
  eventId: number; occurrence: string; eventTitle: string; venue: string; poster: string | null; vibe: string;
  glow: boolean; sexPositive: boolean; lat: number | null; lng: number | null;
};
const nightPath = "/api/afterz/nights";
const discoveryPath = "/api/afterz/discovery";
export function useAfterzNights() {
  const { user } = useAuth();
  return useQuery<AfterzCard[]>({
    queryKey: [nightPath, user?.id], queryFn: ({ signal }) => privateRead(nightPath, signal),
    enabled: !!user, retry: false, refetchInterval: 60_000, gcTime: 0,
  });
}
function useAfterzWindow(previewNow?: number) {
  const [now, setNow] = useState(Date.now);
  const clock = afterzWindowState(previewNow ?? now);
  useEffect(() => {
    if (previewNow !== undefined) return;
    const refresh = () => setNow(Date.now());
    const next = (clock.open ? clock.closesAt : clock.opensAt) - Date.now();
    const timer = window.setTimeout(refresh, Math.max(1, next));
    document.addEventListener("visibilitychange", refresh);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [clock.open, clock.opensAt, clock.closesAt, previewNow]);
  return clock.open;
}

function useInvitationList(
  personalInvites: Gathering[] | undefined,
  eventInvites: AfterzCard[] | undefined,
  eventId: number | undefined,
  occurrence: string | null,
) {
  return useMemo(() => {
    const list = new Map<string, AfterzListing>();
    for (const item of personalInvites ?? []) list.set(item.id, item);
    for (const item of eventInvites ?? []) {
      if (!eventId || (item.eventId === eventId && item.occurrence === occurrence)) list.set(item.id, item);
    }
    return { list, invitations: [...list.values()] };
  }, [personalInvites, eventInvites, eventId, occurrence]);
}

export default function NightDrawer({ roomId, onRoomChange, onBackToInvites, eventId, occurrenceDate, previewNow, sharePath, showWordmark = true, invitationCard: InvitationCard, inSubpage = false }: {
  onBackToInvites?: () => void;
  invitationCard?: ComponentType<{ night: AfterzListing; open: () => void }>; inSubpage?: boolean;
  eventId?: number; occurrenceDate?: string; showWordmark?: boolean; previewNow?: number; sharePath?: string;
  roomId?: string | null; onRoomChange?: (id: string | null) => void;
} = {}) {
  const { user } = useAuth();
  const client = useQueryClient();
  const open = useAfterzWindow(previewNow);
  const occurrence = occurrenceDate ? pacificCalendarDate(occurrenceDate) : null;
  const nights = useAfterzNights();
  const mine = useQuery<Gathering[]>({ queryKey: [base, "mine", user?.id],
    queryFn: ({ signal }) => privateRead(base, signal), enabled: !!user && !eventId, retry: false, refetchInterval: 15_000, gcTime: 0 });
  const discovery = useQuery<{ confirmed: boolean }>({ queryKey: [discoveryPath, user?.id],
    queryFn: ({ signal }) => privateRead(discoveryPath, signal), enabled: !!user, retry: false, gcTime: 0 });
  const [authTab, setAuthTab] = useState<"register" | "login" | null>(null);
  const [hostForm, setHostForm] = useState(false);
  useEffect(() => { if (user) setAuthTab(null); }, [user]);
  const shareScreen = new URLSearchParams(useSearch()).get("share")==="1";
  const [roomOpen, setRoomOpen] = useState(false);
  const [localId, setLocalId] = useState<string | null>(null);
  const id = onRoomChange ? roomId : localId;
  useEffect(() => { setRoomOpen(false); }, [id]);
  const select = onRoomChange ?? setLocalId;
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const formId = useId();
  const roomTitle = useRef<HTMLHeadingElement>(null);
  const lastTrigger = useRef<HTMLElement | null>(null);
  useEffect(() => { if (id) roomTitle.current?.focus({ preventScroll: true }); }, [id]);
  const pick = (next: string | null) => {
    setProblem("");
    setHostForm(false);
    if (next) lastTrigger.current = document.activeElement as HTMLElement;
    select(next);
    if (!next) requestAnimationFrame(() => lastTrigger.current?.focus());
  };
  const personalInvites = !eventId && mine.isSuccess ? mine.data : undefined;
  const backToInvites = onBackToInvites ?? (() => pick(null));
  const eventInvites = nights.isSuccess ? nights.data : undefined;
  const { list, invitations } = useInvitationList(personalInvites, eventInvites, eventId, occurrence);
  // Going opens the room directly. A new guest still sees the invitation before they enter.
  const current = id ? list.get(id) : undefined;
  const openRoom = current?.role === "accepted" && (current.attendanceConfirmed || shareScreen);
  const groups = [
    {title: "Hosting", items: invitations.filter(night => night.role === "host")},
    {title: "Going", items: invitations.filter(night => night.role === "accepted" && night.attendanceConfirmed)},
    {title: "Invites", items: invitations.filter(night => night.role !== "host" && !(night.role === "accepted" && night.attendanceConfirmed))},
  ];
  const refresh = () => Promise.all([eventId ? undefined : mine.refetch(), nights.refetch(), discovery.refetch()]);
  const respond = async (night: AfterzListing, yes: boolean) => {
    if (busy) return;
    if (yes) { pick(night.id); return; }
    setBusy(night.id); setProblem("");
    const path = `${base}/${encodeURIComponent(night.id)}`;

    try {
      await apiRequest("POST", path + "/leave", { pass: true });
      client.removeQueries({ queryKey: [path + "/chat"] });
      await refresh();
    } catch (e) { setProblem(e instanceof Error ? e.message : "Could not update your RSVP. Try again."); }
    setBusy(null);
  };
  return <section className="afterz-drawer" aria-label="Afterz invitations">
    {showWordmark && <AfterzWordmark/>}
    {id ? <div className="afterz-invite-sheet">
      <h3 ref={roomTitle} className="sr-only" tabIndex={-1}>Afterz invitation</h3>
      {user && !roomOpen && !openRoom && current && current.role !== "host" ? <>
        {!inSubpage && <button type="button" className="az-face-back" onClick={() => pick(null)}>Back to Afterz</button>}
        <AfterzInviteFace key={id + ":face:" + user.id} id={id} onOpenRoom={() => setRoomOpen(true)}
          onBackToInvites={backToInvites} onChanged={() => void refresh()}/>
        <GatheringReport id={id}/>
      </> : <GatheringRoom showBack={!inSubpage} key={id + ":" + user?.id} id={id} sharePath={sharePath}
        signIn={setAuthTab} done={() => pick(null)} onBackToInvites={backToInvites}/>}
    </div> : <>
      <section className="az-night-cover">
        <p className="az-night-time">18+ · {open ? "Open until 6 AM" : "Opens at 9 PM"} PT</p>
        <h3>Host an Afterz</h3>
        <p>Share a link or invite friends from your VIP list.</p>
        {user ? <button type="button" className="az-action az-primary" aria-expanded={hostForm} aria-controls={formId}
          onClick={() => setHostForm(!hostForm)}>{hostForm ? "Close form" : "Host an Afterz"}</button> :
          <div className="az-actions">
            <button type="button" className="az-action az-primary" onClick={() => setAuthTab("register")}>Join Zaylist</button>
            <button type="button" className="az-action" onClick={() => setAuthTab("login")}>Sign in</button>
          </div>}
      </section>
      {user && hostForm && <div className={InvitationCard ? "md-night-setup" : undefined} id={formId} key={user.id}><HostForm select={pick} eventId={eventId} occurrence={occurrence}/></div>}
      {user && <>
        {(nights.isError || (!eventId && mine.isError) || discovery.isError) && <p role="alert">Could not load your invitations. <button type="button" onClick={() => void refresh()}>Retry</button></p>}
        {discovery.data?.confirmed === false && <button type="button" className="afterz-discovery" disabled={busy === "discovery"} onClick={async () => {
          setBusy("discovery"); setProblem("");
          try { await apiRequest("POST", discoveryPath, { confirmed18: true }); await Promise.all([refresh(), client.invalidateQueries({queryKey:["/api/afterz/board"]})]); }
          catch { setProblem("Could not load invitations. Try again."); }
          setBusy(null);
        }}>I’m 18 or older · Show event invites</button>}
        {problem && <p role="alert">{problem}</p>}
        {(nights.isLoading || mine.isLoading) && <p role="status">Loading invites…</p>}
        {!list.size && (eventId || mine.isSuccess) && nights.isSuccess && <p className="afterz-empty">{eventId ? "No Afterz invites for this event yet." : "Open a host’s invite link to request a spot."}</p>}
        {groups.map(group => group.items.length > 0 && <section key={group.title} className="az-night-group">
          <h3>{group.title} <span>{group.items.length}</span></h3>
          {group.items.map(night => InvitationCard ? <InvitationCard key={night.id} night={night} open={() => pick(night.id)}/> :
            <AfterzNightCard key={night.id} night={night} busy={busy !== null} open={open}
              select={() => pick(night.id)} respond={yes => void respond(night, yes)}/>)}
        </section>)}
      </>}
    </>}
    {authTab && !user && <AuthModal defaultTab={authTab} onClose={() => setAuthTab(null)}/>}
  </section>;
}

export function AfterzMapDrawer() {
  const [, navigate] = useLocation();
  const search = useSearch();
  const params = new URLSearchParams(search);
  const roomId = params.get("gathering");
  const [stop, setStop] = useState<DockStop>(1);
  const change = (id: string | null) => {
    const url = new URL(window.location.href);
    url.searchParams.delete("invites");
    if (id) url.searchParams.set("gathering", id);
    else url.searchParams.delete("gathering");
    navigate(url.pathname + url.search + url.hash, { replace: true });
  };
  return <DockDrawer accent="var(--room-afterz)" stop={roomId ? 1 : stop} onStopChange={value => { if (!value && roomId) change(null); setStop(value); }}
    ariaLabel="Afterz" lipLabel="Afterz" brand={<AfterzWordmark/>}><NightDrawer showWordmark={false} roomId={roomId} onRoomChange={change}/></DockDrawer>;
}
