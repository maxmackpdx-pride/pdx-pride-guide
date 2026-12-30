import { useMyGroupChats, type GroupChatRow as SharedGroupChatRow } from "@/hooks/useMyGroupChats";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import type { Gathering } from "@/components/afterz/AfterzInvitations";
import { darkPartyPath, partyMember, type DarkParty } from "@shared/zaydarkParties";
import {visibleThreads} from "../visibleThreads";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  formatClosesIn,
  formatOpensAtWall,
  formatOpensIn,
} from "@/lib/chatCountdown";
import { useInboxThreads } from "../useInboxThreads";
import type { Folder } from "../types";
import { C } from "./sheet";
import "../inbox.css";
import { inboxRoomTag } from "@/lib/rooms";

const CAT_TAG: Record<string, { label: string; color: string }> = {
  messages: { label: "MESSAGE", color: C.cyan },
  spotted: { label: "MISSED CONN", color: C.magenta },
  gigs: { label: "GIG", color: C.purple },
  gifting: { label: "GIFTING", color: C.lime },
  sellz: { label: "SELLZ", color: C.green },
  housing: { label: "My Hoüz", color: C.cyan },
  hosts: { label: "HOST", color: C.cyan },
  checkins: { label: "CHECK-IN", color: C.green },
  group: { label: "GROUP", color: C.limeSoft },
};

function tagFor(cat: string) {
  return inboxRoomTag(cat, CAT_TAG[cat] || { label: "MESSAGE", color: C.limeSoft });
}

// Private parties are listed only in Inbox. Never project these names onto the public event feed.
export type GroupChatRow = SharedGroupChatRow | (Omit<SharedGroupChatRow,"kind"> & { kind:"AFTERZ" | "ZAYDARK_PARTY" });

function groupSub(row: GroupChatRow, now: number): string {
  if (row.kind === 'OUTZ_TRIP' || row.kind === 'COMMUNITY' || row.kind === 'SCENE_GROUP' || row.kind === 'ZAYDARK_GROUP')
    return [row.muted && "Muted", row.unreadCount && row.unreadCount + " unread"].filter(Boolean).join(" · ");
  if (row.state === "BEFORE" && row.opensAt) {
    const live = formatOpensIn(row.opensAt, now);
    if (live) return live;
    const wall = formatOpensAtWall(row.opensAt);
    return wall ? `Opens ${wall}` : "Opens soon";
  }
  const left = formatClosesIn(row.closesAt, now);
  if (left && left !== "Chat closed") return `Open · ${left}`;
  return `Open now · until ${new Date(row.closesAt || 0).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
}

const openRow = (fn: () => void) => ({
    role: "button" as const,
    tabIndex: 0,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        fn();
      }
    },
  });

export function GroupChatsView({onOpen, renderRow, hideEmpty = false, matches}:{
  matches?:(row:GroupChatRow)=>boolean;
  onOpen:(row:GroupChatRow)=>void;
  renderRow?:(row:GroupChatRow, status:string, open:()=>void)=>ReactNode;
  hideEmpty?:boolean;
}) {
  const [now, setNow] = useState(() => Date.now());

  // Tick while any group chat is waiting to open so the countdown stays fun.
  const { data: shared = [], isPending: groupsLoading, isFetchedAfterMount: checked, isError: groupsFailed, refetch: retryGroups } = useMyGroupChats();
  const { user } = useAuth();
  const parties = useQuery<Gathering[]>({
    queryKey: ["/api/afterz/gatherings", "mine", user?.id],
    queryFn: async ({ signal }) => {
      const { privateRead, base } = await import("@/components/afterz/AfterzInvitations");
      return privateRead<Gathering[]>(base, signal);
    },
    enabled: !!user, retry: false, refetchInterval: 15_000, gcTime: 0, refetchOnMount: "always",
  });
  const rooms = user && parties.isFetchedAfterMount && !parties.isError ? parties.data || [] : [];
  const privateRows = rooms
    .filter(room => (room.role === "host" || room.role === "accepted") && room.closesAt > Date.now())
    .map<GroupChatRow>(room => ({
      kind: "AFTERZ", id: room.id, title: room.title, state: "OPEN", opensAt: null,
      closesAt: new Date(room.closesAt).toISOString(), href: "/map?mode=afterz&gathering=" + encodeURIComponent(room.id),
    }));
  const dark = useQuery<Pick<DarkParty,"id"|"startsAt"|"closesAt"|"going"|"role">[]>({
    queryKey: [darkPartyPath, "inbox", user?.id],
    queryFn: async ({ signal }) => {
      const { privateRead } = await import("@/components/afterz/AfterzInvitations");
      return privateRead(darkPartyPath + "?inbox=1&invites=1", signal);
    },
    enabled: !!user, retry: false, refetchInterval: 15_000, gcTime: 0, refetchOnMount: "always",
  });
  const nights = user && dark.isFetchedAfterMount && !dark.isError ? dark.data || [] : [];
  const darkRows = nights.filter(night => night.closesAt > Date.now()).map<GroupChatRow>(night=>({
    kind:"ZAYDARK_PARTY", id:night.id, state:"OPEN", opensAt:null,
    title: (partyMember(night.role)?"Private night":"Private night invite") + " · " + new Date(night.startsAt).toLocaleString("en-US",{
      month:"short", day:"numeric", hour:"numeric", minute:"2-digit", timeZone:"America/Los_Angeles",
    }) + " PT · " + night.going + " going",
    closesAt:new Date(night.closesAt).toISOString(), href:"/b?drawer=zaydark",
  }));
  // Apply search only after server membership and private invitation gates.
  const permitted = [...darkRows, ...privateRows, ...(groupsFailed ? [] : shared.filter(row =>
    checked || (row.kind!=="OUTZ_TRIP" && row.kind!=="ZAYDARK_GROUP" && row.kind!=="SCENE_GROUP")))];
  const groupChats = matches ? permitted.filter(matches) : permitted;

  const hasPreOpen = groupChats.some((g) => g.state === "BEFORE" && g.opensAt);
  useEffect(() => {
    if (!hasPreOpen) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasPreOpen]);

  const waitingForRooms = groupsLoading || (!!user && (parties.isPending || dark.isPending));
  if (hideEmpty && !waitingForRooms && !groupsFailed && !parties.isError && !dark.isError && !groupChats.length) return null;
  return (
    <div className="inbox-exp-list inbox-exp-list--spaced">
      {groupsFailed && <p role="alert">Chats unavailable. <button type="button" onClick={()=>void retryGroups()}>Retry</button></p>}
      {parties.isError && <p role="alert">Afterz unavailable. <button type="button" onClick={()=>void parties.refetch()}>Retry</button></p>}
      {dark.isError && <p role="alert">Private nights unavailable. <button type="button" onClick={()=>void dark.refetch()}>Retry</button></p>}
      {waitingForRooms && !groupChats.length && <p role="status">Loading chats…</p>}
      {!waitingForRooms && !groupsFailed && !parties.isError && !dark.isError && !groupChats.length && <div className="inbox-exp-empty">No joined chats.</div>}
      {groupChats.map((row) => {
        if (renderRow) return renderRow(row, groupSub(row, now), () => onOpen(row));
        const waiting = row.state === "BEFORE";
        return (
          <div
            key={`${row.kind}-${row.id}-${row.calendarDate || ""}`}
            className={`inbox-exp-row${waiting ? " inbox-exp-row--waiting" : ""}`}
            onClick={() => onOpen(row)}
            {...openRow(() => onOpen(row))}
          >
            <span className="inbox-exp-group-avatar">{row.kind === "ZAYDARK_PARTY" ? "ZD" : row.kind === "AFTERZ" ? "AZ" : row.kind === "BEACH" ? "RB" : row.kind === "OUTZ" ? "OZ" : row.kind === "COMMUNITY" ? "SZ" : "GC"}</span>
            <div className="inbox-exp-row__body">
              <div className="inbox-exp-row__top">
                <div className="inbox-exp-row__id">
                  <span className="inbox-exp-row__name">{row.title}</span>
                  {row.state === "OPEN" && <span className="inbox-exp-dot inbox-exp-dot--live" aria-hidden />}
                </div>
                {waiting && (
                  <span className="inbox-exp-row__countdown" aria-live="polite">
                    {formatOpensIn(row.opensAt, now) || "Soon"}
                  </span>
                )}
              </div>
              <div className="inbox-exp-row__foot">
                <span
                  className="inbox-exp-tag"
                  style={{ background: row.kind === "AFTERZ" ? "var(--day-wed)" : waiting ? C.cyan : C.limeSoft }}
                >
                  {row.kind === "ZAYDARK_PARTY" ? "ZAYDARK" : row.kind === "AFTERZ" ? "AFTERZ" : waiting ? "SOON" : "GROUP"}
                </span>
                <span className="inbox-exp-row__preview">{groupSub(row, now)}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

}

export default function PersonalView({
  folder,
  filter,
  query,
  showTags,
  tintUnread,
  onOpenThread,
}: {
  folder: Folder;
  filter: string;
  query: string;
  showTags: boolean;
  tintUnread: boolean;
  onOpenThread: (id: string) => void;
}) {
  const { threads, loading, inboxError, sentError, refetchInbox, refetchSent, archiveQuery } = useInboxThreads(null);
  const rows=visibleThreads(threads,folder,filter,query);
  if(archiveQuery.isError || (folder!=="sent" && inboxError) || (folder!=="inbox" && sentError))
    return <p role="alert">Conversations unavailable. <button onClick={()=>{void refetchInbox();void refetchSent();void archiveQuery.refetch();}}>Retry</button></p>;
  if(loading && !rows.length)return <p role="status">Loading conversations…</p>;
  if (!rows.length) return <div className="inbox-exp-empty">{folder === "deleted" ? "NO ARCHIVED CONVERSATIONS" : "NO MESSAGES HERE"}</div>;
  return (
    <>
      <div className="inbox-exp-list">
        {rows.map((t) => {
          const tag = tagFor(t.cat);
          const initial = (t.name || "?").trim().charAt(0).toUpperCase();
          const preview = t.messages[t.messages.length - 1]?.body || t.subject || "";
          const unread = t.unread && tintUnread;
          return (
            <div
              key={t.id}
              className={`inbox-exp-row${unread ? " inbox-exp-row--unread" : ""}`}
              onClick={() => onOpenThread(t.id)}
              {...openRow(() => onOpenThread(t.id))}
            >
              <div
                className="inbox-exp-avatar inbox-exp-avatar--lg"
                style={{ "--inbox-exp-ring": t.ring || C.limeSoft, "--inbox-exp-initial-color": tag.color } as CSSProperties}
              >
                <div className="inbox-exp-avatar__inner">{initial}</div>
              </div>
              <div className="inbox-exp-row__body">
                <div className="inbox-exp-row__top">
                  <div className="inbox-exp-row__id">
                    <span className="inbox-exp-row__name">{t.name}</span>
                    {t.unread && <span className="inbox-exp-dot" aria-hidden />}
                  </div>
                  <span className="inbox-exp-row__at">{t.at}</span>
                </div>
                {t.subject ? <span className="inbox-exp-row__sub">{t.subject}</span> : null}
                <div className="inbox-exp-row__foot">
                  {showTags && (
                    <span className="inbox-exp-tag" style={{ background: tag.color }}>
                      {tag.label}
                    </span>
                  )}
                  <span className="inbox-exp-row__preview">{preview}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
