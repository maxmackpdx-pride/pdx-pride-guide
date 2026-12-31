import { createContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Router, useLocation, type RouterProps } from "wouter";
import { useHistoryState, useSearch } from "wouter/use-browser-location";

type Visit = { id: string; path: string; search: string };
// A card belongs to its visit. Detach, remember scroll and restore focus
// together with the drawer when the user opens another destination.
export const VisitHost = createContext<HTMLElement | null>(null);
export const ActiveDrawer = createContext(true);
type HandOff = { placeSearch?: string; drawerVisit?: string; fromDrawer?: boolean; eventFromBrowse?: boolean; builderFromBrowse?: boolean; flyerFromZaylist?: boolean };

// Save just a visit key. Filters, members, locations and drafts stay in the
// mounted component and never get serialized into another history entry.
export const navigateDrawer: NonNullable<RouterProps["aroundNav"]> = (navigate, to, options) => {
  const state: HandOff = options?.state ?? {};
  const handoff = state.fromDrawer || state.eventFromBrowse || state.builderFromBrowse || state.flyerFromZaylist;
  const current: HandOff = window.history.state ?? {};
  // A directory dialog is an overlay within the current visit. Preserve
  // the route and Back entry without detaching the existing map and list.
  if (state.fromDrawer && state.placeSearch && !options?.replace) {
    navigate(to, {...options, state: {...state, drawerVisit: current.drawerVisit}});
  } else if (options?.replace && current.drawerVisit && !state.drawerVisit) {
    // Changing a tab, picker selection or filter replaces this visit.
    navigate(to, { ...options, state: { ...state, fromDrawer: true, drawerVisit: current.drawerVisit } });
  } else if (!options?.replace && (handoff || /[?&](builder|mapRoom)=/.test(to))) {
    navigate(to, { ...options, state: { ...state, fromDrawer: true, drawerVisit: crypto.randomUUID() } });
  } else {
    navigate(to, options);
  }
};

// Only the active route is attached to the document. Keep the actual map,
// scroller and inputs alive across a drill-in, with their own Wouter location.
// This avoids a second live set of controls or duplicate IDs in the page.
function Surface({ visit, active, children }: { visit: Visit; active: boolean; children: ReactNode }) {
  const [, navigate] = useLocation();
  const host = useRef<HTMLDivElement>(null);
  const [container] = useState(() => {
    const element = document.createElement("div");
    element.style.display = "contents";
    return element;
  });
  const [ready, setReady] = useState(false);
  const focus = useRef<HTMLElement | null>(null);
  const scroll = useRef<Array<{ element: Element; top: number; left: number }>>([]);
  useLayoutEffect(() => {
    if (!active) return;
    host.current!.appendChild(container);
    setReady(true);
    focus.current?.focus({preventScroll:true});
    for (const {element, top, left} of scroll.current) {
      element.scrollTo({top, left, behavior: "instant"});
    }
    scroll.current = [];
    return () => {
      const el = document.activeElement;
      focus.current = el instanceof HTMLElement && container.contains(el) ? el : null;
      // A detached scroll container may lose its offset even though React
      // kept its contents. Include nested lists and horizontal tour rails.
      scroll.current = [];
      for (const element of container.querySelectorAll("*")) {
        const {scrollTop: top, scrollLeft: left} = element;
        if (top || left) scroll.current.push({element, top, left});
      }
      container.remove();
    };
  }, [active, container]);
  return <div ref={host} style={{display:"contents"}}>
    {ready && createPortal(<Router hook={() => [visit.path, navigate]} searchHook={() => visit.search}>
      <ActiveDrawer.Provider value={active}>
        <VisitHost.Provider value={container}>{children}</VisitHost.Provider>
      </ActiveDrawer.Provider>
    </Router>, container)}
  </div>;
}

export default function DrawerHistory({ children }: { children: ReactNode }) {
  const [path] = useLocation();
  const search = useSearch();
  const state = useHistoryState<HandOff | null>();
  const id = state?.drawerVisit ?? "";
  const [visits, setVisits] = useState<Visit[]>([{id, path, search}]);
  const last = visits[visits.length - 1];
  if (last.path !== path || last.search !== search || last.id !== id) {
    const found = visits.findIndex(visit => visit.id === id);
    // Normal world switches reuse the surface. Only explicit handoffs stack.
    // Bound retention even for long chains of related-event links.
    const parents = found >= 0 ? visits.slice(0, found) : id ? visits.slice(-3) : [];
    setVisits([...parents, {id, path, search}]);
  }
  return visits.map(visit => <Surface key={visit.id} visit={visit} active={visit === last}>{children}</Surface>);
}
