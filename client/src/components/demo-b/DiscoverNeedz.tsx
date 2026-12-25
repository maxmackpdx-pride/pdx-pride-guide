import { roomPath } from "@shared/discoveryRooms";
import { fullMapHref } from "@/components/demo-b/fullMap";
import { lazy, Suspense, useContext, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { ArrowLeft, ArrowUpRight, BriefcaseBusiness, ChevronRight, Heart, HeartHandshake, House, Map, Phone, Search, ShieldAlert, ShoppingBasket, Users } from "lucide-react";
import { Link, useLocation } from "wouter";
import { closeDrawerDestination } from "@/lib/drawerRoutes";
import HeartButton from "@/components/HeartButton";
import DiscoverFood from "./DiscoverFood";
import { builderHref } from "./builders";
import AuthModal from "@/components/AuthModal";
import { useAuth } from "@/context/AuthContext";
import { useHearts } from "@/hooks/useHearts";
import { RESOURCE_CATEGORIES } from "@/lib/resourcesData";
import { readBrowseCategories } from "@/lib/browseCategoryState";
import { FOOD_RESOURCE } from "@/lib/foodPantries";
import { mergeCommunityResources } from "@/lib/communityResources";
import { isCrisisQuery, rankForCrisis } from "@/lib/crisisSearch";
import { resourceMapHref } from "@/lib/resourceMap";
import { ResourceGuides, matchesService, resourceId, servesRegion } from "@/pages/ResourcesGuides";
import type { ResourceCardRow } from "@/pages/Resources";
import { Art, Retry, SearchBox, useCommunities, type RoomProps } from "./DiscoverCommon";
import { NeedzMapFilter } from "./sharedMapWorld";

const Resources = lazy(() => import("@/pages/Resources"));
const SupportOptions = lazy(() => import("@/pages/Resources").then(module => ({ default: module.NeedzSupportOptions })));
const providers = RESOURCE_CATEGORIES.flatMap(category =>
  (category.id === "food" ? [...category.orgs, FOOD_RESOURCE] : category.orgs).map(org => ({ org, category })));
const groups = RESOURCE_CATEGORIES.find(category => category.id === "community");
const topics = [
  { id: "home", title: "Housing & shelter", hint: "Rent, a place to stay", icon: House, color: "var(--bdis-red)", categories: ["safety"] },
  { id: "food", title: "Food & groceries", hint: "Pantries, meals, SNAP", icon: ShoppingBasket, color: "var(--neon-orange)", categories: ["food"] },
  { id: "health", title: "Health & care", hint: "Clinics, testing, coverage", icon: HeartHandshake, color: "var(--neon-cyan)", categories: ["health","mental-health","harm-reduction"] },
  { id: "work", title: "Work & money", hint: "Jobs, bills, legal help", icon: BriefcaseBusiness, color: "var(--green-acid)", categories: ["money","legal"] },
  { id: "people", title: "Find your people", hint: "Groups and community", icon: Users, color: "var(--neon-yellow)", categories: ["community","family","youth","arts"] },
  { id: "unsure", title: "I’m not sure", hint: "Help me find a start", icon: Search, color: "var(--yellow)", categories: [] },
];

function description({ org, category }: ResourceCardRow) {
  return [org.name, org.desc, org.sub, org.scope, org.addr, category.name, ...org.aliases || [], ...org.serviceTags || []].join(" ");
}

export default function DiscoverNeedz({ params }: RoomProps) {
  "use memo";
  const { user } = useAuth();
  const setMapFilter = useContext(NeedzMapFilter);
  const [path, navigate] = useLocation();
  const door = params.get("door");
  const support = door === "talk" || door === "urgent";
  const supportBack = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!support) return;
    supportBack.current?.closest(".mobile-home__body")?.scrollTo(0, 0);
    supportBack.current?.focus({ preventScroll: true });
  }, [support]);
  const destination = (next?: "talk" | "urgent") => {
    const target = new URLSearchParams(params);
    for (const key of ["door", "resource", "resourcePin", "community", "find"]) target.delete(key);
    if (next) target.set("door", next);
    else if (["/needz", "/resources", "/rezources"].includes(path)) target.set("door", "find");
    return path + (target.size ? "?" + target : "");
  };
  const openSupport = (event: MouseEvent<HTMLAnchorElement>, next: "talk" | "urgent") => {
    if (!setMapFilter || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    window.history.pushState({ ...window.history.state, needzSupportFromMap:true }, "", destination(next) + window.location.hash);
  };
  const communities = useCommunities();
  const hearts = useHearts();
  const [auth, setAuth] = useState(false);
  const sharedId = params.get("resource");
  const sharedName = (sharedId && providers.find(({org}) => resourceId(org) === sharedId)?.org.name)
    || sharedId || params.get("find");
  const communitySlug = params.get("community") || undefined;
  const selected = sharedName || communitySlug ? { name: sharedName || "Community", communitySlug } : null;
  const [service, setService] = useState("");
  const [area, setArea] = useState("ALL");
  const [search, setSearch] = useState(params.get("q") || "");
  const linkedCategories = readBrowseCategories(params, "cat", id => RESOURCE_CATEGORIES.some(category => category.id === id));
  const [section, setSection] = useState(() => {
    if (params.get("view") === "all") return "all";
    if (linkedCategories.length) return "linked";
    return topics.find(item => item.id === params.get("cat"))?.id ||
      (params.get("tab") === "saved" && user ? "saved" : "");
  });
  const [limit, setLimit] = useState(12);
  const heading = useRef<HTMLHeadingElement>(null);
  const topic = topics.find(item => item.id === section);
  const categoryIds = section === "linked" ? linkedCategories : topic?.categories ?? [];
  const linkedTitle = section === "linked" && RESOURCE_CATEGORIES.filter(item => categoryIds.includes(item.id))
    .map(item => item.name).join(" + ");
  const saved = new Set((hearts.data || []).filter(item => item.kind === "resource").map(item => item.ref));
  const mine = section === "saved" && !!user;
  const term = search.trim().toLowerCase();
  const urgent = isCrisisQuery(term);
  const all = groups ? mergeCommunityResources(providers, communities.data || [], groups) : providers;
  const local = all.filter(({ org }) => servesRegion(org, area));
  const matches = (row: ResourceCardRow) => matchesService(row.org, term, description(row));
  const rows: ResourceCardRow[] = urgent ? rankForCrisis(all, term, description, matches)
    : (mine ? all : local).filter(row => (!mine || saved.has(row.org.name)) && matches(row) &&
      (!categoryIds.length || categoryIds.includes(row.category.id) || row.org.categoryIds?.some(id => categoryIds.includes(id))));
  const options = Array.from(new Set(rows.flatMap(row => row.org.serviceTags ?? []))).sort();
  const services = !service || urgent ? rows : rows.filter(row => row.org.serviceTags?.includes(service));
  const mappedNames = JSON.stringify(services.map(row => row.org.name));
  useLayoutEffect(() => {
    if (!setMapFilter) return;
    setMapFilter(new Set<string>(JSON.parse(mappedNames)));
  }, [mappedNames, setMapFilter]);
  useLayoutEffect(() => () => setMapFilter?.(null), [setMapFilter]);
  const home = !section && !term;
  const food = categoryIds.includes("food") || /\b(grocer\w*|food|pantr\w*|snap|ebt|produce|meals?|hungry|hunger)\b/.test(term);
  const choose = (next: string) => {
    setSection(next);
    setService("");
    setSearch("");
    setLimit(12);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest" });
  };
  // Keep searches and guide choices in the source drawer. Only the selected
  // provider needs a shareable URL, just like cards opened from the map.
  const openProvider = ({ org, community }: ResourceCardRow) => {
    const target = new URLSearchParams(params);
    target.delete("find");
    target.delete("resourcePin");
    target.delete("resource");
    target.delete("community");
    if (community) target.set("community", community.slug);
    else target.set("resource", resourceId(org));
    if (setMapFilter) {
      window.history.pushState({ ...window.history.state, needzDetailFromBrowse: true }, "", path + "?" + target + window.location.hash);
      return;
    }
    navigate(path + "?" + target, { state: { fromDrawer: true } });
  };
  // Site search can open an exact provider on top of either support door.
  const closeProvider = () => {
    if (window.history.state?.needzDetailFromBrowse) window.history.back();
    else if (setMapFilter) window.history.replaceState(window.history.state, "", destination(support ? door : undefined) + window.location.hash);
    else closeDrawerDestination(navigate, destination(support ? door : undefined));
  };
  const provider = selected && <Suspense fallback={<p role="status">Opening provider…</p>}>
    <Resources embeddedDetail={selected} onEmbeddedClose={closeProvider} sharedMap={!!setMapFilter} />
  </Suspense>;
  if (support) {
    const peers = local.filter(({org}) => org.serviceTags?.includes("Peer support"));
    const back = () => {
      if (!setMapFilter) return closeDrawerDestination(navigate, destination());
      if (window.history.state?.needzSupportFromMap) window.history.back();
      else window.history.replaceState(window.history.state, "", destination() + window.location.hash);
    };
    return <section className="bdis-detail bdis-support rg-door-path"
      aria-label={door === "talk" ? "Talk to someone" : "Oregon urgent help"}
      onKeyDown={event => {
        if (event.key === "Escape") { event.stopPropagation(); back(); }
      }}>
      <div className="bdis-tools"><button type="button" ref={supportBack} onClick={back}>
        <ArrowLeft size={17} aria-hidden />Back to resources
      </button></div>
      {door === "talk" ? <>
        <h2>Talk to someone</h2>
        <Link className="bdis-alert" href={destination("urgent")} state={{ fromDrawer:true }}
          onClick={event=>openSupport(event,"urgent")}><ShieldAlert size={18} aria-hidden />Are you safe?</Link>
        {peers.length > 0 && <details className="needz-prep">
          <summary>Peer support</summary>
          <p>Ask about your first session. Check availability with the provider.</p>
          <ul>{peers.map(row=><li key={row.org.name}>
            <button type="button" className="bdis-more" onClick={()=>openProvider(row)}>
              {row.org.name}<ChevronRight size={16} aria-hidden/>
            </button>
          </li>)}</ul>
        </details>}
      </> : <Link className="bdis-more" href={destination("talk")} state={{ fromDrawer:true }}
        onClick={event=>openSupport(event,"talk")}>Talk to someone</Link>}
      <Suspense fallback={<p role="status">Opening support options…</p>}><SupportOptions door={door} /></Suspense>
      {provider}
    </section>;
  }
  return <>
    <div className="bdis-tools">
      {section ? <button type="button" onClick={() => choose("")}><ArrowLeft size={18} /> Back</button> :
        <select aria-label="Service area" value={area} onChange={event => {setArea(event.target.value); setService(""); setLimit(12);}}>
          <option value="ALL">Oregon + Vancouver</option><option value="OR">Oregon</option><option value="VAN">Vancouver, WA</option>
        </select>}
      <button type="button" aria-pressed={mine} onClick={() => user ? choose(mine ? "" : "saved") : setAuth(true)}>
        <Heart size={17} aria-hidden /> Saved{saved.size > 0 && user ? ` · ${saved.size}` : ""}
      </button>
    </div>
    <h2 ref={heading} tabIndex={-1}>{linkedTitle || topic?.title || (mine ? "Saved services" : section ? "All resources" : <>What do you <em>need?</em></>)}</h2>
    <SearchBox value={search} onChange={value => {setSearch(value);setService("");setLimit(12);}} label="Search services or organizations" />
    <div className="bdis-tools bdis-aid">
      <Link href={destination("talk")} state={{ fromDrawer: true }} onClick={event => openSupport(event,"talk")}><Phone size={17} aria-hidden /> Talk to someone</Link>
      {!setMapFilter && <Link href={fullMapHref("needz")}><Map size={17} aria-hidden /> Map</Link>}
    </div>
    <Link className="bdis-alert" href={destination("urgent")} state={{ fromDrawer: true }} onClick={event => openSupport(event,"urgent")}><ShieldAlert size={18} aria-hidden />Are you safe? · Urgent help</Link>
    {urgent ? <Link className="bdis-alert" href={destination("talk")} state={{ fromDrawer: true }} onClick={event => openSupport(event,"talk")}>Open crisis lines and support options <ArrowUpRight size={18}/></Link> : <>
      {food && !mine && <DiscoverFood />}
      {!mine && section==="home" && <Link className="bdis-more" href={roomPath("houz",new URLSearchParams({intent:"looking"}))}
        state={{fromDrawer:true}}>Open housing search <ArrowUpRight size={16} aria-hidden/></Link>}
      {!mine && section==="health" && <p>Ask about walk-in appointments. Check availability with the provider.</p>}
      {!mine && section !== "all" && <ResourceGuides key={area + section + term}
        rows={local} categories={categoryIds} search={term} expand={section === "unsure"}
        fallback={!rows.length} onOpen={openProvider} />}
    </>}
    {home ? <>
      <div className="bdis-topics">{topics.map(({ id, title, hint, icon: Icon, color }) =>
        <button key={id} type="button" style={{ "--bdis-route": color } as CSSProperties} onClick={() => choose(id)}>
          <Icon size={24} aria-hidden /><span><strong>{title}</strong><small>{hint}</small></span><ChevronRight size={18} aria-hidden />
        </button>)}</div>
      <button className="bdis-more" type="button" onClick={() => choose("all")}>Browse all resources</button>
    </> : <>
      {mine && hearts.isPending && <p role="status">Loading saved services…</p>}
      {mine && hearts.isError && <Retry retry={() => void hearts.refetch()}>Saved services unavailable.</Retry>}
      {communities.isError && (mine || section === "people" || section === "all") &&
        <Retry retry={() => void communities.refetch()}>Community groups could not load.</Retry>}
      {!urgent && (options.length > 1 || service) && <select aria-label="Filter services" value={service}
        onChange={event => {setService(event.target.value);setLimit(12);}}>
        <option value="">All services</option>
        {service && !options.includes(service) && <option value={service}>{service}</option>}
        {options.map(label => <option key={label}>{label}</option>)}
      </select>}
      {(!mine || hearts.isSuccess) && <p role="status">{services.length ? `${services.length} ${services.length === 1 ? "service" : "services"}` :
        mine && !term ? "Heart a service to save it here." : "No matching services. Try a different search or area."}</p>}
      {services.slice(0, limit).map(row => {
        const { org, community } = row;
        return <article className="bdis-service" key={community?.slug || org.name}>
          <button type="button" onClick={() => openProvider(row)}>
            <Art src={org.logo} />
            <strong>{org.name}</strong><small>{org.sub || org.scope}</small>
          </button>
          <HeartButton kind="resource" refId={org.name} snapshot={{ title: org.name, subtitle: row.category.name,
            href: resourceMapHref(org.name, community?.slug) }} onRequireAuth={() => setAuth(true)} />
        </article>;
      })}
      {services.length > limit && <button type="button" className="bdis-more" onClick={() => setLimit(n => n + 12)}>More services</button>}
    </>}
    {!urgent && !mine && <Link href={builderHref("needz")} className="bdis-more">Suggest a resource <ArrowUpRight size={17} /></Link>}
    {provider}
    {auth && <AuthModal onClose={() => setAuth(false)} />}
  </>;
}
