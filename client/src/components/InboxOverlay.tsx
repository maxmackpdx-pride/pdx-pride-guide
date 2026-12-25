import Exchanges from "./glitz/Exchanges";
import { InboxLanes } from "@/components/inbox/InboxLanes";
import { apiRequest } from "@/lib/queryClient";
import { toast } from "@/hooks/use-toast";
import WorkActivity from "./hub/WorkActivity";
import {ImportDeviceArchive} from "./inbox/useThreadArchive";
import { ArrowRight } from "lucide-react";
import { decisionActionLabel, decisionHref, isDecisionContext } from "@shared/decisionInbox";
import { useHubAccess } from "@/components/hub/useHubAccess";
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { SlidersHorizontal, ChevronDown, Search, ChevronLeft, Archive } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import * as Tabs from "@radix-ui/react-tabs";
import HeaderDropdown from "@/components/ui/header-dropdown";
import { useInboxThreads } from "@/components/inbox/useInboxThreads";
import { useAdminGuideThreads } from "@/components/inbox/useAdminGuideThreads";
import type { QueueFolder, Thread, LineupDecision, MizzedAction, ThreadReveal } from "@/components/inbox/types";
import { C } from "@/components/inbox/panel/sheet";
import ThreadAvatar from "@/components/inbox/ThreadAvatar";
import MemberStatsView from "@/components/inbox/panel/MemberStatsView";
import {GroupChatsView} from "@/components/inbox/panel/PersonalView";
import type { GroupChatRow } from "@/components/inbox/panel/PersonalView";
import AdminMessagesView from "@/components/inbox/panel/AdminMessagesView";
import QueueView from "@/components/inbox/panel/QueueView";
import PostsView from "@/components/inbox/panel/PostsView";
import StatsView from "@/components/inbox/panel/StatsView";
import InboxGroupChat, { type InboxGroupChatTarget } from "@/components/inbox/InboxGroupChat";
import { MessageBubbleWithReactions } from "@/components/inbox/MessageReactions";
import { DeliveryNotices, PrivateDrafts } from "./inbox/InboxRecovery";
import CohostInvitePanel from "@/components/inbox/CohostInvitePanel";
import { parseCohostInviteThread } from "@shared/cohostInvite";
import { eventIdFromInboxContext } from "@/lib/inboxContext";
import EventzExpanded from "@/components/events/EventzExpanded";
import AuthModal from "@/components/AuthModal";
import type { EventListing } from "@shared/multiDayEvents";
import type { MessageReactionCode } from "@shared/messageReactions";
import { isLocalDemo } from "@/lib/localDemo";
import "@/components/inbox/inbox.css";
import "@/components/inbox/message-reactions.css";
import "@/components/inbox/inbox-dropdown.css";

import "./inbox/InboxMessages.css";
import { NewMessage, ReplyComposer } from "./inbox/NewMessage";
import { MemberAlerts, MemberInboxHeader, MemberMessages, PeerHandle, conversations, memberRows, renderMemberGroup, groupMatches, type MailFolder } from "./demo-b/MemberInbox";

type View = "inbox" | "chats" | "posts" | "stats" | "alerts";
type Account = "personal" | "admin" | "owner";

type InboxOverlayProps = {
  open: boolean;
  trigger: RefObject<HTMLElement | null>;
  onClose: () => void;
  onNavigate?: () => void;
  initialView?: View;
  initialAccount?: Account;
  initialQueueFolder?: "active" | "inbox";
  initialQueueBucket?: string;
  initialQueueItem?: string;
  initialThreadId?: string | null;
  initialGroup?: InboxGroupChatTarget;
  cardPortal?: HTMLElement | null;
  drawerHost?: HTMLElement | null;
  showGuestPanel?: boolean;
};

const ACCOUNTS: Array<[Account, string, string]> = [
  ["personal", "Personal", C.limeSoft],
  ["admin", "Admin", C.cyan],
  ["owner", "Owner", C.purple],
];

function StaffFolders({account, folder, count, unread, choose, navigate}: {
  account: "admin" | "owner";
  folder: QueueFolder;
  count: number;
  unread: number;
  choose: (value: QueueFolder) => void;
  navigate: (href: string) => void;
}) {
  const {user} = useAuth();
  const {canPush} = useHubAccess();
  const owner = account === "owner";
  const go = (value: string) => {
    if (value === "team" && user?.canManageTeam) return navigate("/admin?tab=team");
    if (value === "push" && user?.canPush) return navigate("/admin?tab=push");
    if (value === "events" && canPush) return navigate("/hub?tab=work&tool=push");
    if (value === "guide" && owner && user?.isPrimaryOwner) {
      window.open("https://maxmackpdx-pride.github.io/zaylist-design-system/", "_blank", "noopener,noreferrer");
      return;
    }
    if (value === "active" || value === "completed" ||
        (!owner && (value === "inbox" || value === "sent" || value === "archived"))) choose(value);
  };
  return (
    <div className="inbox-exp-chrome-pad inbox-dropdown__staff">
      <select aria-label={owner ? "Owner folders and tools" : "Admin folders and tools"}
        value={folder} onChange={e=>go(e.target.value)}>
        <optgroup label={owner ? "Owner inbox" : "Shared inbox"}>
          <option value="active">{owner ? "Open cases" : "Review queue"} ({count})</option>
          {!owner && <option value="inbox">Guide mail ({unread} unread)</option>}
          {!owner && <option value="sent">Sent mail</option>}
          {!owner && <option value="archived">My archive</option>}
          <option value="completed">Decision history</option>
        </optgroup>
        {(user?.canManageTeam || user?.canPush || canPush || owner) &&
          <optgroup label="Tools">
            {user?.canManageTeam && <option value="team">Manage team</option>}
            {user?.canPush && <option value="push">Site notifications</option>}
            {canPush && <option value="events">Event updates</option>}
            {owner && <option value="guide" data-testid="owner-design-guide-link">Design guide ↗</option>}
          </optgroup>}
      </select>
      <button type="button" onClick={()=>navigate("/hub?tab=admin&from=inbox&account="+account)}>
        Hub admin <ArrowRight size={15} aria-hidden />
      </button>
    </div>
  );
}

const FILTERS: Array<[string, string, string]> = [
  ["all", "All", C.lime],
  ["spotted", "MIZZED CONNECTION", C.magenta],
  ["gigs", "GIGZ", C.purple],
  ["gifting", "GIFTZ", C.lime],
  ["sellz", "SELLZ", C.green],
  ["housing", "My Hoüz", C.cyan],
  ["hosts", "Hosts", C.cyan],
  ["checkins", "Check-ins", C.green],
];

type HousingThreadGate = {
  requestId: number;
  kind: string;
  role: "requester" | "recipient";
  accepted: boolean;
  pending: boolean;
  awaiting: boolean;
  canNudge: boolean;
};

export default function InboxOverlay({ open, trigger, onClose, onNavigate = onClose, initialView, initialAccount, initialThreadId, initialGroup, cardPortal, drawerHost, showGuestPanel, initialQueueFolder, initialQueueBucket, initialQueueItem }: InboxOverlayProps) {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const worldPanel = Boolean(drawerHost?.hasAttribute("data-discovery"));
  const [composing,setComposing] = useState<string|null>(null);
  const [draftsOpen,setDraftsOpen] = useState(false);
  const [lane,setLane] = useState<"answer" | "asks" | "messages" | null>(null);
  const returnFocus = useRef<string|null>(null);
  const [find,setFind] = useState(false);
  const queryClient = useQueryClient();
  const inboxRefreshing = useIsFetching({ queryKey: ["/api/messages/inbox"] });
  const [view, setView] = useState<View>("inbox");
  const channel = view==="chats" ? "inbox" : view;
  const [selectedAccount, setAccount] = useState<Account>("personal");
  const [folder, setFolder] = useState<MailFolder>("all");
  const [queueWorkFilter, setQueueWorkFilter] = useState("all");
  const [queueFolder, setQueueFolder] = useState<QueueFolder>("active");
  const [filter, setFilter] = useState("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [openEvent, setOpenEvent] = useState<EventListing | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeGroup, setActiveGroup] = useState<InboxGroupChatTarget | null>(null);
  const [showAuth, setShowAuth] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);

  const isAdmin = Boolean(user?.isAdmin || user?.isSuperAdmin);
  /** Owner desk is primary owner only (@tucker_pdmax), not other admins/super-admins. */
  const isOwner = isAdmin && Boolean(user?.isPrimaryOwner);
  const account = (selectedAccount === "admin" && !isAdmin) || (selectedAccount === "owner" && !isOwner)
    ? "personal" : selectedAccount;
  const adminMailActive = isAdmin && account === "admin" && (queueFolder === "inbox" || queueFolder === "sent" || queueFolder === "archived");

  const {
    threads,
    loading:loadingThreads, archiveQuery, inboxError, sentError, refetchInbox, refetchSent,
    activeLoading, activeAvailable, activeError, retryActive,
    sendMessage,
    toggleReaction,
    setRead,
    archive,
    unarchive,
    shareIdentity, resolvedThreadId,
    resolveLineup,
  } = useInboxThreads(adminMailActive ? null : activeId);
  const {
    threads: adminThreads,
    sendMessage: sendAdminGuideMessage,
    toggleReaction: toggleAdminGuideReaction,
    setRead: setAdminGuideRead,
    archive: archiveAdminGuide,
    unarchive: unarchiveAdminGuide,
    markAllRead: markAllAdminGuideRead,

    unreadCount: adminGuideUnread,
    loading: adminGuideLoading,
    listError: adminGuideError,
    retry: retryAdminGuide,
  } = useAdminGuideThreads(adminMailActive ? activeId : null, isAdmin);
  const [markingGuideAllRead, setMarkingGuideAllRead] = useState(false);

  const activeThread = activeId
    ? (adminMailActive
        ? adminThreads.find((t) => t.id === activeId)
        : threads.find((t) => t.id === activeId)) ?? null
    : null;

  const housingThread = Boolean(
    activeThread && !adminMailActive && (activeThread.cat === "housing" || activeThread.contextType === "HOUSING"),
  );
  const { data: housingGate = null, isLoading: housingGateLoading, isError:housingGateError, refetch:reloadHousingGate } = useQuery<HousingThreadGate | null>({
    queryKey: ["/api/housing/requests/by-thread", activeId, user?.id],
    enabled: housingThread && !!activeId,
    queryFn: async () => {
      const r = await fetch(`/api/housing/requests/by-thread/${encodeURIComponent(activeId!)}`, { credentials: "include" });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error("Could not load housing request");
      return r.json();
    },
  });
  const housingComposerLocked = Boolean(
    housingThread && (housingGateLoading || housingGateError || (housingGate && !housingGate.accepted)),
  );

  const { data: pendingAdmin = { count: 0, queueCount: 0, ownerCount: 0, guideUnread: 0, adminBadge: 0 } } = useQuery<{
    count: number;
    queueCount?: number;
    ownerCount?: number;
    guideUnread?: number;
    adminBadge?: number;
  }>({
    queryKey: ["/api/admin/pending-count", user?.id],
      queryFn: async () => (await apiRequest("GET", "/api/admin/pending-count")).json(),
      enabled: isAdmin,
    refetchInterval: 90_000,
  });

  useEffect(() => {
    if (!filterOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!filterRef.current?.contains(e.target as Node)) setFilterOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [filterOpen]);

  useEffect(() => {
    setActiveId(null);
    setActiveGroup(null);
    setDraftsOpen(false);
    setLane(null);
    returnFocus.current = null;
    if (!open) {
      setView("inbox");
      setAccount("personal");
      setFolder("all");
      setQueueFolder("active");
      setFilter("all");
      setFilterOpen(false);
      setQuery("");
      return;
    }
    setFind(false);
    setComposing(null);
    setView(initialView ?? "inbox");
    if (initialAccount) {
      const permitted = initialAccount === "personal" || (initialAccount === "admin" && isAdmin) || (initialAccount === "owner" && isOwner);
      setAccount(permitted ? initialAccount : "personal");
    } else if (isAdmin && (pendingAdmin.count || 0) > 0) {
      setAccount("admin");
    } else if (isOwner && (pendingAdmin.ownerCount || 0) > 0) {
      setAccount("owner");
    } else {
      setAccount("personal");
    }
    setFolder("all");
    setQueueFolder(initialAccount==="admin" && isAdmin ? initialQueueFolder ?? "active" : "active");
    setQueueWorkFilter("all");
    setFilter("all");
    setFilterOpen(false);
    setQuery("");
  // Counts select a starting account only when opening; polling must never reset a draft.
  }, [open, initialView, initialAccount, initialQueueFolder, initialQueueBucket, initialQueueItem, isAdmin, isOwner]);

  // After the reset above, so a thread passed in (the /inbox?thread= door, a
  // notification row) is the one that opens.
  useEffect(() => {
    if (!open || !initialThreadId) return;
    setView("inbox");
    setAccount("personal");
    setComposing(null);
    setLane("messages");
    setDraftsOpen(false);
    setActiveId(initialThreadId);
  }, [open, initialThreadId]);

  useEffect(() => {
    if (!open || !activeId || !resolvedThreadId || activeId === resolvedThreadId) return;
    setActiveId(resolvedThreadId);
    const url = new URL(window.location.href);
    if (url.searchParams.get("thread") === activeId) {
      url.searchParams.set("thread", resolvedThreadId);
      setLocation(url.pathname + url.search + url.hash, {replace:true, state:window.history.state});
    }
  }, [open, activeId, resolvedThreadId, setLocation]);

  useEffect(() => {
    setActiveGroup(null);
  }, [account]);

  useEffect(() => {
    if (view !== "chats") setActiveGroup(null);
    if (view !== "inbox") setActiveId(null);
  }, [view]);

  const arrivedAtGroup = useRef<InboxGroupChatTarget | null>(null);
  useEffect(() => {
    if (!open || !initialGroup) { arrivedAtGroup.current = null; return; }
    if (view !== "chats" || account !== "personal" || arrivedAtGroup.current === initialGroup) return;
    arrivedAtGroup.current = initialGroup;
    setComposing(null);
    setActiveGroup(initialGroup);
  }, [open, initialGroup, view, account]);

  // Only refresh live personal conversations while this drawer is visible.
  useEffect(()=>{
    if (!open || !user || account!=="personal" || channel!=="inbox" || composing || activeGroup) return;
    const poll=()=>{
      if(document.hidden)return;
      const keys=activeId ? [["/api/messages/thread",activeId,user.id]] :
        [["/api/messages/inbox",user.id],["/api/messages/sent",user.id]];
      for(const queryKey of keys)void queryClient.refetchQueries({queryKey,type:"active"},{cancelRefetch:false});
    };
    const timer=window.setInterval(poll,activeId?5000:12000);
    document.addEventListener("visibilitychange",poll);
    return ()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",poll);};
  },[open,user,account,channel,composing,activeId,activeGroup,queryClient]);

  // A list preview cannot authorize a detail view. Wait for the thread and
  // archive gates before acknowledging a read, including on notification links.
  const personalThread = account === "personal" && channel === "inbox" && !!activeId;
  const lastRead = useRef<number | null>(null);
  useEffect(() => {
    if (!open || !personalThread) { lastRead.current = null; return; }
    if (!activeAvailable || loadingThreads || archiveQuery.isError || !activeThread?.unread ||
        activeThread.archived || !activeThread.latestMessageId || activeThread.latestMessageId === lastRead.current) return;
    lastRead.current = activeThread.latestMessageId;
    void setRead(activeThread.id, false).catch(()=>{ lastRead.current = null; });
  }, [open,personalThread,activeAvailable,loadingThreads,archiveQuery.isError,activeThread,setRead]);

  useEffect(()=>{
    if (activeId || !returnFocus.current || !open || draftsOpen || loadingThreads) return;
    const selector = '[data-thread-id="' + CSS.escape(returnFocus.current) + '"]';
    document.querySelector<HTMLElement>("#inbox-panel " + selector)?.focus();
    returnFocus.current = null;
  }, [activeId,open,draftsOpen,loadingThreads]);
  if (!open) return null;

  // Local preview shares the same frame and keeps real messages behind sign-in.
  if (!user) {
    if (!showGuestPanel && !isLocalDemo()) return null;
    return <>
      <HeaderDropdown portalContainer={cardPortal ?? drawerHost} open={open} onOpenChange={next => { if (!next) onClose(); }} trigger={trigger} triggerSelector="[data-inbox-open-trigger]" id="inbox-panel" title="Inbox" description="Your messages and posts." className={`inbox-overlay inbox-dropdown b-inbox dock-inbox${worldPanel ? " b-inbox--world" : ""}`}>
        <Tabs.Root value={channel} onValueChange={value => setView(value as View)} className="inbox-dropdown__reader">
          <MemberInboxHeader close={onClose} channel={channel} worldPanel={worldPanel}/>
          <Tabs.Content value={channel} className="hub-reader__state">
            <p>Sign in to open {channel === "alerts" ? "notifications" : "chats"}.</p>
            <button type="button" className="hub-reader__action pdx-glass-rebind" data-testid="inbox-demo-login" onClick={() => setShowAuth(true)}>Log in / Join</button>
          </Tabs.Content>
        </Tabs.Root>
      </HeaderDropdown>
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} defaultTab="login" />}
    </>;
  }

  const messages = () => {setLane("messages");setDraftsOpen(false);};
  const resumeCompose = (id: string) => {messages();setFilterOpen(false);setComposing(id);};
  const beginCompose = () => resumeCompose(crypto.randomUUID());
  const toggleFind = () => {
    messages();
    if (find) {setFolder("all");setFilter("all");setQuery("");setFilterOpen(false);}
    setFind(!find);
  };

  const inboxActive = channel === "inbox";
  const personalActive = inboxActive && account === "personal";
  const cohostInvite = personalActive ? parseCohostInviteThread(activeThread?.id) : null;
  const searchVisible = inboxActive && adminMailActive;
  const visibleAccounts = ACCOUNTS.filter(([id]) => id === "personal" || (id === "admin" && isAdmin) || (id === "owner" && isOwner));

  const active = threads.filter((t) => !t.archived);
  const accountUnread: Record<Account, number> = {
    personal: active.filter((t) => t.folder === "inbox" && t.unread).length,
    admin: pendingAdmin.adminBadge ?? (pendingAdmin.queueCount ?? pendingAdmin.count ?? 0) + (pendingAdmin.guideUnread ?? adminGuideUnread),
    owner: isOwner ? pendingAdmin.ownerCount || 0 : 0,
  };
  const listRows = memberRows;
  const folderCount = (f: MailFolder) => listRows(threads,f,filter,query).length;
  const catCount = (id:string) => listRows(threads,folder,id,query).length;
  const activeFilterLabel = (FILTERS.find((f) => f[0] === filter)?.[1] || "All").toUpperCase();

  // Open in place without discarding a filter or the source drawer.
  const openThread = (id: string) => {
    if (!adminMailActive) messages();
    setView("inbox");
    setActiveGroup(null);
    setActiveId(id);
    if (adminMailActive) void setAdminGuideRead(id);
  };
  const closeThread = () => {
    if (!adminMailActive) {
      messages();
      returnFocus.current = activeId;
    }
    setActiveId(null);
    if (initialThreadId && /^\/inbox\/?$/.test(window.location.pathname)) {
      const url = new URL(window.location.href);
      url.searchParams.delete("thread");
      setLocation(url.pathname + url.search + url.hash, { replace:true, state:window.history.state });
    }
  };
  const openGroup = (row: GroupChatRow) => {
    messages();
    setView("chats");
    setActiveId(null);
    setActiveGroup({
      kind: row.kind,
      id: row.id,
      title: row.title,
      state: row.state,
      opensAt: row.opensAt,
      closesAt: row.closesAt,
      href: row.href,
      calendarDate: row.calendarDate,
    });
  };
  const closeGroup = () => { messages(); setActiveGroup(null); };
  const detailOpen = Boolean(personalThread || (inboxActive && activeThread) || (view==="chats" && activeGroup));
  const refresh = () => {
    if(activeId && !adminMailActive)void queryClient.invalidateQueries({queryKey:["/api/messages/thread",activeId,user.id]});
    void queryClient.invalidateQueries({queryKey:["/api/chats/mine",user.id]});
    void queryClient.invalidateQueries({queryKey:["/api/afterz/gatherings","mine",user.id]});
    for (const key of ["/api/messages/inbox", "/api/messages/sent", "/api/messages/unread-count",
      ...(isAdmin ? ["/api/admin/pending-count","/api/admin/queue"] : []),
      ...(isOwner ? ["/api/admin/feedback","/api/admin/business-logo-requests"] : [])]) void queryClient.invalidateQueries({ queryKey: [key] });
  };
  const navigateFromSheet = (href: string, listing?: string) => {
    onNavigate();
    setLocation(href, {state:{fromDrawer:true, ...(listing ? {inboxDraft:listing} : {})}});
  };

  return (
    <>
      <HeaderDropdown portalContainer={cardPortal ?? drawerHost} open={open} onOpenChange={next => { if (!next) onClose(); }} trigger={trigger} triggerSelector="[data-inbox-open-trigger]" id="inbox-panel" title="Inbox" description={isAdmin ? "Your messages, posts and staff tools." : "Your messages and posts."} className={`inbox-overlay inbox-dropdown b-inbox dock-inbox${worldPanel ? " b-inbox--world" : ""}${detailOpen || composing || find ? " b-inbox--working" : ""}`} actionContext={account === "owner" ? "owner" : account === "admin" ? "admin" : "hub"}>
        <Tabs.Root value={channel} onValueChange={value => {
          setView(value as View);setComposing(null);setFilterOpen(false);setDraftsOpen(false);
        }} className="inbox-dropdown__reader">
        <MemberInboxHeader close={onClose} refreshing={inboxRefreshing>0} refresh={refresh} channel={channel} worldPanel={worldPanel}
          compose={worldPanel && personalActive && !detailOpen && !draftsOpen && !composing ? beginCompose : undefined}/>

        {/* account tabs (inbox only) */}
        {inboxActive && !detailOpen && !draftsOpen && !composing && visibleAccounts.length > 1 && (
          <div className="inbox-exp-chrome-pad">
            <div className="inbox-exp-seg-tray">
              {visibleAccounts.map(([id, label]) => {
                const act = account === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={act}
                    aria-label={accountUnread[id] ? label+" ("+accountUnread[id]+")" : label}
                    className={`inbox-exp-seg-tray__btn${act ? " is-active" : ""}`}
                    onClick={() => {setAccount(id);setQueueFolder("active");setQueueWorkFilter("all");setFilter("all");setFolder("all");setQuery("");}}
                  >
                    {accountUnread[id] > 0 && (
                      <span
                        aria-hidden="true"
                        className={`inbox-exp-seg-tray__badge inbox-exp-seg-tray__badge--${id}`}
                      >
                        {accountUnread[id] > 99 ? "99+" : accountUnread[id]}
                      </span>
                    )}
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* personal toolbar: received/sent/deleted + filter */}
        {personalActive && !worldPanel && !detailOpen && !draftsOpen && !composing && (
          <div className="wi-launch">
            <button type="button" onClick={beginCompose}>New message</button>
            <button type="button" aria-expanded={find} onClick={toggleFind}>{find?"All conversations":"Search & filter"}</button>
          </div>
        )}
        {personalActive && !detailOpen && !draftsOpen && !composing && find && (
          <div className="inbox-exp-chrome-pad inbox-exp-chrome-pad--toolbar">
            <div className="inbox-exp-seg-tray inbox-exp-seg-tray--compact">
              {([
                ["all", "All"],
                ["inbox", "Received"],
                ["sent", "Sent"],
                ["deleted", "Archived"],
              ] as Array<[MailFolder, string]>).map(([f, label]) => {
                const act = folder === f;
                return (
                  <button
                    key={f}
                    type="button"
                    className={`inbox-exp-folder-pill${act ? " is-active" : ""}`}
                    aria-pressed={act}
                    onClick={() => setFolder(f)}
                  >
                    {label}
                    {f !== "all" && <span className="inbox-exp-folder-pill__count">{folderCount(f)}</span>}
                  </button>
                );
              })}
            </div>
            {folder !== "deleted" && (
            <div className="inbox-exp-filter" ref={filterRef}>
              <button
                type="button"
                className="inbox-exp-filter__btn"
                onClick={() => setFilterOpen((o) => !o)}
              >
                <SlidersHorizontal size={13} />
                {activeFilterLabel}
                <ChevronDown size={11} className={`inbox-exp-filter__chev${filterOpen ? " is-open" : ""}`} />
              </button>
              {filterOpen && (
                <div className="inbox-exp-filter__menu">
                  {FILTERS.map(([id, label]) => {
                    const act = filter === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`inbox-exp-filter__item${act ? " is-active" : ""}`}
                        onClick={() => {
                          setFilter(id);
                          setFilterOpen(false);
                        }}
                      >
                        <span className="inbox-exp-filter__item-label">
                          <span className={`inbox-exp-filter__dot inbox-exp-filter__dot--${id}`} />
                          {label}
                        </span>
                        <span className="inbox-exp-filter__count">{catCount(id)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            )}
          </div>
        )}

        {inboxActive && account !== "personal" && !detailOpen && (
          <StaffFolders account={account} folder={queueFolder}
            count={account === "owner" ? pendingAdmin.ownerCount || 0 : pendingAdmin.queueCount ?? pendingAdmin.count ?? 0}
            unread={pendingAdmin.guideUnread ?? adminGuideUnread}
            navigate={navigateFromSheet}
            choose={value=>{
              setQueueFolder(value);
              setQueueWorkFilter("all");
              setActiveId(null);
              setQuery("");
            }} />
        )}

        {/* body */}
        <Tabs.Content value={channel} data-view={channel} className={`inbox-overlay__scroll${detailOpen ? " inbox-overlay__scroll--detail" : ""}`}>

          {view==="chats" && activeGroup ? (
            <InboxGroupChat target={activeGroup} onBack={closeGroup} />
          ) : personalThread && (activeError || archiveQuery.isError || !activeAvailable || !activeThread || loadingThreads) ? (
            <div className="wi-compose">
              <button type="button" onClick={closeThread}>Back to inbox</button>
              {activeLoading || loadingThreads ? <p role="status">Opening conversation…</p> :
                <p role="alert">This conversation is unavailable. <button type="button" onClick={()=>{
                  void retryActive(); void refetchInbox(); void refetchSent(); void archiveQuery.refetch();
                }}>Retry</button></p>}
            </div>
          ) : inboxActive && activeThread ? (
            <>
            {housingThread && housingGateError && <p role="alert">Could not load this housing request. <button type="button" onClick={() => void reloadHousingGate()}>Retry</button></p>}
            <ThreadDetail
              key={user.id+":"+account+":"+activeThread.id}
              viewer={user.id}
              sendReply={sendMessage}
              thread={activeThread}
              demoB={personalActive}
              isAdminGuide={adminMailActive}
              sendStaffReply={sendAdminGuideMessage}
              housingGate={housingThread ? housingGate : null}
              housingComposerLocked={housingComposerLocked}
              onHousingAccept={async () => {
                if (!housingGate) return;
                const r = await fetch(`/api/housing/requests/${housingGate.requestId}/accept`, { method: "POST", credentials: "include" });
                if (!r.ok) { toast({title:"Could not update this request", description:(await r.json().catch(() => ({}))).error || "Try again.",variant:"destructive"}); return; }
                await queryClient.invalidateQueries({ queryKey: ["/api/housing/requests/by-thread", activeId] });
                await queryClient.invalidateQueries({ queryKey: ["/api/messages/thread", activeId] });
                await queryClient.invalidateQueries({ queryKey: ["/api/messages/inbox"] });
              }}
              onHousingDecline={async () => {
                if (!housingGate) return;
                const r = await fetch(`/api/housing/requests/${housingGate.requestId}/decline`, { method: "POST", credentials: "include" });
                if (!r.ok) { toast({title:"Could not update this request", description:(await r.json().catch(() => ({}))).error || "Try again.",variant:"destructive"}); return; }
                await queryClient.invalidateQueries({ queryKey: ["/api/housing/requests/by-thread", activeId] });
                await queryClient.invalidateQueries({ queryKey: ["/api/messages/inbox"] });
              }}
              onHousingNudge={async () => {
                if (!housingGate) return;
                const r = await fetch(`/api/housing/requests/${housingGate.requestId}/nudge`, { method: "POST", credentials: "include" });
                if (!r.ok) { toast({title:"Could not update this request", description:(await r.json().catch(() => ({}))).error || "Try again.",variant:"destructive"}); return; }
                await queryClient.invalidateQueries({ queryKey: ["/api/housing/requests/by-thread", activeId] });
                await queryClient.invalidateQueries({ queryKey: ["/api/messages/thread", activeId] });
              }}
              onBack={closeThread}
              readOnly={activeThread.archived}
              cohostInvite={cohostInvite?.userId === user.id ? cohostInvite : null}
              onReact={async (messageId, code) => {
                if (adminMailActive) {
                  await toggleAdminGuideReaction(activeThread.id, messageId, code);
                } else {
                  await toggleReaction(activeThread.id, messageId, code);
                }
              }}
              onArchive={async () => {
                if(await (adminMailActive ? archiveAdminGuide(activeThread.id) : archive(activeThread.id))) closeThread();
              }}
              onUnarchive={async () => {
                if(await (adminMailActive ? unarchiveAdminGuide(activeThread.id) : unarchive(activeThread.id))) closeThread();
              }}
              onReveal={action => shareIdentity(activeThread.id, action)}
              onResolveLineup={(decision) => {
                if (!adminMailActive) resolveLineup(activeThread.id, decision);
              }}
              onOpenEvent={async (eventId) => {
                const scope = activeThread.contextType === "EVENT_SHARE" ? "?visibility=public" : "";
                try {
                  const response = await apiRequest("GET", `/api/events/${eventId}${scope}`);
                  setOpenEvent(await response.json());
                } catch {
                  toast({ title: "This event is unavailable.", variant: "destructive" });
                }
              }}
            />
            </>
          ) : (
            <>
              {inboxActive && !draftsOpen && !composing && ((account==="personal" && folder==="deleted") || (account==="admin" && queueFolder==="archived")) &&
                <ImportDeviceArchive key={account} guide={account==="admin"} onChange={()=>void queryClient.invalidateQueries({queryKey:[account==="admin"?"/api/admin/messages/archive":"/api/messages/archive"]})}/>}
              {view==="alerts" && <WorkActivity alerts close={onNavigate}/>}
              {view==="alerts" && <MemberAlerts close={onNavigate}
                failed={archiveQuery.isError || inboxError} loading={loadingThreads}
                retry={()=>{void refetchInbox();void archiveQuery.refetch();}}
                unread={conversations(threads.filter(t=>t.unread))}
                openDirect={id=>{
                  setAccount("personal"); setView("inbox"); messages(); setActiveGroup(null);
                  setActiveId(id);
                }}/>}
              {personalActive && (composing ?
                <NewMessage key={user.id+":"+composing} viewer={user.id} id={composing} cancel={()=>setComposing(null)} sent={()=>{
                  setComposing(null);setFind(false);setFolder("all");setFilter("all");setQuery("");
                  refresh();toast({title:"Message sent"});
                }}/> :
                draftsOpen ? <PrivateDrafts key={user.id} viewer={user.id} threads={threads}
                  openThread={openThread} compose={resumeCompose} navigate={navigateFromSheet} back={messages}
                  loading={loadingThreads} failed={archiveQuery.isError || inboxError || sentError}
                  retry={()=>{void refetchInbox();void refetchSent();void archiveQuery.refetch();}}/> :
                <section className="wi-mail" aria-label="Mail conversations">
                  <DeliveryNotices key={user.id} viewer={user.id} back={messages}>
                  <InboxLanes key={user.id} close={onNavigate} find={find} lane={lane} select={setLane}>
                  <div data-inbox="U81">
                  <div className="wi-message-tools">
                    {worldPanel && <button type="button" className="wi-conversation-heading" aria-expanded={find} onClick={toggleFind}>
                      {find ? "Done" : "Search & filter"}
                    </button>}
                    <button type="button" className="wi-drafts" onClick={()=>setDraftsOpen(true)}>Drafts</button>
                  </div>
                  {find && <input type="search" className="wi-find" value={query} onChange={e=>setQuery(e.target.value)}
                    aria-label="Search conversations" placeholder="Search conversations"/>}
                  {(!find || (folder==="all" && filter==="all")) && <GroupChatsView onOpen={openGroup}
                    matches={find ? row=>groupMatches(row,query) : undefined}
                    hideEmpty={worldPanel || find} renderRow={worldPanel ? renderMemberGroup : undefined}/>}
                  <MemberMessages worldPanel={worldPanel} rows={find ? memberRows(threads,folder,filter,query) : conversations(threads)}
                    open={openThread} loading={loadingThreads} filtered={find}
                    failed={archiveQuery.isError || ((!find || folder!=="sent") && inboxError) || ((!find || folder!=="inbox") && sentError)}
                    retry={()=>{void refetchInbox();void refetchSent();void archiveQuery.refetch();}}/>
                  </div>
                  </InboxLanes>
                  </DeliveryNotices>
                </section>
              )}
              {inboxActive && account === "admin" && (queueFolder === "inbox" || queueFolder === "sent" || queueFolder === "archived") && (
                <AdminMessagesView
                  loading={adminGuideLoading}
                  failed={adminGuideError}
                  onRetry={retryAdminGuide}
                  threads={adminThreads}
                  folder={queueFolder}
                  query={query}
                  onOpenThread={openThread}
                  markingAllRead={markingGuideAllRead}
                  onMarkAllRead={
                    queueFolder === "inbox"
                      ? (threadIds) => {
                          setMarkingGuideAllRead(true);
                          void markAllAdminGuideRead(threadIds).catch(() => {}).finally(() => setMarkingGuideAllRead(false));
                        }
                      : undefined
                  }
                />
              )}
              {inboxActive && account === "admin" && (queueFolder === "active" || queueFolder === "completed") && (
                <QueueView
                  mode="admin"
                  initialWorkFilter={queueWorkFilter}
                  initialBucket={initialAccount === account && queueFolder === (initialQueueFolder ?? "active") ? initialQueueBucket : undefined}
                  initialItem={initialAccount === account && queueFolder === (initialQueueFolder ?? "active") ? initialQueueItem : undefined}
                  queueFolder={queueFolder}
                />
              )}
              {inboxActive && account === "owner" && (
                <QueueView mode="owner" initialBucket={initialAccount === account && queueFolder === "active" ? initialQueueBucket : undefined} initialItem={initialAccount === account && queueFolder === (initialQueueFolder ?? "active") ? initialQueueItem : undefined} queueFolder={queueFolder === "completed" ? "completed" : "active"} />
              )}
              {view === "stats" && !isAdmin && <MemberStatsView/>}
              {view === "stats" && isAdmin && <details className="inbox-exp-personal-stats"><summary>My activity</summary><MemberStatsView/></details>}
              {view === "posts" && <PostsView onNavigate={navigateFromSheet} />}
              {isAdmin && view === "stats" && <StatsView onOpenQueue={isAdmin ? (status) => {setQueueWorkFilter(status);setView("inbox");setAccount("admin");setQueueFolder("active");} : undefined} />}
            </>
          )}
        </Tabs.Content>

        {/* bottom search */}
        {searchVisible && !detailOpen && !draftsOpen && !composing && (
          <div className="inbox-exp-search">
            <div className="inbox-exp-search__field">
              <Search size={17} color={C.faint} />
              <input
                className="inbox-exp-search__input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search messages"
                placeholder="Search messages"
              />
            </div>
          </div>
        )}
        </Tabs.Root>
      </HeaderDropdown>

      {openEvent && (
        <EventzExpanded
          event={openEvent}
          onClose={() => setOpenEvent(null)}
          onEventUpdated={(updated) => setOpenEvent(updated as EventListing)}
        />
      )}
    </>
  );
}

const CAT_ACCENT: Record<string, string> = {
  spotted: C.magenta,
  gigs: C.purple,
  gifting: C.lime,
  sellz: C.green,
  housing: C.cyan,
  hosts: C.cyan,
  checkins: C.green,
};

function MizzedConsent({ consent, onShare }: {
  consent: ThreadReveal; onShare: (action: MizzedAction) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  async function send(action: MizzedAction) {
    if (busy) return;
    setBusy(true);
    try { await onShare(action); } finally { setBusy(false); }
  }
  return <div className="inbox-exp-thread__panel">
    <div className="inbox-exp-thread__panel-copy" role="status">
      {!consent.myName ? "Share a name just for this chat. Your profile stays private."
        : !consent.peerName ? "You shared your name. They can share theirs when they’re ready."
        : consent.iRevealed ? "You opted in. Your profile stays private until they agree."
        : consent.theyRevealed ? "They’re ready. Reveal your profile to see each other’s profiles."
        : "You’ve shared names. Profiles only open if you both agree."}
    </div>
    {!consent.myName ? <form className="mizzed-share-name" onSubmit={e => {
      e.preventDefault();
      if (name.trim()) void send({action:"share-name", name:name.trim()});
    }}>
      <input type="text" autoComplete="off" required maxLength={48} value={name}
        aria-label="Name for this chat" placeholder="Name for this chat" onChange={e => setName(e.target.value)} />
      <button className="inbox-exp-thread__btn-reveal" type="submit" disabled={busy || !name.trim()}>Share my name</button>
    </form> : consent.peerName && !consent.iRevealed &&
      <button type="button" className="inbox-exp-thread__btn-reveal" disabled={busy}
        onClick={() => void send({action:"reveal"})}>Reveal my profile</button>}
  </div>;
}

type ThreadDetailProps = {
  viewer: number;
  sendReply: (id:string,body:string,requestId:string)=>Promise<void>;
  demoB?: boolean;
  thread: Thread;
  isAdminGuide?: boolean;
  cohostInvite?: { eventId: number; userId: number } | null;
  sendStaffReply: (id:string, body:string)=>Promise<void>;
  onBack: () => void;
  readOnly?: boolean;
  onArchive: () => void;
  onUnarchive: () => void;
  onReveal: (action: MizzedAction) => Promise<void>;
  onResolveLineup: (decision: LineupDecision) => void;
  onOpenEvent?: (eventId: number) => void;
  onReact?: (messageId: string, code: MessageReactionCode) => void | Promise<void>;
  housingGate?: HousingThreadGate | null;
  housingComposerLocked?: boolean;
  onHousingAccept?: () => void;
  onHousingDecline?: () => void;
  onHousingNudge?: () => void;
};

// Full thread view rendered in place inside the floating inbox - no navigation.
// Reading, replying, archiving, and lineup approve/deny all happen here.
function ThreadDetail({
  viewer,
  sendReply,
  demoB,
  thread,
  isAdminGuide = false,
  cohostInvite,
  sendStaffReply,
  onBack,
  readOnly = false,
  onArchive,
  onUnarchive,
  onReveal,
  onResolveLineup,
  onOpenEvent,
  onReact,
  housingGate = null,
  housingComposerLocked = false,
  onHousingAccept,
  onHousingDecline,
  onHousingNudge,
}: ThreadDetailProps) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(()=>{back.current?.focus({preventScroll:true});},[]);
  const accent = isAdminGuide ? C.magenta : (CAT_ACCENT[thread.cat] ?? C.cyan);
  const showReveal = !readOnly && !isAdminGuide && thread.anonymous;
  const lineupPending = thread.lineup?.status === "PENDING" && thread.lineupRequestId != null;
  const openEventId = eventIdFromInboxContext(thread.contextType, thread.contextId);
  const housingLocked = housingComposerLocked || Boolean(housingGate && !housingGate.accepted);
  // Staff drafts stay in the mounted staff thread, outside personal storage.
  // A late response cannot update a different conversation.
  const [reply,setReply] = useState("");
  const [staffBusy,setStaffBusy] = useState(false);
  const canSend = isAdminGuide && !staffBusy && Boolean(reply.trim()) && !housingLocked;
  async function onSend() {
    if (!canSend) return;
    setStaffBusy(true);
    try {
      await sendStaffReply(thread.id,reply.trim());
      setReply("");
    } catch { /* Staff mail reports the error. Keep the draft in place. */ }
    finally { setStaffBusy(false); }
  }

  return (
    <div
      data-inbox="thread"
      className={`inbox-exp-thread${isAdminGuide ? " inbox-exp-thread--admin" : ""}`}
      style={!isAdminGuide ? ({ "--inbox-exp-accent": accent } as CSSProperties) : undefined}
    >
      <div className="inbox-exp-thread__head">
        <button type="button" ref={back} className="inbox-exp-icon-btn" onClick={onBack} aria-label="Back to inbox" title="Back">
          <ChevronLeft size={18} />
        </button>
        <ThreadAvatar party={thread.party} masked={thread.anonymous} size={36} ring={thread.ring} />
        <div className="inbox-exp-thread__identity">
          <div className="inbox-exp-thread__name">{thread.name}</div>
          <div className="inbox-exp-thread__handle">{demoB ? <PeerHandle thread={thread}/> : thread.handle}</div>
        </div>
        {readOnly ? (
          <button type="button" className="inbox-exp-icon-btn" onClick={onUnarchive} aria-label="Restore thread" title="Restore">
            <Archive size={16} />
          </button>
        ) : (
          <button type="button" className="inbox-exp-icon-btn" onClick={onArchive} aria-label="Archive thread" title="Archive">
            <Archive size={16} />
          </button>
        )}
      </div>

      {thread.subject && <div className="inbox-exp-thread__subject">{thread.subject}</div>}

      {!readOnly && !isAdminGuide && (thread.contextType==="SELLZ" || thread.contextType==="GIFTING") &&
        <div className="inbox-exp-thread__pad"><Exchanges threadId={thread.id}/></div>}
      {isDecisionContext(thread.contextType) && decisionHref(thread.id) && (
        <div className="inbox-exp-thread__pad">
          <a className="inbox-exp-thread__cta" href={decisionHref(thread.id)!}>
            {decisionActionLabel(thread.contextType)} <ArrowRight size={14} aria-hidden="true" />
          </a>
        </div>
      )}
      {thread.contextType === "ZAYLIST_SPOT" && (
        <div className="inbox-exp-thread__subject"><a className="inbox-exp-thread__cta" href={`/hub#spot-${thread.contextId}`}>Open guest spot</a></div>
      )}
      {openEventId != null && onOpenEvent && (
        <div className="inbox-exp-thread__pad">
          <button type="button" className="inbox-exp-thread__cta" onClick={() => onOpenEvent(openEventId)}>
            Open event card <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {showReveal && thread.reveal && (
        <MizzedConsent key={thread.id} consent={thread.reveal} onShare={onReveal} />
      )}

      {!readOnly && cohostInvite && <CohostInvitePanel key={thread.id} {...cohostInvite} />}

      {lineupPending && (
        <div className="inbox-exp-thread__panel inbox-exp-thread__panel--lineup">
          <div className="inbox-exp-thread__panel-copy inbox-exp-thread__panel-copy--actions">
            Lineup request{thread.lineup?.role ? ` · ${thread.lineup.role}` : ""}
            {thread.lineup?.eventTitle ? ` for ${thread.lineup.eventTitle}` : ""}
          </div>
          <div className="inbox-exp-thread__panel-actions">
            <button type="button" className="inbox-exp-thread__btn-approve" onClick={() => onResolveLineup("APPROVED")}>
              Approve
            </button>
            <button type="button" className="inbox-exp-thread__btn-decline" onClick={() => onResolveLineup("DENIED")}>
              Decline
            </button>
          </div>
        </div>
      )}

      {housingGate?.awaiting && housingGate.role === "requester" && (
        <div className="inbox-exp-thread__panel">
          <div className="inbox-exp-thread__panel-copy">Waiting on them</div>
          {housingGate.canNudge && onHousingNudge ? (
            <button type="button" className="inbox-exp-thread__cta" onClick={onHousingNudge}>
              Send one nudge
            </button>
          ) : (
            <div className="inbox-exp-thread__panel-copy">The chat opens if they say yes. One nudge after 48 hours.</div>
          )}
        </div>
      )}

      {housingGate?.pending && housingGate.role === "recipient" && (
        <div className="inbox-exp-thread__panel inbox-exp-thread__panel--lineup">
          <div className="inbox-exp-thread__panel-copy inbox-exp-thread__panel-copy--actions">
            {housingGate.kind === "WAITLIST" ? "Asked to join the waitlist." : housingGate.kind === "JOIN" ? "Asked to join the household. If the last spot fills, they’ll join the waitlist." : "Asked to chat about this My Hoüz post."}
          </div>
          <div className="inbox-exp-thread__panel-actions">
            <button type="button" className="inbox-exp-thread__btn-approve" onClick={onHousingAccept}>
              {housingGate.kind === "WAITLIST" ? "Accept onto waitlist" : housingGate.kind === "JOIN" ? "Accept join request" : "Accept chat"}
            </button>
            <button type="button" className="inbox-exp-thread__btn-decline" onClick={onHousingDecline}>
              Not right now
            </button>
          </div>
        </div>
      )}

      <div className="inbox-exp-thread__messages" role="log" aria-label="Conversation" aria-live="polite">
        {thread.messages.map((m) => (
          <MessageBubbleWithReactions
            key={m.id}
            messageId={m.id}
            body={m.body}
            self={m.self}
            reactions={m.reactions}
            disabled={readOnly || housingLocked || !onReact}
            timeLabel={m.at}
            onToggle={async (code) => {
              if (!onReact) return;
              await onReact(m.id, code);
            }}
          />
        ))}
      </div>

      {!readOnly && !housingLocked && !isAdminGuide &&
        <ReplyComposer viewer={viewer} threadId={thread.id} send={sendReply}/>}
      {!readOnly && !housingLocked && isAdminGuide && (
        <div className="inbox-exp-composer">
          <textarea
            className="inbox-exp-composer__input"
            value={reply}
            disabled={staffBusy}
            onChange={(e) => setReply(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                onSend();
              }
            }}
            aria-label="Write a reply" placeholder="Write a reply"
            rows={2}
          />
          <button
            type="button"
            className={`inbox-exp-composer__send${canSend ? " is-ready" : ""}`}
            onClick={onSend}
            disabled={!canSend}
          >
            Send
          </button>
        </div>
      )}
      {!readOnly && housingLocked && (
        <div className="inbox-exp-thread__readonly">
          {housingGate && !housingGate.pending ? "This request is closed" : housingGate?.role === "requester" ? "Waiting on them to accept" : housingGate ? "Accept to open the chat" : "Checking request status"}
        </div>
      )}
      {readOnly && (
        <div className="inbox-exp-thread__readonly">
          Archived thread · tap restore to move back to your inbox
        </div>
      )}
    </div>
  );
}
