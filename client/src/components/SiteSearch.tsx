import { listingHref } from "@/lib/boardRoom";
import { searchBuildings } from "@shared/searchBuildings";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { useLocation } from "wouter";
import { ArrowUpRight, Search, X } from "lucide-react";
import { RESOURCE_CATEGORIES, type ResourceOrg } from "@/lib/resourcesData";
import { FOOD_PANTRIES, FOOD_RESOURCE } from "@/lib/foodPantries";
import { PRIMARY_NAV } from "@/lib/siteNav";

type SearchHit = { key: string; label: string; subtitle: string; detail?: string; href: string; building?: string };
type SearchGroup = { label: string; hits: SearchHit[] };
type PlatformHit = { id: string; type: string; name: string; summary?: string | null; url: string; address?: string | null; venueName?: string; neighborhood?: string; placeType?: string; location?: string; category?: string; memberCount?: number };
type SiteSearchProps = { roomLinks?: {label:string;href:string}[]; open: boolean; onClose: () => void };

const PLATFORM_TYPES = "event,place,community,listing,gig,guide,profile,organization";
const GROUP_LABELS: Record<string, string> = {
  event: "EVENTZ", place: "PLACEZ", community: "Z/LISTS", listing: "SELLZ", gig: "GIGZ",
  guide: "GUIDES", profile: "PEOPLE", organization: "ORGANIZATIONS",
};
const GROUP_ORDER = ["NEEDZ", "EVENTZ", "PLACEZ", "Z/LISTS", "SELLZ", "GIGZ", "GUIDES", "PEOPLE", "ORGANIZATIONS", "PAGES"];
const RESOURCE_ROWS = RESOURCE_CATEGORIES.flatMap((category) =>
  (category.id === "food" ? [...category.orgs, FOOD_RESOURCE] : category.orgs).map((org) => ({ org, category })),
);
const PAGE_LINKS = PRIMARY_NAV.flatMap((entry) => entry.type === "link" ? [{ label: entry.label, href: entry.href }] : entry.items);

function normalized(text: string) {
  return text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function resourceScore(org: ResourceOrg, categoryName: string, query: string) {
  const needle = normalized(query);
  const fields = [org.name, ...(org.aliases || []), org.desc, org.scope, categoryName,
    ...(org.serviceTags || []), ...(org.programs || []).flatMap((program) => [program.name, program.desc]),
    ...(org.locations || []).flatMap((place) => [place.name, place.address]),
    ...(org === FOOD_RESOURCE ? FOOD_PANTRIES.map((pantry) => pantry.name) : []),
  ].map(normalized);
  if (/^[\d\s()+.\-]+$/.test(query) && query.replace(/\D/g, "").length >= 3) {
    const digits = query.replace(/\D/g, "");
    return fields.some((field) => field.replace(/\D/g, "").includes(digits)) ? 1 : 0;
  }
  if (fields[0].includes(needle)) return 1;
  if (fields.some((field) => field.includes(needle))) return 0.8;
  const words = fields.join(" ").split(/\s+/);
  return needle.split(/\s+/).every((term) => words.some((word) => word.startsWith(term))) ? 0.5 : 0;
}
function resourceHits(query: string): SearchHit[] {
  if (query.length < 2) return [];
  const seen = new Set<string>();
  return RESOURCE_ROWS.flatMap(({ org, category }) => {
    if (seen.has(org.name)) return [];
    seen.add(org.name);
    const score = resourceScore(org, category.name, query);
    return score ? [{ score, org, category }] : [];
  }).sort((a, b) => b.score - a.score || a.org.name.localeCompare(b.org.name)).slice(0, 8).map(({ org, category }) => ({
    key: `resource-${org.name}`, label: org.name,
    subtitle: (org.serviceTags?.length ? org.serviceTags : [category.name]).join(" · "),
    detail: org.scope, href: `/needz?find=${encodeURIComponent(org.name)}`,
  }));
}
function platformGroups(objects: PlatformHit[]): SearchGroup[] {
  const groups = new Map<string, SearchHit[]>();
  for (const item of objects) {
    const label = GROUP_LABELS[item.type];
    if (!label || !item.url) continue;
    const subtitle = item.type === "event" ? [item.venueName, item.neighborhood].filter(Boolean).join(" · ")
      : item.type === "place" || item.type === "organization" ? [item.neighborhood, item.placeType].filter(Boolean).join(" · ")
      : item.type === "community" ? (typeof item.memberCount === "number" ? `${item.memberCount} members` : "")
      : item.type === "gig" ? item.location || "" : item.type === "listing" ? item.category || "" : item.summary || "";
    const hits = groups.get(label) || [];
    hits.push({ key: `${item.type}-${item.id}`, label: item.name, subtitle, href: item.url });
    groups.set(label, hits);
  }
  return [...groups].map(([label, hits]) => ({ label, hits }));
}

/** Sitewide search, opened from the nav or with Cmd/Ctrl+K. */
export default function SiteSearch({ open, onClose, roomLinks }: SiteSearchProps) {
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const currentQuery = query.trim();
  const remote = useInfiniteQuery({
    queryKey: ["site-search", user?.id ?? null, debouncedQ],
    enabled: open && debouncedQ.length >= 2 && debouncedQ === currentQuery,
    initialPageParam: "",
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({ q: debouncedQ, types: PLATFORM_TYPES, limit: "40" });
      if (pageParam) params.set("cursor", pageParam);
      const response = await fetch(`/api/v1/search?${params}`, { credentials: "include", signal });
      if (!response.ok) throw new Error("Search could not load");
      const result = await response.json() as { data: PlatformHit[]; meta?: { nextCursor?: string | null } };
      if (!Array.isArray(result.data)) throw new Error("Invalid search response");
      return result;
    },
    getNextPageParam: page => page.meta?.nextCursor || undefined,
    staleTime: 15_000,
    retry: false,
  });
  const objects = useMemo(() => currentQuery === debouncedQ ? remote.data?.pages.flatMap(page => page.data) ?? [] : [], [remote.data, currentQuery, debouncedQ]);
  const loading = currentQuery.length >= 2 && (currentQuery !== debouncedQ || remote.isPending);
  const failed = currentQuery === debouncedQ && remote.isError;
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    setDirectory(null); setQuery(""); setDebouncedQ(""); setActiveIndex(0);
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => { window.clearTimeout(timer); if (trigger?.isConnected) trigger.focus({ preventScroll: true }); };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => setDebouncedQ(query.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [query, open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab") {
        const controls = panelRef.current?.querySelectorAll<HTMLElement>('input,button:not([disabled]):not([tabindex="-1"])');
        const first = controls?.[0], last = controls?.[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  const [directory, setDirectory] = useState<string | null>(null);
  const buildings = useMemo(() => searchBuildings(objects), [objects]);
  const building = buildings.find(row => row.address === directory);
  const groups = useMemo<SearchGroup[]>(() => {
    if (building) {
      return [
        { label: building.address, hits: building.rooms.map(room => ({
          key: room.id, label: room.name, subtitle: [room.placeType, room.neighborhood].filter(Boolean).join(" · "), href: room.url,
        })) },
        ...platformGroups(building.related),
      ];
    }
    if (query.trim().length < 2) return [];
    const resource = resourceHits(query.trim());
    const pages = (roomLinks ?? PAGE_LINKS).filter((page) => normalized(page.label).includes(normalized(query.trim()))).map((page) => ({
      key: `page-${page.href}`, label: page.label, subtitle: "Page", href: page.href,
    }));
    const all = [...platformGroups(objects), ...(resource.length ? [{ label: "NEEDZ", hits: resource }] : []), ...(pages.length ? [{ label: "PAGES", hits: pages }] : [])];
    all.sort((a, b) => GROUP_ORDER.indexOf(a.label) - GROUP_ORDER.indexOf(b.label));
    const rooms = buildings.map(({ address, rooms }) => ({
      key: "building-" + address, label: address, subtitle: rooms.length + " places at this address",
      detail: rooms.map(room => room.name).join(" · "), building: address, href: "",
    }));
    return rooms.length ? [{label: "Building directory", hits: rooms}, ...all] : all;
  }, [objects, query, roomLinks, building, buildings]);
  const flat = useMemo(() => groups.flatMap((group) => group.hits), [groups]);
  useEffect(() => setActiveIndex(0), [query]);
  useEffect(() => {
    if (open && flat[activeIndex]) document.getElementById(`${listId}-option-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, flat, open, listId]);
  const selectDirectory = (address: string | null) => {
    setDirectory(address);
    setActiveIndex(0);
    inputRef.current?.focus({ preventScroll: true });
  };
  const go = useCallback((href: string) => {
    onClose();
    if (href.startsWith("/needz?find=") && window.location.pathname === "/needz") {
      const target = new URL(window.location.href);
      target.searchParams.delete("community");
      target.searchParams.delete("resource");
      target.searchParams.set("find", new URL(href, target).searchParams.get("find")!);
      setLocation(target.pathname + target.search, {state:{...window.history.state,needzDetailFromBrowse:true}});
      return;
    }
    const target = new URL(href, window.location.origin);
    const post = target.searchParams.get("post");
    if (roomLinks && (target.pathname === "/gigz" || target.pathname === "/sellz") && post && /^\d+$/.test(post)) {
      const board = target.pathname === "/gigz" ? "gigz" : "sellz";
      setLocation(listingHref(board, board + ":" + post), {state:{fromDrawer:true}});
      return;
    }
    setLocation(href);
  }, [onClose, roomLinks, setLocation]);
  const choose = (hit: SearchHit) => hit.building ? selectDirectory(hit.building) : go(hit.href);
  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === "ArrowDown") { event.preventDefault(); setActiveIndex((index) => flat.length ? (index + 1) % flat.length : 0); }
    if (event.key === "ArrowUp") { event.preventDefault(); setActiveIndex((index) => flat.length ? (index - 1 + flat.length) % flat.length : 0); }
    if (event.key === "Enter") { event.preventDefault(); if (flat[activeIndex]) choose(flat[activeIndex]); }
  };
  if (!open) return null;

  return <div className="site-search" role="presentation">
    <div className="site-search__backdrop" onClick={onClose} data-testid="site-search-backdrop" />
    <div ref={panelRef} className="site-search__panel" data-screen={building ? "HP3" : "U83"} role="dialog" aria-modal="true" aria-label="Search Zaylist" data-testid="site-search-panel">
      <div className="site-search__head">
        <Search size={19} className="site-search__icon" aria-hidden="true" />
        <input ref={inputRef} type="search" className="site-search__input" placeholder="Search all of Zaylist…" aria-label="Search all of Zaylist"
          role="combobox" aria-expanded={true} aria-activedescendant={flat[activeIndex] ? `${listId}-option-${activeIndex}` : undefined} value={query} maxLength={200} onChange={(event) => { setDirectory(null); setQuery(event.target.value); }} onKeyDown={onKeyDown} aria-controls={listId}
          aria-autocomplete="list" data-testid="site-search-input" autoComplete="off" spellCheck={false} />
        <button type="button" className="site-search__close" onClick={onClose} aria-label="Close search"><X size={20} /></button>
      </div>
      {building && <button type="button" className="site-search__more" onClick={() => selectDirectory(null)}>Show all results</button>}
      <div id={listId} className="site-search__body" role="listbox" aria-label="Search results">
        {query.trim().length < 2 && <p className="site-search__hint">{roomLinks ? "Search worlds, events, places, listings and people." : "Search for food, help, events, places, listings, people and pages."}</p>}
        {loading && <p className="site-search__hint" role="status">Searching…</p>}
        {query.trim().length >= 2 && !loading && !failed && flat.length === 0 && <p className="site-search__hint">Nothing on Zaylist matches “{query.trim()}” yet. Try a different spelling or fewer words.</p>}
        {groups.map((group) => <section className="site-search__group" key={group.label}>
          <h3 className="site-search__group-title">{group.label}</h3>
          <ul className="site-search__list">{group.hits.map((hit) => {
            const index = flat.findIndex((item) => item.key === hit.key);
            const active = index === activeIndex;
            return <li key={hit.key}><button type="button" id={`${listId}-option-${index}`} tabIndex={-1} role="option" aria-selected={active}
              className={`site-search__item${active ? " is-active" : ""}`} onMouseEnter={() => setActiveIndex(index)} onClick={() => choose(hit)}>
              <span className="site-search__item-copy"><span className="site-search__item-label">{hit.label}</span>
                {hit.subtitle && <small className="site-search__item-sub">{hit.subtitle}</small>}
                {hit.detail && <small className="site-search__item-detail">{hit.detail}</small>}</span>
              <ArrowUpRight size={16} aria-hidden="true" /></button></li>;
          })}</ul>
        </section>)}
      </div>
      {failed && <div role="status" className="site-search__hint">Some search results could not load. <button type="button" onClick={() => remote.isFetchNextPageError ? void remote.fetchNextPage() : void remote.refetch()}>Try again</button></div>}
      {!building && !failed && !loading && remote.hasNextPage && <button type="button" className="site-search__more" disabled={remote.isFetchingNextPage} onClick={() => void remote.fetchNextPage()}>{remote.isFetchingNextPage ? "Loading…" : "Load more results"}</button>}
      <p className="site-search__footer">↑ ↓ to move · Enter to open · Esc to close</p>
    </div>
  </div>;
}
