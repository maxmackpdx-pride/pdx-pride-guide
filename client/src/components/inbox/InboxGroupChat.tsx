import { useChatModeration } from "@/components/ChatModeration";
import { useEventChatHistory } from "@/hooks/useEventChatHistory";
import CommunityInboxChat from './CommunityInboxChat';
import type { MemberGroupKind } from "@shared/memberGroups";
import MemberGroupChat from "./MemberGroupChat";
import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import UserAvatar from "@/components/UserAvatar";
import { memberProfileHref } from "@/lib/avatarLinks";
import AdultContentGate, { useAdultChatAck } from "@/components/AdultContentGate";
import {
  formatClosesIn,
  formatOpensAtWall,
  formatOpensIn,
} from "@/lib/chatCountdown";
import { isValidBeachId, pacificTodayDate } from "@shared/riverBrats";
import type { NudeBeachTab } from "@shared/nudeBeaches";

const DarkPartyChat = lazy(() => import("./DarkPartyChat"));
const AfterzChat = lazy(() => import("@/components/afterz/AfterzInvitations").then(m => ({ default: m.AfterzChat })));

export type InboxGroupChatTarget = {
  kind: "EVENT" | "BEACH" | "OUTZ" | "COMMUNITY" | "AFTERZ" | "ZAYDARK_PARTY" | MemberGroupKind;
  id: number | string;
  title: string;
  state?: "BEFORE" | "OPEN" | "CLOSED";
  opensAt?: string | null;
  closesAt?: string | null;
  href?: string;
  calendarDate?: string;
};

type ChatMessage = {
  id: number;
  body: string;
  createdAt: string;
  isAnonymous: boolean;
  isMine?: boolean;
  displayName?: string;
  username?: string;
  photoUrl?: string | null;
  avatarChoice?: number | null;
  avatarRing?: string | null;
};

type EventChatPayload = {
  messages: ChatMessage[];
  expiresAt: string | null;
  chatOpen: boolean;
  opensAt?: string | null;
  windowState?: "BEFORE" | "OPEN" | "CLOSED";
  isHost?: boolean;
  pinned?: { id: number; body: string } | null;
};

type BeachChatPayload = {
  messages: ChatMessage[];
  expiresAt: string | null;
  opensAt?: string | null;
  chatOpen: boolean;
};

type Props = {
  target: InboxGroupChatTarget;
  onBack: () => void;
};

/**
 * Event / beach day-room chat rendered inside the floating inbox sheet
 * (same chrome as ThreadDetail - no full-page navigation, no off-screen drawer).
 */
export default function InboxGroupChat(props: Props) {
  if (props.target.kind === "OUTZ_TRIP" || props.target.kind === "SCENE_GROUP" || props.target.kind === "ZAYDARK_GROUP") {
    return <MemberGroupChat key={props.target.id} id={String(props.target.id)}
      world={props.target.kind === "OUTZ_TRIP" ? "outz-trip" : props.target.kind === "SCENE_GROUP" ? "scenez" : "zaydark"} onBack={props.onBack}/>;
  }
  const zaydark = props.target.kind === "ZAYDARK_PARTY";
  if (props.target.kind === "AFTERZ" || zaydark) {
    return (
      <section className="inbox-group-chat afterz-drawer" data-room={zaydark ? "zaydark" : "afterz"} data-testid={zaydark ? "inbox-zaydark-party-chat" : "inbox-afterz-chat"}>
        <header className="inbox-group-chat__head">
          <button type="button" className="inbox-exp-icon-btn" onClick={props.onBack} aria-label="Back to inbox">
            <ChevronLeft size={18} />
          </button>
          <div className="inbox-group-chat__titles">
            <div className="inbox-group-chat__title-row"><span className="inbox-group-chat__title">{props.target.title}</span></div>
            <div className="inbox-group-chat__meta">{zaydark ? "ZayDark" : "Afterz"} · Private group</div>
          </div>
        </header>
        <div className="inbox-group-chat__messages">
          <AdultContentGate onDecline={props.onBack}>
            <Suspense fallback={<p role="status">Opening party chat…</p>}>
              {zaydark ? <DarkPartyChat id={String(props.target.id)}/> : <AfterzChat id={String(props.target.id)}/>}
            </Suspense>
          </AdultContentGate>
        </div>
      </section>
    );
  }
  return props.target.kind === 'COMMUNITY' ? <CommunityInboxChat title={props.target.title} slug={String(props.target.id)} onBack={props.onBack}/> : <TimedInboxGroupChat {...props}/>;
}
function TimedInboxGroupChat({ target, onBack }: Props) {
  const [body, setBody] = useState("");
  const [tick, setTick] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const isEvent = target.kind === "EVENT";
  const eventId = isEvent ? Number(target.id) : null;
  const isOutz = target.kind === "OUTZ";
  const outzId = isOutz ? String(target.id) : null;
  const beachId = !isEvent && !isOutz && isValidBeachId(String(target.id)) ? (String(target.id) as NudeBeachTab) : null;
  const beachDate = target.calendarDate || pacificTodayDate();

  const eventQuery = useEventChatHistory<EventChatPayload>(eventId, listRef);

  const beachQuery = useQuery<BeachChatPayload>({
    queryKey: ["/api/river-brats/checkins/chat", beachId, beachDate],
    queryFn: () =>
      apiRequest("GET", `/api/river-brats/checkins/chat?beach=${beachId}&date=${beachDate}`).then(r => r.json()),
    refetchInterval: 8_000,
    enabled: Boolean(beachId),
  });

  const outzQuery = useQuery<BeachChatPayload>({
    queryKey: ["/api/outz/chat", outzId],
    queryFn: () => apiRequest("GET", `/api/outz/chat?place=${encodeURIComponent(outzId!)}`).then(r => r.json()),
    refetchInterval: 8_000,
    enabled: Boolean(outzId),
  });

  const data = isEvent ? eventQuery.data : isOutz ? outzQuery.data : beachQuery.data;
  const isLoading = isEvent ? eventQuery.isLoading : isOutz ? outzQuery.isLoading : beachQuery.isLoading;
  const messages = data?.messages ?? [];
  const expiresAt = data?.expiresAt ?? target.closesAt ?? null;
  const opensAt =
    (isEvent ? eventQuery.data?.opensAt : isOutz ? outzQuery.data?.opensAt : beachQuery.data?.opensAt) ?? target.opensAt ?? null;
  const chatOpen = Boolean(data?.chatOpen);
  const acknowledged = useAdultChatAck();
  const desk = useChatModeration(
    isEvent ? `/api/events/${eventId}/chat/moderation`
      : isOutz ? `/api/outz/chat/moderation?place=${encodeURIComponent(outzId!)}`
      : `/api/river-brats/checkins/chat/moderation?beach=${beachId}`,
    chatOpen && acknowledged,messages,isEvent ? eventQuery.retry : isOutz ? outzQuery.refetch : beachQuery.refetch);
  const windowState: "BEFORE" | "OPEN" | "CLOSED" = (() => {
    if (isEvent) {
      return eventQuery.data?.windowState
        ?? target.state
        ?? (chatOpen ? "OPEN" : "CLOSED");
    }
    if (chatOpen) return "OPEN";
    if (opensAt && Date.now() < new Date(opensAt).getTime()) return "BEFORE";
    if (target.state === "BEFORE") return "BEFORE";
    return "CLOSED";
  })();
  const pinned = isEvent ? eventQuery.data?.pinned ?? null : null;
  const isHost = isEvent ? Boolean(eventQuery.data?.isHost) : false;
  // tick forces re-render for live countdown
  void tick;
  const now = Date.now();
  const opensIn = formatOpensIn(opensAt, now);
  const closesIn = formatClosesIn(expiresAt, now);
  const opensWall = formatOpensAtWall(opensAt);

  useEffect(() => {
    // 1s while waiting to open (fun countdown); slower while open.
    const ms = windowState === "BEFORE" ? 1000 : 30_000;
    const id = window.setInterval(() => setTick((t) => t + 1), ms);
    return () => window.clearInterval(id);
  }, [windowState]);

  useEffect(() => {
    const el = listRef.current;
    if (!el || isEvent) return;
    el.scrollTop = el.scrollHeight;
  }, [isEvent, messages.length]);

  const postMutation = useMutation({
    mutationFn: (text: string) => {
      if (isEvent && eventId != null) {
        return apiRequest("POST", `/api/events/${eventId}/chat`, { body: text });
      }
      if (isOutz) {
        return apiRequest("POST", "/api/outz/chat", { placeId: outzId, date: beachDate, body: text });
      }
      return apiRequest("POST", "/api/river-brats/checkins/chat", {
        beachId,
        date: beachDate,
        body: text,
      });
    },
    onSuccess: () => {
      setBody("");
      if (isEvent && eventId != null) {
        queryClient.invalidateQueries({ queryKey: ["/api/events", eventId, "chat"] });
      } else if (outzId) {
        queryClient.invalidateQueries({ queryKey: ["/api/outz/chat", outzId] });
      } else if (beachId) {
        queryClient.invalidateQueries({ queryKey: ["/api/river-brats/checkins/chat", beachId, beachDate] });
      }
    },
  });

  const metaLine =
    windowState === "BEFORE"
      ? opensIn
        ? opensIn
        : opensWall
          ? `Opens ${opensWall}`
          : isEvent
            ? "Opens 48h before doors"
            : "Opens 48h before beach day"
      : windowState === "OPEN"
        ? closesIn ?? (isEvent ? "Open now" : isOutz ? "Open while you are out there" : "Open until 10pm")
        : isEvent
          ? "Chat closed"
          : "Chat closed or locked";

  const emptyCopy =
    windowState === "BEFORE"
      ? isEvent
        ? `You're on the list. Room opens 48 hours before doors${opensIn ? ` · ${opensIn}` : ""}.`
        : `You're checked in. Beach chat opens 48h early${opensIn ? ` · ${opensIn}` : ""}.`
      : windowState === "OPEN"
        ? isEvent
          ? "Say hi. Members of this event chat can read your message."
          : isOutz
            ? "You're checked in. Say hi. Everyone heading to this place can see this."
            : "You're checked in. Say hi. Others heading out can see this until 10pm."
        : isEvent
          ? "This chat has closed."
          : isOutz
            ? "Check in at this place to unlock the room (visible check-in only)."
            : "Check in on the beach page to unlock this room (visible check-in only).";

  const badge = isEvent ? "EVENT GROUP" : isOutz ? "OUTZIDE" : "RIVER BRATS";
  const accentStyle = { "--inbox-exp-accent": isEvent ? "#19e3ff" : isOutz ? "var(--neon-orange)" : "#2BFF00" } as CSSProperties;
  const canSend = Boolean(body.trim() && chatOpen && !desk.muted && !postMutation.isPending);

  return (
    <div
      className={`inbox-group-chat inbox-group-chat--${isEvent ? "event" : isOutz ? "outz" : "beach"}`}
      data-testid="inbox-group-chat"
      style={accentStyle}
    >
      <header className="inbox-group-chat__head">
        <button type="button" className="inbox-exp-icon-btn" onClick={onBack} aria-label="Back to inbox" title="Back">
          <ChevronLeft size={18} />
        </button>
        <div className="inbox-group-chat__titles">
          <div className="inbox-group-chat__title-row">
            <span className="inbox-group-chat__title">{target.title}</span>
            {windowState === "OPEN" && <span className="inbox-exp-dot inbox-exp-dot--live" aria-hidden />}
          </div>
          <div className="inbox-group-chat__meta">
            <span className={`inbox-exp-tag inbox-group-chat__badge inbox-exp-tag--${isEvent ? "cyan" : isOutz ? "orange" : "green"}`}>
              {badge}
            </span>
            <span
              className={`inbox-group-chat__meta-line${windowState === "BEFORE" ? " inbox-group-chat__meta-line--countdown" : ""}`}
              aria-live="polite"
            >
              {metaLine}
            </span>
          </div>
        </div>
      </header>

      {windowState === "BEFORE" && (
        <div className="inbox-group-chat__countdown" role="status" aria-live="polite">
          <span className="inbox-group-chat__countdown-label">Opens in</span>
          <span className="inbox-group-chat__countdown-value">
            {(opensIn || "soon").replace(/^Opens in\s+/i, "")}
          </span>
          {opensWall ? (
            <span className="inbox-group-chat__countdown-wall">{opensWall}</span>
          ) : null}
        </div>
      )}

      <AdultContentGate onDecline={onBack}>
        {desk.panel}
        {pinned && (
          <div className="inbox-group-chat__pin">
            <span className="inbox-group-chat__pin-label">Pinned · host</span>
            <p className="inbox-group-chat__pin-body">{pinned.body}</p>
          </div>
        )}

        {isHost && (
          <p className="inbox-group-chat__host-hint">Host tools live on the event page. Chat with the room here.</p>
        )}

        <div className="inbox-group-chat__messages" ref={listRef} onScroll={eventQuery.onScroll}>
          {eventQuery.isError && <p role="alert">Could not load event chat. <button type="button" onClick={() => void eventQuery.retry()}>Retry</button></p>}
          {eventQuery.canLoadEarlier && <button type="button" disabled={eventQuery.loadingEarlier} onClick={eventQuery.earlier}>{eventQuery.loadingEarlier ? "Loading earlier messages…" : eventQuery.earlierFailed ? "Retry earlier messages" : "Load earlier messages"}</button>}
          {isLoading && <p className="inbox-group-chat__empty">Loading chat…</p>}
          {!isLoading && !eventQuery.isError && messages.length === 0 && <p className="inbox-group-chat__empty">{emptyCopy}</p>}
          {messages.map(msg => (
            <div
              key={msg.id} data-chat-id={msg.id}
              className={`inbox-group-chat__msg${msg.isMine ? " inbox-group-chat__msg--mine" : ""}`}
            >
              {!msg.isMine && (
                <UserAvatar
                  username={msg.username}
                  displayName={msg.isAnonymous ? undefined : msg.displayName}
                  photoUrl={msg.photoUrl}
                  avatarChoice={msg.avatarChoice ?? undefined}
                  avatarRing={msg.avatarRing}
                  href={msg.isAnonymous ? null : memberProfileHref(msg.username)}
                  size={28}
                />
              )}
              <div
                className={`inbox-group-chat__bubble inbox-exp-bubble${
                  msg.isMine ? " inbox-exp-bubble--self" : " inbox-exp-bubble--other"
                }`}
              >
                {!msg.isMine && (
                  <span className="inbox-group-chat__author">
                    {msg.isAnonymous ? "Anonymous" : `@${msg.username || msg.displayName}`}
                  </span>
                )}
                <p>{msg.body}</p>{desk.messageAction(msg.id)}
              </div>
            </div>
          ))}
        </div>

        <footer className="inbox-group-chat__composer inbox-exp-composer">
          <input
            className="inbox-exp-composer__input"
            value={body}
            onChange={e => setBody(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (canSend) postMutation.mutate(body.trim());
              }
            }}
            placeholder={
              chatOpen
                ? "Message the group…"
                : windowState === "BEFORE"
                  ? "Chat hasn't opened yet"
                  : "Chat closed or locked"
            }
            disabled={!chatOpen || desk.muted || postMutation.isPending}
            maxLength={500}
            data-testid="inbox-group-chat-input"
          />
          <button
            type="button"
            className={`inbox-exp-composer__send${canSend ? " is-ready" : ""}`}
            disabled={!canSend}
            onClick={() => postMutation.mutate(body.trim())}
            data-testid="inbox-group-chat-send"
          >
            Send
          </button>
        </footer>
      </AdultContentGate>
    </div>
  );
}
