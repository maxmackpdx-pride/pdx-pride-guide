import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useSearch } from "wouter";
import { ActiveDrawer } from "@/components/home/DrawerHistory";
import { closeDrawerDestination } from "@/lib/drawerRoutes";
import { useAuth } from "@/context/AuthContext";
import { MOBILE_NAV_DISMISS, dismissMobileNavOverlays, type MobileNavDismissDetail } from "@/lib/mobileNavDismiss";
import { isLocalDemo } from "@/lib/localDemo";

const InboxOverlay = lazy(() => import("@/components/InboxOverlay"));
const AuthModal = lazy(() => import("@/components/AuthModal"));

import type { InboxGroupChatTarget } from "@/components/inbox/InboxGroupChat";

export type InboxSheetOpenOpts = {
  group?: InboxGroupChatTarget;
  showGuestPanel?: boolean;
  view?: "inbox" | "chats" | "posts" | "stats" | "alerts";
  account?: "personal" | "admin" | "owner";
  threadId?: string | null;
  queueFolder?: "active" | "inbox";
  queueBucket?: string;
  queueItem?: string;
};

type InboxSheetContextValue = {
  setDrawerHost: React.Dispatch<React.SetStateAction<HTMLElement | null>>;
  open: boolean;
  openOpts: InboxSheetOpenOpts | null;
  openSheet: (opts?: InboxSheetOpenOpts, trigger?: HTMLElement) => void;
  closeSheet: () => void;
  toggleSheet: (trigger?: HTMLElement) => void;
};

const InboxSheetContext = createContext<InboxSheetContextValue | null>(null);

// A guest's door waits here for sign-in. Session storage, because signing in
// remounts this provider.
const DOOR_KEY = "zaylist-inbox-door";
function readDoor(): InboxSheetOpenOpts | null {
  try {
    const raw = sessionStorage.getItem(DOOR_KEY);
    return raw ? (JSON.parse(raw) as InboxSheetOpenOpts) : null;
  } catch {
    return null;
  }
}
function writeDoor(opts: InboxSheetOpenOpts | null) {
  try {
    if (opts) sessionStorage.setItem(DOOR_KEY, JSON.stringify(opts));
    else sessionStorage.removeItem(DOOR_KEY);
  } catch {
    // Private mode: the guest signs in and opens the inbox themselves.
  }
}

export function InboxSheetProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [location, setLocation] = useLocation();
  const pathname = location.split("?")[0] || location;
  const search = useSearch();
  const inboxDoor = pathname === "/inbox" || pathname === "/inbox/";
  const threadId = inboxDoor ? new URLSearchParams(search).get("thread")?.trim() || null : null;
  const [open, setOpen] = useState(false);
  const [overlayActivated, setOverlayActivated] = useState(false);
  const [openOpts, setOpenOpts] = useState<InboxSheetOpenOpts | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [drawerHost, setDrawerHost] = useState<HTMLElement | null>(null);
  const [cardPortal, setCardPortal] = useState<HTMLElement | null>(null);
  const lastPathRef = useRef<string | null>(null);

  const openSheet = useCallback((opts?: InboxSheetOpenOpts, element?: HTMLElement) => {
    if (!user && !isLocalDemo() && !opts?.showGuestPanel) {
      // Anonymous callers used to set open=true on an unmounted overlay.
      // Resume only personal views. Group access is checked by the server.
      writeDoor({
        view: opts?.group ? "chats" : opts?.view === "alerts" ? "alerts" : opts?.view === "posts" ? "posts" : opts?.view === "chats" ? "chats" : "inbox",
        account: "personal",
        threadId: opts?.account && opts.account !== "personal" ? null : opts?.threadId,
        group: opts?.group && opts.group.kind !== "AFTERZ" && opts.group.kind !== "ZAYDARK_PARTY"
          && opts.group.kind !== "ZAYDARK_GROUP" && opts.group.kind !== "OUTZ_TRIP" && opts.group.kind !== "SCENE_GROUP" ? {
          kind: opts.group.kind, id: opts.group.id, title: opts.group.title, calendarDate: opts.group.calendarDate,
        } : undefined,
      });
      setAuthOpen(true);
      return;
    }
    const focus = element ?? document.activeElement;
    trigger.current = focus instanceof HTMLElement && focus !== document.body ? focus : null;
    setCardPortal(focus instanceof HTMLElement ? focus.closest<HTMLElement>(".zay-card-stage") : null);
    dismissMobileNavOverlays("inbox");
    setOverlayActivated(true);
    setOpenOpts(opts ?? null);
    setOpen(true);
  }, [user]);

  useEffect(() => {
    // Keep push/share destinations reloadable while their sheet is open.
    // Ordinary in-drawer opens never replace the current world's URL.
    if (inboxDoor && authLoading) return;
    const key = inboxDoor ? JSON.stringify([pathname, threadId, user?.id]) : pathname;
    const prevPath = lastPathRef.current;
    if (prevPath === key) return;
    lastPathRef.current = key;
    if (prevPath !== null || inboxDoor) { writeDoor(null); setAuthOpen(false); }
    if (inboxDoor) {
      openSheet({view:"inbox", account:"personal", threadId, showGuestPanel:true});
      return;
    }
    setOpen(false);
    setOpenOpts(null);
  }, [pathname, inboxDoor, threadId, authLoading, user?.id, openSheet]);

  useEffect(() => {
    if (!user) return;
    const door = readDoor();
    if (!door) return;
    writeDoor(null);
    setAuthOpen(false);
    openSheet(door);
  }, [user, openSheet]);

  const closeSheet = useCallback(() => {
    setOpen(false);
    setOpenOpts(null);
  }, []);
  const dismissSheet = useCallback(() => {
    closeSheet();
    if (inboxDoor) closeDrawerDestination(setLocation, "/");
  }, [closeSheet, inboxDoor, setLocation]);
  const toggleSheet = useCallback((element?: HTMLElement) => {
    if (open) closeSheet();
    else openSheet(undefined, element);
  }, [open, closeSheet, openSheet]);
  useEffect(() => {
    const dismiss = (event: Event) => {
      if ((event as CustomEvent<MobileNavDismissDetail>).detail?.except !== "inbox") closeSheet();
    };
    window.addEventListener(MOBILE_NAV_DISMISS, dismiss);
    return () => window.removeEventListener(MOBILE_NAV_DISMISS, dismiss);
  }, [closeSheet]);

  const value = useMemo(
    () => ({ open, openOpts, openSheet, closeSheet, toggleSheet, setDrawerHost }),
    [open, openOpts, openSheet, closeSheet, toggleSheet],
  );

  // Members always; localhost/Vite also mounts the sheet so glass chrome can demo.
  const showOverlay = Boolean(user) || isLocalDemo() || openOpts?.showGuestPanel;
  const awaitingDrawer = inboxDoor && !drawerHost && window.matchMedia("(max-width: 959px)").matches;

  return (
    <InboxSheetContext.Provider value={value}>
      {children}
      {showOverlay && overlayActivated && (
        <div className="inbox-sheet-host" aria-hidden={!open}>
          <Suspense fallback={null}>
            <InboxOverlay
              key={String(user?.id) + "/" + Boolean(user?.isAdmin || user?.isSuperAdmin) + "/" + Boolean(user?.isPrimaryOwner)}
              open={open && !awaitingDrawer}
              drawerHost={drawerHost}
              showGuestPanel={openOpts?.showGuestPanel}
              trigger={trigger}
              onClose={dismissSheet}
              onNavigate={closeSheet}
              initialView={openOpts?.view}
              initialAccount={openOpts?.account}
              initialQueueFolder={openOpts?.queueFolder}
              initialQueueBucket={openOpts?.queueBucket}
              initialQueueItem={openOpts?.queueItem}
              initialThreadId={openOpts?.threadId}
              initialGroup={openOpts?.group}
              cardPortal={cardPortal}
            />
          </Suspense>
        </div>
      )}
      {authOpen && !user && (
        <Suspense fallback={null}>
          <AuthModal onClose={(reason) => {
            if (reason !== "success") { writeDoor(null); dismissSheet(); }
            setAuthOpen(false);
          }} />
        </Suspense>
      )}
    </InboxSheetContext.Provider>
  );
}

export function useInboxSheet() {
  const ctx = useContext(InboxSheetContext);
  if (!ctx) throw new Error("useInboxSheet must be used within InboxSheetProvider");
  return ctx;
}

// A direct link may load the sheet before the lazy home route. React detaches
// this ref on a handoff and reattaches it when Back restores the same drawer.
export function useInboxHostRef() {
  const active = useContext(ActiveDrawer);
  const { setDrawerHost } = useInboxSheet();
  const host = useRef<HTMLElement | null>(null);
  return useCallback((node: HTMLElement | null) => {
    if (!active) return;
    const previous = host.current;
    host.current = node;
    setDrawerHost(current => node ?? (current === previous ? null : current));
  }, [active, setDrawerHost]);
}
