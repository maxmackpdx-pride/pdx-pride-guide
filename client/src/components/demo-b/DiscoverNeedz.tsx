import { lazy, Suspense, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, ArrowUpRight, BriefcaseBusiness, ChevronRight, Heart, HeartHandshake, House, Map, Phone, Search, ShoppingBasket, Users } from "lucide-react";
import { Link } from "wouter";
import HeartButton from "@/components/HeartButton";
import DiscoverFood from "./DiscoverFood";
import { builderHref } from "./builders";
import AuthModal from "@/components/AuthModal";
import { useAuth } from "@/context/AuthContext";
import { useHearts } from "@/hooks/useHearts";
import { RESOURCE_CATEGORIES } from "@/lib/resourcesData";
import { FOOD_RESOURCE } from "@/lib/foodPantries";
import { mergeCommunityResources } from "@/lib/communityResources";
import { isCrisisQuery, rankForCrisis } from "@/lib/crisisSearch";
import { mapBrowseHref } from "@/lib/mapBrowseHref";
import { resourceMapHref } from "@/lib/resourceMap";
import { ResourceGuides, matchesService, servesRegion } from "@/pages/ResourcesGuides";
import type { ResourceCardRow } from "@/pages/Resources";
import { Art, Retry, SearchBox, useCommunities, type RoomProps } from "./DiscoverCommon";

const Resources = lazy(() => import("@/pages/Resources"));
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
  const communities = useCommunities();
  const hearts = useHearts();
  const [auth, setAuth] = useState(false);
  const [detail, setDetail] = useState<ResourceCardRow | null>(null);
  const [service, setService] = useState("");
  const [area, setArea] = useState("ALL");
  const [search, setSearch] = useState(params.get("q") || "");
  const [section, setSection] = useState(() => {
    const cat = params.get("cat");
    return topics.find(item => item.id === cat || item.categories.includes(cat || ""))?.id ||
      (params.get("tab") === "saved" && user ? "saved" : "");
  });
  const [limit, setLimit] = useState(12);
  const heading = useRef<HTMLHeadingElement>(null);
  const topic = topics.find(item => item.id === section);
  const categoryIds = topic?.categories ?? [];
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
  const home = !section && !term;
  const food = topic?.id === "food" || /\b(grocer\w*|food|pantr\w*|snap|ebt|produce|meals?|hungry|hunger)\b/.test(term);
  const choose = (next: string) => {
    setSection(next);
    setService("");
    setSearch("");
    setLimit(12);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest" });
  };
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
    <h2 ref={heading} tabIndex={-1}>{topic?.title || (mine ? "Saved services" : section ? "All resources" : <>What do you <em>need?</em></>)}</h2>
    <SearchBox value={search} onChange={value => {setSearch(value);setService("");setLimit(12);}} label="Search services or organizations" />
    <div className="bdis-tools bdis-aid">
      <Link href="/needz?door=talk"><Phone size={17} aria-hidden /> Talk to someone</Link>
      <Link href={mapBrowseHref("rezources")}><Map size={17} aria-hidden /> Map</Link>
    </div>
    {urgent ? <Link className="bdis-alert" href="/needz?door=talk">Open crisis lines and support options <ArrowUpRight size={18}/></Link> : <>
      {food && !mine && <DiscoverFood />}
      {!mine && section !== "all" && <ResourceGuides key={area + section + term}
        rows={local} categories={categoryIds} search={term} expand={section === "unsure"}
        fallback={!rows.length} onOpen={setDetail} />}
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
          <button type="button" onClick={() => setDetail(row)}>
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
    {detail && <Suspense fallback={<p role="status">Opening provider…</p>}>
      <Resources embeddedDetail={{ name: detail.org.name, communitySlug: detail.community?.slug }} onEmbeddedClose={() => setDetail(null)} />
    </Suspense>}
    {auth && <AuthModal onClose={() => setAuth(false)} />}
  </>;
}
