import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Bell, CalendarDays } from "lucide-react";
import { useWorkItems } from "../hub/WorkActivity";
import { createPortal } from "react-dom";
import * as Dialog from "@radix-ui/react-dialog";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { useUnreadCount } from "@/hooks/useUnreadCount";
import { DonateMenuItem, ProfileMenuPanel, SiteSearch, useSiteSearchHotkey } from "../Nav";
import AuthModal from "../AuthModal";
import StankTicketGate from "../StankTicketGate";
import UserAvatar from "../UserAvatar";
import { worlds } from "./WorldSlider2";
import "./mobile-lip.css";

const searchRooms = [
  { label: "Home", href: "/" },
  ...worlds.map(([room, name]) => room === "boardz"
    ? {label: "Glitz", href: "/?drawer=glitz"}
    : {label: name, href: "/?drawer=" + room}),
  { label: "Mizzed", href: "/b?drawer=mizzed" },
  { label: "Giftz", href: "/?drawer=glitz&board=giftz" },
  { label: "Sellz", href: "/?drawer=glitz&board=sellz" },
  { label: "Artitz", href: "/?drawer=glitz&board=artitz" },
  { label: "Flyer Wall", href: "/flyer-wall" },
  { label: "Placez map", href: "/placez/map?mode=mapz" },
  { label: "Outzide map", href: "/map?mode=outzide" },
  { label: "Afterz map", href: "/map?mode=afterz" },
  { label: "ZayDark map", href: "/map?mode=zaydark" },
];

type LipProps = {
  children: ReactNode;
  joinRequest?: number;
  onDeck: () => void;
  onHub: () => void;
};

type Overlay = "search" | "account" | "login" | "register" | "gate" | null;

export default function MobileLip({ children, onDeck, onHub, joinRequest }: LipProps) {
  const [location] = useLocation();
  const { user, loading, logout } = useAuth();
  const { openSheet } = useInboxSheet();
  const unread = useUnreadCount();
  const work=useWorkItems();
  const pending=work.isError ? 0 : work.data?.filter(item=>!item.read).length??0;
  const [overlay, setOverlay] = useState<Overlay>(null);
  const lastJoin = useRef(joinRequest);
  const close = () => setOverlay(null);
  const search = () => setOverlay("search");
  useSiteSearchHotkey(search);

  useEffect(() => {
    if (joinRequest && joinRequest !== lastJoin.current) setOverlay("register");
    lastJoin.current = joinRequest;
  }, [joinRequest]);

  // The mobile home replaces Nav, including its direct Join and story links.
  useEffect(() => {
    if (loading || user) return;
    const url = new URL(window.location.href);
    const params = url.searchParams;
    if (!["register", "join", "signup"].includes(params.get("auth")?.toLowerCase() || "")) return;
    setOverlay(["stank", "stank-egg"].includes(params.get("from")?.toLowerCase() || "") ? "gate" : "register");
    params.delete("auth");
    params.delete("from");
    window.history.replaceState(window.history.state, "", url);
  }, [loading, user, location]);

  return (
    <div className="mobile-lip">
      <div className="mobile-lip__side">
        <button type="button" className="mobile-lip__control" aria-label="Search Zaylist" onClick={search}>
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
            <circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" />
          </svg>
        </button>
        <Link href="/flyer-wall" state={{ flyerFromZaylist: true }}
          className="mobile-lip__control" aria-label="Flyer Wall">
          <svg viewBox="0 0 32 24" width="30" height="23" aria-hidden="true">
            <path d="M2 9V7a2 2 0 0 1 2-2h24a2 2 0 0 1 2 2v2a3 3 0 0 0 0 6v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-2a3 3 0 0 0 0-6Z" />
            <path d="M22.5 7.5v1.8M22.5 11.1v1.8M22.5 14.7v1.8" />
          </svg>
        </Link>
        {user && <Link href="/schedule" state={{fromDrawer:true}} className="mobile-lip__control" aria-label="Schedule"><CalendarDays size={23} aria-hidden/></Link>}
      </div>
      {children}
      <div className="mobile-lip__side">
        {user && <button type="button" className="mobile-lip__control" aria-label={pending?"Notifications, "+pending+" unread work updates":"Notifications"}
          onClick={e=>openSheet({view:"alerts",account:"personal"},e.currentTarget)}>
          <Bell size={23} aria-hidden/>
          {pending>0 && <span className="mobile-lip__badge" aria-hidden>{pending>99?"99+":pending}</span>}
        </button>}
        <button type="button" className="mobile-lip__control"
          aria-label={user ? (unread ? `Inbox, ${unread} unread` : "Inbox") : "Sign in to open inbox"}
          disabled={loading && !user}
          onClick={event => openSheet({ view: "inbox", account: "personal", showGuestPanel: true }, event.currentTarget)}>
          <svg viewBox="0 0 24 24" width="29" height="29" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 7 8.5 6 8.5-6" />
          </svg>
          {user && unread > 0 && <span aria-hidden="true" className="mobile-lip__badge">{unread > 99 ? "99+" : unread}</span>}
        </button>
        <Dialog.Root open={overlay === "account"} onOpenChange={open => setOverlay(open ? "account" : null)}>
          <Dialog.Trigger type="button" className="mobile-lip__control" disabled={loading && !user}
            aria-label={user ? `Open profile menu: ${user.displayName || user.username}` : "Join, sign in or learn about Zaylist"}>
            {user ? <UserAvatar username={user.username} displayName={user.displayName} photoUrl={user.photoUrl}
              avatarChoice={user.avatarChoice} avatarRing={user.avatarRing} size={36} />
              : <span className="mobile-lip__join">{loading ? "…" : "Join"}</span>}
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="mobile-lip-shade" />
            <Dialog.Content className="mobile-lip-account" aria-describedby={undefined}>
              <Dialog.Title className="sr-only">Your Zaylist account</Dialog.Title>
              {user ? <ProfileMenuPanel user={user} profilePath={`/u/${encodeURIComponent(user.username)}`}
                location={location} onClose={close} logout={logout} home={{ onHub, onDeck }} />
                : <div className="site-profile-menu__panel">
                  <Link className="site-profile-menu__item" state={{ fromDrawer: true }} href="/about" onClick={close}>About Zaylist</Link>
                  <DonateMenuItem guest onClose={close} />
                  <button className="site-profile-menu__item" type="button" onClick={() => setOverlay("login")}>Sign in</button>
                  <button className="site-profile-menu__item site-profile-menu__workspace" type="button" onClick={() => setOverlay("register")}>Join Zaylist</button>
                </div>}
              <Dialog.Close className="mobile-lip-account__close" aria-label="Close account menu">×</Dialog.Close>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
      {overlay === "search" && createPortal(<Suspense fallback={null}><SiteSearch open roomLinks={searchRooms} onClose={close} /></Suspense>, document.body)}
      {overlay === "gate" && createPortal(<StankTicketGate onContinue={() => setOverlay("register")} onClose={close} />, document.body)}
      {(overlay === "login" || overlay === "register") && <AuthModal defaultTab={overlay} onClose={close} />}
    </div>
  );
}
