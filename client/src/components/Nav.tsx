import { openWorldPicker } from "./home/worldArt";
import { edgeStart, onTouchAbort, touchBusy } from "@/lib/touchSafety";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, useId, type ReactNode, type RefObject } from "react";
import { Link, useLocation } from "wouter";
import { accountMenuHref, roomPath } from "@shared/discoveryRooms";
import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BriefcaseBusiness, Files, ShieldCheck, CalendarDays, ChevronDown, House, Inbox, Ticket, Search, Settings, Trash2, UserRound, UsersRound } from "lucide-react";
import { MenuCloseIcon } from "@/components/ui/animated-state-icons";
import { CompactAlertsLink, CompactHubLink, CompactInboxLink, CompactNavigation } from "@/components/ui/compact-navigation";
import GlitchLogo from "@/components/GlitchLogo";
import CalmModeToggle from "@/components/CalmModeToggle";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import AuthModal from "./AuthModal";
import StankTicketGate from "./StankTicketGate";
import UserAvatar from "@/components/UserAvatar";
import { lazyWithReload } from "@/lib/lazyWithReload";
import { ButtonGlassOptics } from "@/components/ui/button-glass-optics";
import { NavShell } from "@/components/ui/nav-shell";
import { counterpartyAvatar } from "@/lib/inboxAvatar";
import { contextLabelOf, contextTypeOf, notifyContextTag } from "@/lib/inboxContext";
import { BOARD_NAV, MOBILE_TOP_NAV, PRIMARY_NAV, navLinkActive } from "@/lib/siteNav";
import type { NavAccent } from "@/lib/siteNav";
import type { AuthUser } from "@/context/AuthContext";
import type { ApiMessageRow } from "@/components/inbox/types";
import { useTipLinks } from "@/hooks/useTipLinks";
import { useHubAccess } from "@/components/hub/useHubAccess";
import { useUnreadCount } from "@/hooks/useUnreadCount";
import { useInboxAttentionCount } from "@/hooks/useInboxAttentionCount";
import { dismissMobileNavOverlays } from "@/lib/mobileNavDismiss";
import { isLocalDemo, LOCAL_DEMO_PROFILE_PATH } from "@/lib/localDemo";

export const SiteSearch = lazyWithReload(() => import("./SiteSearch"));

export function useSiteSearchHotkey(onOpen: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
      const target = event.target as HTMLElement | null;
      if (target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable) return;
      event.preventDefault(); onOpen();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onOpen]);
}

type NavItem = { href: string; label: string; accent?: NavAccent };

const navEntries = PRIMARY_NAV;

function NavLink({
  href,
  label,
  active,
  accent,
  showNotify,
  notifyLabel,
  onClick,
}: {
  href: string;
  label: string;
  active: boolean;
  accent?: NavAccent;
  showNotify?: boolean;
  notifyLabel?: string;
  onClick?: () => void;
}) {
  return (
    <Link
      href={href}
      className={`site-nav-link${active ? " active" : ""}${showNotify ? " site-nav-link--notify" : ""}`}
      data-accent={accent}
      onClick={onClick}
      aria-label={notifyLabel}
      aria-current={active ? "page" : undefined}
    >
      {label}
      {showNotify && <span className="site-nav-notify-dot" aria-hidden="true" />}
    </Link>
  );
}

function NavDropdown({
  id,
  label,
  items,
  accent,
  eyebrow,
  location,
  open,
  onToggle,
  onClose,
}: {
  id: string;
  label: string;
  items: NavItem[];
  accent?: NavAccent;
  eyebrow?: string;
  location: string;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const activeItem = items.find(item => location === item.href || location.startsWith(`${item.href}/`));
  const active = Boolean(activeItem);
  // A folder like Boards borrows the accent of the room you're in.
  const triggerAccent = activeItem?.accent ?? accent;
  const panelId = `site-nav-dropdown-${id}`;

  return (
    <div className={`site-nav-dropdown${open ? " open" : ""}`} data-accent={triggerAccent}>
      <button
        type="button"
        className={`site-nav-dropdown__trigger${active ? " active" : ""}`}
        data-accent={triggerAccent}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={panelId}
        onClick={onToggle}
      >
        {label}
        <ChevronDown size={16} className="site-nav-dropdown__chevron" aria-hidden="true" />
      </button>
      <div
        id={panelId}
        className="site-nav-dropdown__panel"
        data-glass-piece="overlay"
        role="menu"
      >
        <div className="site-nav-dropdown__column">
          {eyebrow && <span className="site-nav-dropdown__eyebrow">{eyebrow}</span>}
          {items.map(item => (
            <Link
              key={item.href}
              href={item.href}
              role="menuitem"
              className={`site-nav-dropdown__item${location === item.href ? " active" : ""}`}
              data-accent={item.accent ?? accent}
              onClick={onClose}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DonateMenuItem({ onClose, guest = false }: { onClose: () => void; guest?: boolean }) {
  const { stripePaymentLink } = useTipLinks();
  if (!stripePaymentLink) return null;
  return <a className="site-profile-menu__item" role={guest ? undefined : "menuitem"}
    href={stripePaymentLink} target="_blank" rel="noopener noreferrer" onClick={onClose}>
    Donate<span className="sr-only"> via Stripe (opens in a new tab)</span>
  </a>;
}

type ProfileSection = "profile" | "settings";

export function ProfileMenuPanel({
  home,
  user,
  profilePath,
  location,
  onClose,
  logout,
}: {
  home?: { onDeck: () => void; onHub: () => void };
  user: AuthUser;
  profilePath: string;
  location: string;
  onClose: () => void;
  logout: () => Promise<void>;
}) {
  const { openSheet } = useInboxSheet();
  const [, goToHub] = useLocation();
  const { canWork, canAdmin } = useHubAccess();
  const { unread, adminQueue, ownerDesk, actionQueue } = useInboxAttentionCount();
  const [section, setSection] = useState<ProfileSection | null>(null);
  const id = useId();
  // The mobile lip also opens over deep-linked rooms and maps.
  const menuPath = home ? "/b" : location;
  const menuState = home ? { fromDrawer: true } : undefined;
  const page = location.split("?")[0];
  const query = new URLSearchParams(window.location.search);
  const atHome = ["/", "/b", "/b/"].includes(page) && (!query.has("drawer") || query.get("drawer") === "hub");
  const hubTab = page === "/hub" || (home && atHome) ? query.get("tab") : null;
  const openInbox = (view: "inbox" | "posts" = "inbox", account: "personal" | "admin" | "owner" = "personal") => {
    onClose();
    openSheet({ view, account });
  };
  const folder = (name: ProfileSection, label: string, children: ReactNode) => (
    <div className="hub-member-folder">
      <button
        type="button"
        role="menuitem"
        className="site-profile-menu__item hub-member-folder__toggle"
        aria-expanded={section === name}
        aria-controls={id + name}
        onClick={() => setSection(current => current === name ? null : name)}
      >
        <span>{label}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {section === name && (
        <div id={id + name} className="hub-member-folder__children" role="group" aria-label={label}>
          {children}
        </div>
      )}
    </div>
  );

  return (
    <div className="site-profile-menu__panel" data-glass-piece={home ? undefined : "overlay"} data-screen={home ? "U82" : undefined} role="menu" aria-label="Your account">
      <Link state={menuState} href={profilePath} role="menuitem" className="site-profile-menu__identity site-profile-menu__identity--link" onClick={onClose}>
        <span className="site-profile-menu__name">{user.displayName || user.username}</span>
        <span className="site-profile-menu__username">@{user.username}</span>
        <span className="site-profile-menu__identity-hint">View public profile</span>
      </Link>
      <Link state={menuState} href={accountMenuHref(menuPath, "/hub?tab=deck")} role="menuitem" className="site-profile-menu__item" aria-current={hubTab === "deck" ? "page" : undefined} onClick={event => {
        onClose();
        if (home && atHome) { event.preventDefault(); home.onDeck(); }
      }}>
        <Ticket size={17} aria-hidden="true" />{home ? "Hearted" : "Deck · Passes & saves"}
      </Link>
      {home && <>
        {/* Tucker (Dec 20 2026): the schedule lives by the ticket, in the Eventz drawer. */}
        <Link state={menuState} href="/b?drawer=eventz&view=schedule" role="menuitem" className="site-profile-menu__item" onClick={onClose}>My plans</Link>
        <Link state={menuState} href="/dashboard?section=settings&panel=location" role="menuitem" className="site-profile-menu__item" onClick={onClose}>Map settings</Link>
        <button type="button" role="menuitem" className="site-profile-menu__item" onClick={()=>{onClose();openWorldPicker();}}>All worlds</button>
      </>}
      <button
        type="button"
        role="menuitem"
        className="site-profile-menu__item site-profile-menu__messages"
        aria-label={unread > 0 ? `Messages inbox, ${unread} unread` : "Messages inbox"}
        onClick={() => openInbox()}
      >
        <span className="site-profile-menu__messages-label"><Inbox size={17} aria-hidden="true" />Inbox</span>
        {unread > 0 && <span className="site-profile-menu__messages-badge" aria-hidden="true">{unread}</span>}
      </button>
      {canWork && (
        <Link state={menuState} href={accountMenuHref(menuPath, "/hub?tab=work")} role="menuitem" className="site-profile-menu__item site-profile-menu__workspace" aria-current={hubTab === "work" ? "page" : undefined} onClick={onClose}>
          <BriefcaseBusiness size={17} aria-hidden="true" />Work
        </Link>
      )}
      {canAdmin && (
        <Link state={menuState} href={accountMenuHref(menuPath, "/hub?tab=admin")} role="menuitem" className="site-profile-menu__item site-profile-menu__workspace" aria-current={hubTab === "admin" ? "page" : undefined} onClick={onClose}>
          <ShieldCheck size={17} aria-hidden="true" />Hub admin
          {actionQueue > 0 && <span className="site-profile-menu__messages-badge">{actionQueue}</span>}
        </Link>
      )}
      <button type="button" role="menuitem" className="site-profile-menu__item" onClick={() => { onClose(); window.dispatchEvent(new Event("zaylist:whats-new")); }}>What’s new in 2.0</button>
      {home && <Link state={menuState} href="/about" role="menuitem" className="site-profile-menu__item" onClick={onClose}>About Zaylist</Link>}
      {home && <DonateMenuItem onClose={onClose} />}
      {!home && <Link state={menuState} href="/schedule" role="menuitem" className="site-profile-menu__item" onClick={onClose}>
        <CalendarDays size={17} aria-hidden="true" />My schedule
      </Link>}
      {folder("profile", "Profile & posts", <>
        <Link state={menuState} href={accountMenuHref(menuPath, "/dashboard?edit=profile")} role="menuitem" className="site-profile-menu__item" onClick={onClose}>
          <UserRound size={16} aria-hidden="true" />Edit profile
        </Link>
        <button type="button" role="menuitem" className="site-profile-menu__item" onClick={() => openInbox("posts")}>
          <Files size={16} aria-hidden="true" />My posts
        </button>
        <Link state={menuState} href="/dashboard?section=events" role="menuitem" className="site-profile-menu__item" onClick={onClose}>
          <CalendarDays size={16} aria-hidden="true" />My events
        </Link>
        <Link state={menuState} href="/dashboard?section=people" role="menuitem" className="site-profile-menu__item" onClick={onClose}>
          <UsersRound size={16} aria-hidden="true" />People
        </Link>
        <ProfileBoardsFolder location={menuPath} onClose={onClose} fromDrawer={!!home} />
      </>)}
      {folder("settings", "Settings & access", <>
        <Link state={menuState} href="/dashboard?section=settings" role="menuitem" className="site-profile-menu__item" onClick={onClose}>
          <Settings size={16} aria-hidden="true" />Account settings
        </Link>
        <Link state={menuState} href="/settings/notifications" role="menuitem" className="site-profile-menu__item" onClick={onClose}>
          <Bell size={16} aria-hidden="true" />Notification settings
        </Link>
        {canAdmin && (
          <button type="button" role="menuitem" className="site-profile-menu__item" onClick={() => openInbox("inbox", "admin")}>
            <Inbox size={16} aria-hidden="true" />Admin queue
            {adminQueue > 0 && <span className="site-profile-menu__messages-badge">{adminQueue}</span>}
          </button>
        )}
        {canAdmin && user.isPrimaryOwner && (
          <button type="button" role="menuitem" className="site-profile-menu__item" onClick={() => openInbox("inbox", "owner")}>
            <Inbox size={16} aria-hidden="true" />Owner inbox
            {ownerDesk > 0 && <span className="site-profile-menu__messages-badge">{ownerDesk}</span>}
          </button>
        )}
        <NotifyMenu userId={user.id} unreadCount={unread} openSheet={openSheet} onClose={onClose} />
      </>)}
      {/* Calm mode two taps from any screen: open this menu, flip the switch (brand guide v2; audit C038, Dec 30 2026). */}
      <div className="site-profile-menu__item site-profile-menu__item--calm" role="none">
        <CalmModeToggle compact />
      </div>
      <button type="button" role="menuitem" className="site-profile-menu__item" onClick={() => { onClose(); if (home && atHome) home.onHub(); else goToHub(roomPath("hub"), { state: menuState }); }}>
        <House size={17} aria-hidden="true" />Hub
      </button>
      <button
        type="button"
        role="menuitem"
        className="site-profile-menu__item site-profile-menu__item--logout"
        onClick={() => {
          void logout().catch(() => {});
          onClose();
        }}
      >
        Sign out
      </button>
    </div>
  );
}

function ProfileBoardsFolder({ location, onClose, fromDrawer }: { location: string; onClose: () => void; fromDrawer: boolean }) {
  const [open, setOpen] = useState(false);
  return <div className="hub-member-folder">
    <button type="button" className="site-profile-menu__item hub-member-folder__toggle" aria-expanded={open} aria-controls="profile-board-links" onClick={() => setOpen(value => !value)}><span>Boardz</span><ChevronDown size={14} strokeWidth={2.4} aria-hidden style={{ transform: open ? "rotate(180deg)" : "none" }} /></button>
    {open && <div id="profile-board-links" className="hub-member-folder__children" role="group" aria-label="Boardz">{BOARD_NAV.map(item => <Link key={item.href} state={fromDrawer ? { fromDrawer: true } : undefined} href={accountMenuHref(location, item.href)} role="menuitem" className={`site-profile-menu__item hub-member-folder__child${location === item.href ? " active" : ""}`} onClick={onClose}>{item.label}</Link>)}</div>}
  </div>;
}

function ProfileMenu({
  user,
  profileOpen,
  setProfileOpen,
  profileRef,
  profilePath,
  profileActive,
  unreadCount,
  location,
  logout,
  onMenuClose,
}: {
  user: AuthUser;
  profileOpen: boolean;
  setProfileOpen: (open: boolean | ((v: boolean) => boolean)) => void;
  profileRef: RefObject<HTMLDivElement | null>;
  profilePath: string;
  profileActive: boolean;
  unreadCount: number;
  location: string;
  logout: () => Promise<void>;
  onMenuClose: () => void;
}) {
  const closeAll = () => {
    setProfileOpen(false);
    onMenuClose();
  };

  return (
    <div className={`site-profile-menu${profileActive ? " site-profile-menu--active" : ""}`} ref={profileRef}>
      <div className="site-profile-menu__cluster">
        <button
          type="button"
          className="site-profile-menu__avatar-link"
          aria-label={`Open profile menu: ${user.displayName || user.username}`}
          aria-expanded={profileOpen}
          aria-haspopup="menu"
          onClick={() => {
            dismissMobileNavOverlays("profile");
            setProfileOpen((open) => !open);
          }}
        >
          <ButtonGlassOptics />
          <UserAvatar
            photoUrl={user.photoUrl}
            avatarChoice={user.avatarChoice}
            avatarRing={user.avatarRing}
            displayName={user.displayName}
            username={user.username}
          />
          {unreadCount > 0 && <span className="site-profile-menu__notify-dot" aria-hidden="true" />}
        </button>
        <button
          type="button"
          className={`site-profile-menu__caret${profileOpen ? " site-profile-menu__caret--open" : ""}`}
          aria-expanded={profileOpen}
          aria-haspopup="menu"
          aria-label={
            unreadCount > 0
              ? `Profile menu: ${user.displayName || user.username}, ${unreadCount} unread`
              : `Profile menu: ${user.displayName || user.username}`
          }
          onClick={() => {
            dismissMobileNavOverlays("profile");
            setProfileOpen((open) => !open);
          }}
        >
          <ChevronDown size={16} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>
      {profileOpen && (
        <ProfileMenuPanel
          user={user}
          profilePath={profilePath}
          location={location}
          onClose={closeAll}
          logout={logout}
        />
      )}
    </div>
  );
}

function formatNotifyTime(value?: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const diff = Date.now() - date.getTime();
  if (diff < 60_000) return "now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`;
  return date.toLocaleDateString(undefined, { weekday: "short" });
}

function senderLabel(row: ApiMessageRow): string {
  const party = counterpartyAvatar(row, "inbox");
  const handle = party.username || party.displayName || "Someone";
  return handle.toUpperCase();
}

function notifyHeadline(row: ApiMessageRow): string {
  const tag = notifyContextTag(contextTypeOf(row)).toUpperCase();
  const label = contextLabelOf(row);
  return label ? `${tag}: ${label.toUpperCase()}` : tag;
}

function NotifyMenu({
  unreadCount,
  userId,
  openSheet,
  onClose,
}: {
  unreadCount: number;
  userId: AuthUser["id"];
  openSheet: (opts?: { view?: "inbox" | "posts" | "stats"; account?: "personal" | "admin" | "owner"; threadId?: string | null }) => void;
  onClose: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [error, setError] = useState("");
  const swipe = useRef<{ id: number; pointer: number; x: number; y: number } | null>(null);
  useEffect(() => onTouchAbort(() => { swipe.current = null; }), []);
  const suppressClick = useRef(false);
  const queryClient = useQueryClient();

  const { data: inbox = [], isLoading, isError } = useQuery<ApiMessageRow[]>({
    queryKey: ["/api/messages/inbox", userId],
    queryFn: () =>
      fetch("/api/messages/inbox", { credentials: "include" }).then(r => {
        if (!r.ok) throw new Error("Could not load inbox");
        return r.json();
      }),
    enabled: open,
    staleTime: 30_000,
  });

  const notifications = useMemo(
    () =>
      [...inbox].sort((a, b) => {
        const ta = new Date(a.createdAt || a.created_at || 0).getTime();
        const tb = new Date(b.createdAt || b.created_at || 0).getTime();
        return tb - ta;
      }),
    [inbox],
  );

  const remove = async (id: number) => {
    if (deleting !== null) return;
    setDeleting(id);
    setError("");
    await fetch(`/api/messages/${id}/inbox`, { method: "DELETE", credentials: "include" }).then(async response => {
      if (!response.ok) throw new Error("Could not delete notification.");
      queryClient.setQueryData<ApiMessageRow[]>(["/api/messages/inbox", userId], previous => previous?.filter(row => row.id !== id));
      await queryClient.invalidateQueries({ queryKey: ["/api/messages/unread-count"] });
    }).catch(() => {
      setError("Could not delete notification. Try again.");
    }).finally(() => setDeleting(null));
  };

  return (
    <div className="hub-member-folder site-profile-notify">
      <button
        type="button"
        className="site-profile-menu__item hub-member-folder__toggle"
        aria-expanded={open}
        aria-controls="profile-notification-sections"
        onClick={() => setOpen(value => !value)}
      >
        <span>Recent messages{unreadCount > 0 ? ` (${unreadCount})` : ""}</span>
        <ChevronDown size={14} strokeWidth={2.4} aria-hidden style={{ transform: open ? "rotate(180deg)" : "none" }} />
      </button>
      {open && (
        <div id="profile-notification-sections" className="hub-member-folder__children site-profile-notify__children" role="group" aria-label="Notifications">
          <div className="site-mobile-notify__list">
            {isLoading && <p className="site-mobile-notify__empty">Loading…</p>}
            {isError && <p role="alert" className="site-profile-notify__error">Could not load messages.</p>}
            {!isLoading && !isError && notifications.length === 0 && (
              <p className="site-mobile-notify__empty">No messages yet.</p>
            )}
            {error && <p className="site-profile-notify__error" role="alert">{error}</p>}
            {notifications.map(row => {
              const unread = !(row.isRead ?? row.is_read);
              const subject = row.subject?.trim() || "New message";
              return (
                <div key={row.id} className="site-profile-notify__entry" onPointerDown={event => {
                  if (event.pointerType === "touch" && event.isPrimary && !touchBusy() && !edgeStart(event.clientX))
                    swipe.current = { id: row.id, pointer: event.pointerId, x: event.clientX, y: event.clientY };
                }} onPointerUp={event => {
                  const start = swipe.current;
                  swipe.current = null;
                  if (!touchBusy() && start?.id === row.id && start.pointer === event.pointerId && start.x - event.clientX > 85 && Math.abs(start.y - event.clientY) < 65) {
                    suppressClick.current = true;
                    window.setTimeout(() => { suppressClick.current = false; }, 250);
                    void remove(row.id);
                  }
                }} onPointerCancel={() => { swipe.current = null; }}>
                  <button
                    type="button"
                    className={`site-mobile-notify__row${unread ? " is-unread" : ""}`}
                    onClick={() => {
                      if (suppressClick.current) { suppressClick.current = false; return; }
                      onClose();
                      openSheet({ view: "inbox", account: "personal", threadId: row.threadId ?? row.thread_id ?? null });
                    }}
                  >
                    {unread && <span className="site-mobile-notify__dot" aria-hidden="true" />}
                    <span className="site-mobile-notify__row-top">
                      <span className="site-mobile-notify__sender">{senderLabel(row)}</span>
                      <span className="site-mobile-notify__time">{formatNotifyTime(row.createdAt || row.created_at)}</span>
                    </span>
                    <span className="site-mobile-notify__tag">{notifyHeadline(row)}</span>
                    <span className="site-mobile-notify__subject">{subject}</span>
                  </button>
                  <button type="button" className="site-profile-notify__delete" aria-label={`Delete notification from ${senderLabel(row)}`} disabled={deleting !== null} onClick={() => void remove(row.id)}><Trash2 size={16} aria-hidden="true" /></button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Nav() {
  const [location] = useLocation();
  const isHome = location.split("?")[0] === "/";
  const { user, logout, loading: authLoading } = useAuth();
  const [showAuth, setShowAuth] = useState(false);
  const [authDefaultTab, setAuthDefaultTab] = useState<"login" | "register">("login");
  /** Ticket gate only when arriving from direct secret-story close (?from=stank-egg). */
  const [showStankTicketGate, setShowStankTicketGate] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const openSearch = useMemo(() => () => setSearchOpen(true), []);
  useSiteSearchHotkey(openSearch);
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileProfileOpen, setMobileProfileOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const mobileProfileRef = useRef<HTMLDivElement>(null);
  const navScrollRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const fetching = useIsFetching();

  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const root = document.documentElement;
    const measure = () => {
      // Sticky bars meet the floating header's rim, including its safe-area
      // offset. The layout-height token also includes margins, so it cannot
      // supply this edge.
      const top = parseFloat(getComputedStyle(header).top) || 0;
      root.style.setProperty("--site-header-sticky-edge", `${top + header.getBoundingClientRect().height}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      root.style.removeProperty("--site-header-sticky-edge");
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  // Deep link: /?auth=register (or join/signup) opens Join modal.
  // Direct secret-story exit uses /?auth=register&from=stank-egg → ticket gate first.
  useEffect(() => {
    if (user) return;
    const params = new URLSearchParams(window.location.search);
    const auth = (params.get("auth") || "").toLowerCase();
    if (auth !== "register" && auth !== "join" && auth !== "signup") return;
    const from = (params.get("from") || "").toLowerCase();
    const viaStankEgg = from === "stank-egg" || from === "stank";
    setAuthDefaultTab("register");
    if (viaStankEgg) {
      setShowStankTicketGate(true);
    } else {
      setShowAuth(true);
    }
    params.delete("auth");
    params.delete("from");
    const qs = params.toString();
    const next = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", next);
  }, [user, location]);

  useEffect(() => {
    setMenuOpen(false);
    setProfileOpen(false);
    setMobileProfileOpen(false);
    setOpenDropdown(null);
    setRouteLoading(true);
    const t = window.setTimeout(() => setRouteLoading(false), 700);
    return () => window.clearTimeout(t);
  }, [location]);

  useEffect(() => {
    if (!profileOpen) return;

    const onPointerDown = (event: MouseEvent) => {
      if (!profileRef.current?.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setProfileOpen(false);
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [profileOpen]);

  useEffect(() => {
    if (!mobileProfileOpen) return;

    const onPointerDown = (event: MouseEvent) => {
      if (!mobileProfileRef.current?.contains(event.target as Node)) {
        setMobileProfileOpen(false);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileProfileOpen(false);
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileProfileOpen]);

  useEffect(() => {
    if (!openDropdown) return;

    const onPointerDown = (event: MouseEvent) => {
      if (!navScrollRef.current?.contains(event.target as Node)) {
        setOpenDropdown(null);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenDropdown(null);
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openDropdown]);

  const unreadCount = useUnreadCount();
  const closeMenu = () => {
    setMenuOpen(false);
    setOpenDropdown(null);
  };
  const hubActive = location === "/dashboard" || location.startsWith("/dashboard?");
  const localDemo = isLocalDemo();
  const profilePath = user
    ? `/u/${encodeURIComponent(user.username)}`
    : localDemo
      ? LOCAL_DEMO_PROFILE_PATH
      : "";
  const profileActive = Boolean(
    profilePath && (location === profilePath || location.startsWith(`${profilePath}/`)),
  );

  const seamLoading = routeLoading || fetching > 0;

  return (
    <>
      <NavShell ref={headerRef} mapSurface={location.startsWith("/placez/map") || location.startsWith("/map") || location.startsWith("/outzide")} loading={seamLoading}>
        <div className="site-header-inner">
          {!isHome && <Link href="/" className="site-brand site-brand--desktop" aria-label="Zaylist home" title="Home" onClick={closeMenu}>
            <GlitchLogo
              src="/brand/family/zaylist-primary.svg"
              alt="Zaylist"
              className="site-brand-lockup"
            />
          </Link>}

          <div className="hub-mtop site-hub-mtop" aria-label="Mobile navigation">
            <nav aria-label="Mobile top navigation"><CompactNavigation location={location} entries={MOBILE_TOP_NAV} textOnly onNavigate={() => { closeMenu(); setMobileProfileOpen(false); dismissMobileNavOverlays(); }} /></nav>
            <div className="hub-mtop__spacer" />
            {(user || localDemo) && <span className="site-auth__hub site-auth__hub--mobile">
              <CompactHubLink active={hubActive} onNavigate={() => { closeMenu(); setMobileProfileOpen(false); }} />
              {user && <CompactAlertsLink onNavigate={() => { closeMenu(); setMobileProfileOpen(false); }} />}
              <CompactInboxLink onNavigate={() => { closeMenu(); setMobileProfileOpen(false); }} />
            </span>}
            {authLoading && !user ? (
              <span className="hub-mtop__mode-btn" role="status" aria-label="Checking your session">…</span>
            ) : user ? (
              <ProfileMenu
                user={user}
                profileOpen={mobileProfileOpen}
                setProfileOpen={setMobileProfileOpen}
                profileRef={mobileProfileRef}
                profilePath={profilePath}
                profileActive={profileActive}
                unreadCount={unreadCount}
                location={location}
                logout={logout}
                onMenuClose={closeMenu}
              />
            ) : localDemo ? (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <UserAvatar href={LOCAL_DEMO_PROFILE_PATH} username="tucker_pdmax" title="Local demo profile" size={34} onClick={() => dismissMobileNavOverlays()} />
              </div>
            ) : (
              <button
                type="button"
                className="hub-mtop__mode-btn is-active is-admin"
                onClick={() => setShowAuth(true)}
              >
                Join
              </button>
            )}
          </div>

          <nav
            id="site-nav-menu"
            className={`site-nav${menuOpen ? " open" : ""}`}
            aria-label="Primary navigation"
          >
            <div className="site-nav-scroll" ref={navScrollRef}>
              <CompactNavigation textOnly location={location} onNavigate={closeMenu} />
            </div>

            <button
              type="button"
              className="site-search-trigger site-search-trigger--desktop-nav"
              onClick={() => setSearchOpen(true)}
              aria-label="Search Zaylist"
              title="Search (⌘K)"
              data-testid="site-search-trigger"
            >
              <Search size={18} aria-hidden="true" />
              <span className="site-search-trigger__label">Search</span>
            </button>

            {(user || localDemo) && (
              <div className="site-auth site-auth--desktop">
                <span className="site-auth__hub">
                  <CompactHubLink textOnly active={hubActive} unreadCount={unreadCount} onNavigate={closeMenu} />
                  {user && <CompactAlertsLink onNavigate={closeMenu} />}
                  <CompactInboxLink onNavigate={closeMenu} />
                </span>
                <span className="site-auth__seam" aria-hidden="true" />
                {user && (
                <ProfileMenu
                  user={user}
                  profileOpen={profileOpen}
                  setProfileOpen={setProfileOpen}
                  profileRef={profileRef}
                  profilePath={profilePath}
                  profileActive={profileActive}
                  unreadCount={unreadCount}
                  location={location}
                  logout={logout}
                  onMenuClose={closeMenu}
                />
                )}
              </div>
            )}

            {/* Local demo guest: public Tucker profile without a session */}
            {!user && localDemo && (
              <div className="site-auth site-auth--desktop site-auth--local-demo">
                <UserAvatar href={LOCAL_DEMO_PROFILE_PATH} username="tucker_pdmax" title="Local demo profile" size={38} onClick={closeMenu} />
              </div>
            )}


            {!user && !localDemo && !authLoading && (
              <button
                onClick={() => { setShowAuth(true); setMenuOpen(false); }}
                className="site-login-button pdx-glass-rebind"
              >
                LOG IN / JOIN
              </button>
            )}
          </nav>

          <div className="site-header-controls">
            <button
              type="button"
              className="site-nav-toggle"
              aria-expanded={menuOpen}
              aria-controls="site-nav-menu"
              onClick={() => setMenuOpen(open => !open)}
            >
              <MenuCloseIcon open={menuOpen} size={28} />
              <span>{menuOpen ? "CLOSE" : "MENU"}</span>
            </button>
          </div>
        </div>
      </NavShell>

      {showStankTicketGate && (
        <StankTicketGate
          onContinue={() => {
            setShowStankTicketGate(false);
            setAuthDefaultTab("register");
            setShowAuth(true);
          }}
          onClose={() => setShowStankTicketGate(false)}
        />
      )}

      {showAuth && (
        <AuthModal
          onClose={() => {
            setShowAuth(false);
            setAuthDefaultTab("login");
          }}
          defaultTab={authDefaultTab}
        />
      )}

      {searchOpen && (
        <Suspense fallback={null}>
          <SiteSearch open onClose={() => setSearchOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
