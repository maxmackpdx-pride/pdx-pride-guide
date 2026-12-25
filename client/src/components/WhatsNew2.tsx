import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, Coffee, X } from "lucide-react";
import { useLocation, useSearch } from "wouter";
import { readRoom, discoveryRooms } from "@shared/discoveryRooms";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { useHubPanel } from "@/context/HubPanelContext";
import { useTipLinks } from "@/hooks/useTipLinks";
import { claimFirstRun, firstRunOwner, releaseFirstRun } from "@/lib/firstRunBanner";
import { COMMUNITY_STANDARDS_GATE_ENABLED, userHasCurrentCommunityStandards } from "@shared/communityStandards";
import "./WhatsNew2.css";

const guides = {
  hub: ["Hub", "Find your Deck", "Open Deck for your guest passes, saved events, places and posts.", "--neon-cyan"],
  eventz: ["Eventz", "Build your night", "Open an event to add it to My Schedule, then come back to see what’s next.", "--room-eventz"],
  placez: ["Placez", "Find your spot", "Use Discover to browse, narrow the list with filters and follow places you want to visit.", "--room-placez"],
  scenez: ["Scenez", "Find your people", "Open a community to see its membership options, updates and chat access.", "--neon-blue"],
  outzide: ["Outzide", "Plan a day out", "Open a destination to check conditions, meet people and coordinate rides.", "--room-outz"],
  afterz: ["Afterz", "Invite a friend", "Hosting? Share your private invite link by text. You can review requests from your guest list.", "--room-afterz"],
  zaydark: ["ZayDark", "Go Live on your terms", "Join City Chat or go Live to swipe. A mutual like opens the option to connect. Your location stays private.", "--room-zaydark"],
  ridez: ["Ridez", "Need a ride or offering one?", "Choose now or later, then pick a destination. Follow up in Inbox.", "--neon-orange"],
  boardz: ["Glitz", "See what’s in the market", "Browse Artitz, Giftz and Sellz, then save the ones you want to revisit.", "--room-glitz"],
  mizzed: ["Mizzed", "Get a second chance", "Describe a missed connection and where it happened. Leave private details out of your public post.", "--room-mizzed"],
  gigz: ["Gigz", "Find work or hire", "Show your work with a photo and skills. Post your talent card to the Flyer Wall once every 90 days.", "--room-gigz"],
  housing: ["My Hoüz", "Make a home together", "Look for a room, list an opening or start a household with others.", "--room-hauz"],
  giftz: ["Giftz", "Pass it on", "Give something away or ask the community for something you need. Everything here is free.", "--room-giftz"],
  sellz: ["Sellz", "Find a second life", "Shop secondhand finds or list something of your own.", "--room-sellz"],
  needz: ["Needz", "Start with your situation", "Choose from 15 guides and copy a question to ask when you reach out for help.", "--neon-green"],
} as const;
const glitz = ["Glitz", "Shop the community", "Find gifts, secondhand listings and local art together in Giftz, Sellz and Artitz.", "--room-glitz"] as const;
const discoveryGuides = discoveryRooms.map(room =>
  room === "boardz" ? glitz : guides[room === "houz" ? "housing" : room]);
const standardGuides = Object.values(guides);
type Room = keyof typeof guides;
type Panel = Room | "welcome";
const routes = new Map<string,Room>([
  ["/","hub"], ["/hub","hub"], ["/events","eventz"], ["/directory","placez"],
  ["/scenez","scenez"], ["/outzide","outzide"], ["/outzide/places","outzide"], ["/needz","needz"],
]);
const boards = new Map<string,Room>([
  ["gigz","gigz"], ["giftz","giftz"], ["sellz","sellz"], ["mizzed","mizzed"],
  ["housing","housing"], ["houz","housing"], ["outz","outzide"], ["all","boardz"],
]);
const modes = new Map<string,Room>([
  ["mapz","placez"], ["outzide","outzide"], ["boardz","boardz"], ["afterz","afterz"], ["zaydark","zaydark"],
]);

// Only bare browsing surfaces can trigger a prompt. Invite links, individual
// cards, prefilled searches, account screens and task routes keep priority.
function browsingRoom(path: string, search: string) {
  const p = new URLSearchParams(search);
  if (path === "/b") {
    if (window.location.hash || [...p.keys()].some(key => !/^(drawer|utm_.*|gclid|fbclid)$/.test(key))) return;
    const drawer = p.has("drawer") ? readRoom(p.get("drawer")) : "hub";
    if (!drawer) return;
    return drawer === "houz" ? "housing" as const : drawer;
  }
  if (path === "/placez/map" && p.get("drawer")==="ridez" && !window.location.hash && [...p.keys()].every(k=>k==="mode" || k==="drawer")) return "ridez" as const;
  if (window.location.hash || [...p.keys()].some(k => !/^(mode|board|layer|tab|utm_.*|gclid|fbclid)$/.test(k))) return;
  if (p.has("tab") && (path !== "/hub" || !["hub","deck"].includes(p.get("tab")!))) return;
  if (path === "/boardz") return boards.get(p.get("board") || "all");
  if (path === "/map" || path === "/placez/map" || path === "/outzide") {
    const mode = p.get("mode") || (path === "/outzide" ? "outzide" : "mapz");
    const board = p.get("board") || p.get("layer");
    return board ? boards.get(board) : modes.get(mode);
  }
  return routes.get(path);
}

// A seen flag contains no post, invitation, location or message data.
const memory = new Map<string, boolean>();
function read(key: string) {
  try { return localStorage.getItem(key) === "1"; } catch { return !!memory.get(key); }
}
function write(key: string, value = true) {
  memory.set(key, value);
  try { localStorage.setItem(key, value ? "1" : "0"); } catch { /* Private browsing. */ }
}
const blockers = '[role="dialog"],[role="alertdialog"],[aria-modal="true"],dialog[open],.ride-check-banner,.rg-safety-open,[data-home-boot]';
function busy() {
  if (document.hidden || document.activeElement?.matches('input,textarea,select,[contenteditable="true"]')) return true;
  return Array.from(document.querySelectorAll<HTMLElement>(blockers)).some(node =>
    node.id !== "wnWelcome" && !node.closest('[hidden],[inert],[aria-hidden="true"]') &&
    node.getClientRects().length > 0 && getComputedStyle(node).visibility !== "hidden");
}
const tint = (token: string) => ({ "--wn-tint": "var(" + token + ")" } as CSSProperties);

function Welcome({ close, storage, discovery }: { close: () => void; storage: string; discovery: boolean }) {
  const entries = discovery ? discoveryGuides : standardGuides;
  const modal = useRef<HTMLDialogElement>(null);
  const {venmoUrl,venmoHandle} = useTipLinks();
  useEffect(() => {
    const node = modal.current!;
    node.showModal();
    node.scrollTop = 0;
    return () => node.close();
  }, []);
  return (
    <dialog id="wnWelcome" role="dialog" aria-modal="true" aria-labelledby="wnHeading" aria-describedby="wnNote" ref={modal} onCancel={close}>
      <div className="wn-art">
        <svg aria-hidden="true" viewBox="0 0 380 115" preserveAspectRatio="none">
          <defs>
            <linearGradient id="wnLight">
              <stop stopColor="var(--neon-magenta)"/><stop offset=".19" stopColor="var(--neon-orange)"/>
              <stop offset=".36" stopColor="var(--day-wed)"/><stop offset=".53" stopColor="var(--neon-green)"/>
              <stop offset=".69" stopColor="var(--neon-cyan)"/><stop offset=".82" stopColor="var(--neon-blue)"/>
              <stop offset="1" stopColor="var(--neon-violet)"/>
            </linearGradient>
            <path id="wnCurve" d="M-20 11 Q40 138 190 108 T400 -5" fill="none" stroke="url(#wnLight)"/>
          </defs>
          <use href="#wnCurve" opacity=".4" y="-6"/><use href="#wnCurve" opacity=".2" y="-12"/>
          <use href="#wnCurve" opacity=".1" y="-18"/><use href="#wnCurve" strokeWidth="2.5"/>
        </svg>
        <img alt="ZayList" width={2393} height={824} src="/brand/family/zaylist-primary.svg"/>
        <button type="button" onClick={close} aria-label="Close welcome"><X size={20} aria-hidden/></button>
      </div>
      <div className="wn-body">
        <h1 id="wnHeading">Welcome to <span>2.0</span></h1>
        <p id="wnNote">I’ve spent the last six months building this for our community, and I’m so excited to share it with you all. We’re still in beta, so you might run into a few bugs.</p>
        <p className="wn-sign">Tucker</p>
        <div className="wn-list">
          <p><b>Hub</b> Find your guest passes and saved cards together in Deck.</p>
          <p><b>Afterz</b> Text a private invite link to a friend.</p>
          <p><b>Share</b> Send a link or save a scannable card for a friend.</p>
        </div>
        <details>
          <summary>Explore all {entries.length} worlds</summary>
          <div className="wn-guide">{entries.map(([name,,copy,token]) =>
            <p key={name} style={tint(token)}><b>{name}</b> {copy}</p>)}</div>
        </details>
        <label className="wn-pref"><input type="checkbox" defaultChecked={!read(storage+"skip")} onChange={e=>write(storage+"skip", !e.target.checked)}/>Show a tip on my first visit to each world</label>
        <button type="button" className="wn-start" onClick={close}>Let’s go</button>
        <footer><a className="wn-coffee" href={venmoUrl} target="_blank" rel="noopener noreferrer" aria-label={"Buy me a coffee on Venmo @"+venmoHandle}>
          <Coffee size={18} aria-hidden/>Buy me a coffee <span>Venmo</span><ArrowUpRight size={14} aria-hidden/>
        </a></footer>
      </div>
    </dialog>
  );
}

export default function WhatsNew2() {
  const {user,loading} = useAuth();
  const [location] = useLocation();
  const search = useSearch();
  const {open: inboxOpen} = useInboxSheet();
  const {isOpen: hubOpen} = useHubPanel();
  const path = location.replace(/\/+$/, "") || "/";
  const room = browsingRoom(path, search);
  // Landing on a specific world must never put a welcome dialog over it.
  const isWorldLink = path === "/b" && room !== "hub";
  const allowed = !loading && user && user.accountStatus !== "suspended" &&
    (!COMMUNITY_STANDARDS_GATE_ENABLED || userHasCurrentCommunityStandards(user));
  const storage = allowed ? "zaylist:whats-new:2.0:" + user.id + ":" : "";
  const [panel,setPanel] = useState<Panel|null>(null);
  const ownsSlot = useRef(false);
  const dismiss = useCallback(() => {
    if (ownsSlot.current) releaseFirstRun("welcome");
    ownsSlot.current = false;
    setPanel(null);
  }, []);
  useEffect(() => {
    if (!storage || inboxOpen || hubOpen) return;
    let timer = 0;
    const show = (manual = false) => {
      if (busy()) return;
      if (!manual && isWorldLink && !read(storage+"welcome")) return;
      const welcome = manual || (!!room && !read(storage+"welcome"));
      if (!welcome && (!room || read(storage+"skip") || read(storage+room))) return;
      if (!firstRunOwner()) ownsSlot.current = claimFirstRun("welcome");
      if (!manual && !ownsSlot.current) return;
      if (welcome) {
        setPanel("welcome");
        write(storage+"welcome");
        write(storage+"hub");
      } else if (room) {
        setPanel(room);
        write(storage+room);
      }
    };
    const replay = () => { window.clearTimeout(timer); timer = window.setTimeout(()=>show(true),80); };
    window.addEventListener("zaylist:whats-new",replay);
    window.addEventListener("hashchange",dismiss);
    if (room) timer = window.setTimeout(()=>show(), 1050);
    return () => {
      window.removeEventListener("zaylist:whats-new",replay);
      window.removeEventListener("hashchange",dismiss);
      window.clearTimeout(timer);
      dismiss();
    };
  }, [storage,location,search,room,isWorldLink,inboxOpen,hubOpen,dismiss]);

  useEffect(() => {
    if (!panel) return;
    // Give incoming invitations and urgent reminders precedence even when
    // they arrive asynchronously after the page finished loading.
    const observer = new MutationObserver(records => {
      if (records.some(r => Array.from(r.addedNodes).some(n => n instanceof Element &&
          (n.matches(blockers) || n.querySelector(blockers)))) && busy()) dismiss();
    });
    observer.observe(document.body,{childList:true,subtree:true});
    const outside = (e: Event) => {
      if (panel !== "welcome" && e.target instanceof Element && !e.target.closest("#wnTip")) dismiss();
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") dismiss(); };
    const timeout = panel === "welcome" ? 0 : window.setTimeout(()=>{
      if (!document.querySelector("#wnTip:focus-within,#wnTip:hover")) dismiss();
    },16000);
    document.addEventListener("pointerdown",outside,true);
    document.addEventListener("keydown",key);
    return () => {
      observer.disconnect();
      window.clearTimeout(timeout);
      document.removeEventListener("pointerdown",outside,true);
      document.removeEventListener("keydown",key);
    };
  },[panel,dismiss]);

  if (!panel || !storage || hubOpen || inboxOpen) return null;
  if (panel === "welcome") return createPortal(<Welcome storage={storage} close={dismiss} discovery={path === "/b"}/>,document.body);
  const [name,title,body,token] = path === "/b" && panel === "boardz" ? glitz : guides[panel];
  return createPortal(
    <aside id="wnTip" style={tint(token)} aria-label="World tip">
      <div role="status" aria-live="polite" aria-atomic="true"><small>{name}</small><h2>{title}</h2><p>{body}</p></div>
      <button type="button" data-wn="dismiss" onClick={dismiss} aria-label="Dismiss tip"><X size={20} aria-hidden/></button>
      <button type="button" data-wn="skip" onClick={()=>{write(storage+"skip");dismiss();}}>Skip all tips</button>
    </aside>,document.body);
}
