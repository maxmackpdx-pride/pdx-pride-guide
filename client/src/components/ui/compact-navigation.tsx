import { useEffect, useRef, useState } from "react";
import { Link, useSearch } from "wouter";
import { motion, useReducedMotion } from "motion/react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import * as Dialog from "@radix-ui/react-dialog";
import { Mail, Home, Info, CalendarDays, MapPin, Map, TreePine, Layers, House, LayoutGrid, PanelsTopLeft, ChevronDown, Menu, X, MessageCircle, LifeBuoy, type LucideIcon } from "lucide-react";
import { PRIMARY_NAV, navLinkActive, mapWorldNeedsReload, type NavEntry } from "@/lib/siteNav";
import { MOBILE_NAV_DISMISS, dismissMobileNavOverlays } from "@/lib/mobileNavDismiss";
import { ButtonGlassOptics } from "@/components/ui/button-glass-optics";
import HubTriggerContent from "@/components/hub/HubTriggerContent";
import { useHubPanel } from "@/context/HubPanelContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { useInboxAttentionCount } from "@/hooks/useInboxAttentionCount";
import { useWorkItems } from "@/components/hub/WorkActivity";
import ZLineIcon from "@/components/ZLineIcon";

const ICONS: Record<string, LucideIcon> = {
  Home, About: Info, Eventz: CalendarDays, Placez: MapPin, Mapz: Map,
  OutZide: TreePine, "Z/Lists": Layers, "Haüz": House, "Our BoardZ": LayoutGrid, Boards: LayoutGrid, Resources: LifeBuoy, NEEDZ: LifeBuoy,
};
const entryKey = (entry: NavEntry) => entry.type === "link" ? entry.href : entry.id;
const entryActive = (entry: NavEntry, location: string) => entry.type === "link"
  ? navLinkActive(location, entry.href)
  : entry.items.some(item => navLinkActive(location, item.href));

function useQuietMotion() {
  const reduced = useReducedMotion();
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    const update = () => setCalm(document.documentElement.classList.contains("calm-mode") || document.documentElement.dataset.calm === "true");
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-calm"] });
    return () => observer.disconnect();
  }, []);
  return reduced || calm;
}

export function CompactNavigation({ location, onNavigate, entries = PRIMARY_NAV, textOnly = false }: { location: string; onNavigate: () => void; entries?: NavEntry[]; textOnly?: boolean }) {
  const search = useSearch();
  const activeLocation = `${location.split("?")[0]}${search ? `?${search}` : ""}`;
  const [focused, setFocused] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const quiet = useQuietMotion();
  useEffect(() => { setOpen(null); setFocused(null); }, [location]);
  useEffect(() => {
    const close = () => setOpen(null);
    window.addEventListener(MOBILE_NAV_DISMISS, close);
    return () => window.removeEventListener(MOBILE_NAV_DISMISS, close);
  }, []);
  return <div className="znav-rail" onMouseLeave={() => setFocused(null)}>
    {entries.map(entry => {
      const key = entryKey(entry);
      const Icon = ICONS[entry.label];
      const active = entryActive(entry, activeLocation);
      // A folder like Boards borrows the accent of the room you're in.
      const accent = entry.type === "dropdown" ? entry.items.find(item => navLinkActive(activeLocation, item.href))?.accent ?? entry.accent : entry.accent;
      const expanded = open === key || (focused ? focused === key : active);
      const content = textOnly ? <><ButtonGlassOptics /><span className="znav-caption">{entry.label}</span>{entry.type === "dropdown" && <ChevronDown className="znav-chevron" size={13} aria-hidden="true" />}</> : <><ButtonGlassOptics /><span className="znav-icon-row"><Icon size={20} strokeWidth={1.8} aria-hidden="true" />
        <motion.span initial={false} animate={{ width: expanded ? 66 : 0, opacity: expanded ? 1 : 0, marginLeft: expanded ? 7 : 0 }} transition={quiet ? { duration: 0 } : { width: { type: "spring", stiffness: 350, damping: 32 }, opacity: { duration: 0.19 }, marginLeft: { duration: 0.19 } }} className="znav-expanding-label">{entry.label}</motion.span>
        {entry.type === "dropdown" && <ChevronDown className="znav-chevron" size={11} aria-hidden="true" />}
      </span><span className="znav-caption" aria-hidden="true">{entry.label}</span></>;
      const className = `znav-control pdx-glass-rebind${textOnly ? " znav-control--text" : ""}${active ? " is-active" : ""}${open === key ? " is-open" : ""}`;
      return <div key={key} className={`znav-item${entry.label === "About" ? " znav-item--split" : ""}`} data-accent={accent}>
        {entry.type === "link" ? <Link href={entry.href} className={className} data-accent={entry.accent} aria-label={entry.label} aria-current={active ? "page" : undefined} onMouseEnter={() => setFocused(key)} onFocus={() => setFocused(key)} onBlur={() => setFocused(null)} onClick={onNavigate}>{content}</Link> :
          <DropdownMenu.Root open={open === key} onOpenChange={value => { if (value) dismissMobileNavOverlays(); setOpen(value ? key : null); }}>
            <DropdownMenu.Trigger className={className} data-accent={accent} aria-label={entry.label} onMouseEnter={() => setFocused(key)} onFocus={() => setFocused(key)} onBlur={() => setFocused(null)}>{content}</DropdownMenu.Trigger>
            <DropdownMenu.Portal><DropdownMenu.Content className="znav-dropdown" data-glass-piece="overlay" aria-label={entry.label} sideOffset={10} align={entry.id === "boards" ? "end" : "start"} collisionPadding={12}>
              {entry.eyebrow && <DropdownMenu.Label className="znav-eyebrow">{entry.eyebrow}</DropdownMenu.Label>}
              {entry.items.map(item => <DropdownMenu.Item asChild key={item.href}><Link href={item.href} className="znav-menu-link pdx-glass-rebind" data-accent={item.accent ?? entry.accent} aria-current={navLinkActive(activeLocation, item.href) ? "page" : undefined} onClick={event => {
                onNavigate(); setOpen(null);
                if (mapWorldNeedsReload(location, item.href)) { event.preventDefault(); window.location.assign(item.href); }
              }}>{item.label}</Link></DropdownMenu.Item>)}
            </DropdownMenu.Content></DropdownMenu.Portal>
          </DropdownMenu.Root>}
      </div>;
    })}
  </div>;
}

/** A deliberate activation opens Updates. Hovering and holding cannot navigate. */
export function CompactHubLink({ onNavigate, textOnly = false }: { active: boolean; unreadCount?: number; onNavigate: () => void; textOnly?: boolean }) {
  const { isOpen, hasNewActivity, openHub } = useHubPanel();
  return <button type="button" className={`znav-control znav-hub hub-disclosure pdx-glass-rebind${textOnly ? " znav-control--text" : ""}${isOpen ? " is-active" : ""}`} data-accent="cyan" data-hub-trigger
    title="Updates" aria-current={isOpen ? "page" : undefined} aria-label={hasNewActivity ? "Updates, new activity" : "Updates"}
    onClick={event => { onNavigate(); openHub(event.currentTarget); }}>
    <HubTriggerContent hasNewActivity={hasNewActivity} />
  </button>;
}

/** Inbox lives beside Hub. Its badge carries the attention count: unread
 * messages plus the admin queue plus the owner desk (guide floating-inbox),
 * so pending approvals show before the panel opens. */
export function CompactInboxLink({ onNavigate }: { onNavigate: () => void }) {
  const { open, openSheet, closeSheet } = useInboxSheet();
  const { unread, actionQueue, total } = useInboxAttentionCount();
  const label = total > 0 ? `Inbox, ${unread} unread${actionQueue > 0 ? `, ${actionQueue} to review` : ""}` : "Inbox";
  return <button type="button" className={`znav-control znav-hub hub-disclosure pdx-glass-rebind${open ? " is-active" : ""}`} data-accent="cyan" data-inbox-open-trigger="header" aria-controls="inbox-panel" aria-expanded={open} aria-haspopup="dialog" aria-label={label} title="Inbox" onClick={event => {
    onNavigate();
    if (open) closeSheet();
    else openSheet({ view: "inbox", account: "personal" }, event.currentTarget);
  }}><HubTriggerContent icon={Mail} count={total} /></button>;
}

/** Tucker (Dec 20-21 2026): notifications live in a bell next to Inbox, "basically
 * another notifications inbox". Same view and count as the phone lip's bell. */
export function CompactAlertsLink({ onNavigate }: { onNavigate: () => void }) {
  const { open, openOpts, openSheet, closeSheet } = useInboxSheet();
  const work = useWorkItems();
  const pending = work.isError ? 0 : work.data?.filter(item => !item.read).length ?? 0;
  const active = open && openOpts?.view === "alerts";
  return <button type="button" className={`znav-control znav-hub hub-disclosure pdx-glass-rebind${active ? " is-active" : ""}`} data-accent="cyan" data-alerts-open-trigger="header" aria-controls="inbox-panel" aria-expanded={active} aria-haspopup="dialog" aria-label={pending > 0 ? `Notifications, ${pending} unread work updates` : "Notifications"} title="Notifications" onClick={event => {
    onNavigate();
    if (active) closeSheet();
    else openSheet({ view: "alerts", account: "personal" }, event.currentTarget);
  }}>
    <ButtonGlassOptics />
    <ZLineIcon name="alerts" size={22} className="hub-disclosure__glyph" />
    {pending > 0 && <span className="hub-disclosure__count" aria-hidden>{pending > 9 ? "9+" : pending}</span>}
  </button>;
}

/** The same caption rail scrolls within the phone header, below account controls. */
export function MobileExploreNavigation({ location, onMessages }: { location: string; onMessages: () => void }) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<string | null>(null);
  const messagesPending = useRef(false);
  useEffect(() => { setOpen(false); setGroup(null); }, [location]);
  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener(MOBILE_NAV_DISMISS, close);
    return () => window.removeEventListener(MOBILE_NAV_DISMISS, close);
  }, []);
  return <Dialog.Root open={open} onOpenChange={value => { if (value) dismissMobileNavOverlays(); setOpen(value); }}>
    <div className="znav-mobile-row"><nav className="znav-mobile-scroll" aria-label="Mobile primary navigation"><CompactNavigation location={location} onNavigate={() => dismissMobileNavOverlays()} /></nav><Dialog.Trigger className="znav-control znav-explore-trigger pdx-glass-rebind" data-accent="cyan" aria-label="Explore all navigation"><span className="znav-icon-row"><Menu size={20} aria-hidden="true" /></span><span className="znav-caption" aria-hidden="true">Explore</span></Dialog.Trigger></div>
    <Dialog.Portal><Dialog.Overlay className="znav-scrim" /><Dialog.Content className="znav-mobile-sheet" data-glass-piece="overlay" onCloseAutoFocus={event => {
      if (messagesPending.current) { event.preventDefault(); messagesPending.current = false; onMessages(); }
    }}>
      <div className="znav-sheet-heading"><Dialog.Title>Explore Zaylist</Dialog.Title><Dialog.Close className="znav-close" aria-label="Close navigation"><X size={20} /></Dialog.Close></div>
      <Dialog.Description className="sr-only">Choose a page or open a destination group.</Dialog.Description>
      <nav aria-label="Mobile destinations">{PRIMARY_NAV.map(entry => {
        const Icon = ICONS[entry.label];
        if (entry.type === "link") return <Link key={entry.href} href={entry.href} className="znav-menu-link pdx-glass-rebind" data-accent={entry.accent} aria-current={entryActive(entry, location) ? "page" : undefined} onClick={() => setOpen(false)}><Icon size={19} aria-hidden="true" />{entry.label}</Link>;
        return <div key={entry.id}><button className="znav-menu-link pdx-glass-rebind" data-accent={entry.accent} aria-expanded={group === entry.id} aria-controls={`znav-mobile-${entry.id}`} onClick={() => setGroup(group === entry.id ? null : entry.id)}><Icon size={19} aria-hidden="true" />{entry.label}<ChevronDown size={15} className="znav-group-chevron" /></button>
          {group === entry.id && <div id={`znav-mobile-${entry.id}`} className="znav-mobile-group">{entry.items.map(item => <Link key={item.href} href={item.href} className="znav-menu-link pdx-glass-rebind" data-accent={item.accent} onClick={() => setOpen(false)}>{item.label}</Link>)}</div>}
        </div>;
      })}<button className="znav-menu-link pdx-glass-rebind" onClick={() => { messagesPending.current = true; setOpen(false); }}><MessageCircle size={19} aria-hidden="true" />Messages</button></nav>
    </Dialog.Content></Dialog.Portal>
  </Dialog.Root>;
}
