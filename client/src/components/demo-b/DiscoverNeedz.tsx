import { roomPath } from "@shared/discoveryRooms";
import { fullMapHref } from "@/components/demo-b/fullMap";
import { lazy, Suspense, useContext, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { ArrowLeft, ArrowUpRight, ChevronRight, Heart, Map, MessageCircle, Phone, ShieldAlert } from "lucide-react";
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
import { BeforeCall, HousingHelp, LocalClinics, NeedFlower, PeerSupport } from "./NeedzPrimary";
import "./NeedzV9.css";

const Resources = lazy(() => import("@/pages/Resources"));
const SupportOptions = lazy(() => import("@/pages/Resources").then(module => ({ default: module.NeedzSupportOptions })));
const providers = RESOURCE_CATEGORIES.flatMap(category =>
  (category.id === "food" ? [...category.orgs, FOOD_RESOURCE] : category.orgs).map(org => ({ org, category })));
const groups = RESOURCE_CATEGORIES.find(category => category.id === "community");
const topics = [
  { id: "food", title: "Food", hint: "Pantries and meals", categories: ["food"] },
  { id: "health", title: "Health", hint: "Local clinics", categories: ["health","mental-health","harm-reduction"] },
  { id: "home", title: "Housing", hint: "Rent and legal help", categories: ["safety"] },
];
const moreTopics = [
  { id: "work", title: "Work & money", categories: ["money","legal"] },
  { id: "people", title: "Find your people", categories: ["community","family","youth","arts"] },
  { id: "unsure", title: "I’m not sure", categories: [] },
];
const allTopics = [...topics, ...moreTopics];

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
  const returnTo = useRef<{ target: HTMLAnchorElement; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!support) {
      const previous = returnTo.current;
      returnTo.current = null;
      if (previous?.target.isConnected) {
        previous.target.closest(".mobile-home__body")?.scrollTo({top:previous.top, behavior:"instant"});
        previous.target.focus({preventScroll:true});
      }
      return;
    }
    supportBack.current?.closest(".mobile-home__body")?.scrollTo(0, 0);
    supportBack.current?.focus({ preventScroll: true });
  }, [door]);
  const destination = (next?: "talk" | "urgent") => {
    const target = new URLSearchParams(params);
    for (const key of ["door", "resource", "resourcePin", "community", "find", "q", "zip"]) target.delete(key);
    if (next) target.set("door", next);
    else if (["/needz", "/resources", "/rezources"].includes(path)) target.set("door", "find");
    return path + (target.size ? "?" + target : "");
  };
  const openSupport = (event: MouseEvent<HTMLAnchorElement>, next: "talk" | "urgent") => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!support) returnTo.current = {target:event.currentTarget, top:event.currentTarget.closest(".mobile-home__body")?.scrollTop ?? 0};
    if (!setMapFilter) return;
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
    if (params.get("need") === "food") return "food";
    if (linkedCategories.length) return "linked";
    return allTopics.find(item => item.id === params.get("cat"))?.id ||
      (params.get("tab") === "saved" && user ? "saved" : "");
  });
  const [limit, setLimit] = useState(12);
  const heading = useRef<HTMLHeadingElement>(null);
  const topic = allTopics.find(item => item.id === section);
  const categoryIds = section === "linked" ? linkedCategories : topic?.categories ?? [];
  const linkedTitle = section === "linked" && RESOURCE_CATEGORIES.filter(item => categoryIds.includes(item.id))
    .map(item => item.name).join(" + ");
  const saved = new Set((hearts.data || []).filter(item => item.kind === "resource").map(item => item.ref));
  const mine = section === "saved" && !!user;
  const term = search.trim().toLowerCase();
  const urgent = isCrisisQuery(term);
  const validGroups = Array.isArray(communities.data);
  const all = groups && Array.isArray(communities.data) ? mergeCommunityResources(providers, communities.data, groups) : providers;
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
  const region = area === "OR" ? "Oregon" : area === "VAN" ? "Vancouver, WA" : "OR + Vancouver";
  const category = section === "linked" && categoryIds.length === 1 ? categoryIds[0] : section;
  const clinic = category === "health";
  const housing = category === "home";
  const foodPage = category === "food";
  const primary = !term && !service;
  const food = categoryIds.includes("food") || /\b(grocer\w*|food|pantr\w*|snap|ebt|produce|meals?|hungry|hunger)\b/.test(term);
  const view = useRef<HTMLElement>(null);
  const choose = (next: string) => {
    setSection(next);
    setService("");
    setSearch("");
    setLimit(12);
    requestAnimationFrame(() => {
      view.current?.closest(".mobile-home__body")?.scrollTo({ top: 0, behavior: "instant" });
      (heading.current || view.current)?.focus({ preventScroll: true });
    });
  };
  // Keep searches and guide choices in the source drawer. Only the selected
  // provider needs a shareable URL, just like cards opened from the map.
  const openProvider = ({ org, community }: ResourceCardRow) => {
    const target = new URLSearchParams(params);
    target.delete("zip");
    target.delete("q");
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
  const safety = <Link className="nz-action nz-safe" href={destination("urgent")} state={{ fromDrawer:true }}
    onClick={event => openSupport(event,"urgent")}>Are you safe?</Link>;
  const supportView = () => {
    if (!support) return null;
    const back = () => {
      if (!setMapFilter) return closeDrawerDestination(navigate, destination());
      if (window.history.state?.needzSupportFromMap) window.history.back();
      else window.history.replaceState(window.history.state, "", destination() + window.location.hash);
    };
    const talk = door === "talk";
    return <section className="nz-view bdis-support rg-door-path" data-needz={talk ? "U119" : "U120"}
      aria-label={talk ? "Talk to someone" : "Oregon urgent help"}
      onKeyDown={event => {
        if (event.key === "Escape") { event.stopPropagation(); back(); }
      }}>
      <header className="nz-heading">
        <button type="button" className="nz-return" aria-label="Back to resources" ref={supportBack} onClick={back}>
          <ArrowLeft size={18} aria-hidden />
        </button>
        <div><span className="nz-label">{talk ? "Support / " + region : "Urgent help / United States"}</span>
          <h2>{talk ? "Talk to someone" : "Are you safe?"}</h2></div>
      </header>
      {talk ? <>
        <PeerSupport rows={local} open={openProvider} />
        <BeforeCall urgent={safety} />
        {safety}
      </> : <>
        <article className="nz-urgent">
          <h3>911</h3>
          <p>If you’re in immediate danger, call 911 if you can do so safely.</p>
          <a className="nz-action nz-primary" href="tel:911"><Phone size={18} aria-hidden /> Call 911</a>
          <a className="nz-action" href="sms:911">Text 911 if you can’t call</a>
          <p>Text coverage varies. Include your exact location and what’s happening.</p>
        </article>
        <Link className="nz-support-row" href={destination("talk")} state={{ fromDrawer:true }}
          onClick={event=>openSupport(event,"talk")}>
          <i><MessageCircle size={18} aria-hidden /></i>
          <span><strong>Talk to someone</strong><small>Browse peer support.</small></span>
          <ChevronRight size={16} aria-hidden />
        </Link>
        <button className="nz-action" type="button" onClick={back}>Back to services</button>
      </>}
      <Suspense fallback={<p role="status">Opening more support options…</p>}><SupportOptions door={door} /></Suspense>
    </section>;
  };

  // A directory feed failure does not remove the on-device providers or the emergency door.
  const nearby = !!section;
  const listingState = communities.isPending ? <p role="status">{nearby ? "Loading nearby services." : "Loading services."}</p> :
    communities.isError || !validGroups ? <div className="nz-offline" role="alert">
      <p>{nearby ? "Directory unavailable. Your place is saved." : "Directory unavailable. Urgent support remains visible."}</p>
      <p>Showing local listings only.</p>
      <button className="nz-action" type="button" onClick={() => void communities.refetch()}>Try again</button>
    </div> : null;
  const reset = () => { setArea("ALL"); choose(""); };
  const openFood = food && !mine && !urgent;
  const headingText = clinic ? "Health care" : housing ? "Housing help" : linkedTitle || topic?.title ||
    (mine ? "Saved services" : section ? "All resources" : home ? "What do you need?" : "Nearby services");
  // Keep the active ZIP, filters and result page in this mounted drawer only.
  // Urgent help never waits for it, and no data is copied into the support URL.
  return <>
    {supportView()}
    <section key="browse" ref={view} className="nz-view" tabIndex={-1} hidden={support} inert={support}
    data-needz={clinic ? "U118" : housing ? "U121" : foodPage ? "food" : "U43"}>
    {!foodPage && <header className={home ? "nz-home-title" : "nz-heading"}>
      {section && <button className="nz-return" type="button" onClick={() => choose("")} aria-label="Back">
        <ArrowLeft size={18} aria-hidden />
      </button>}
      <div>{section && <span className="nz-label">{housing ? "Housing" : "Services"} / {region}</span>}
        <h2 ref={heading} tabIndex={-1}>{headingText}</h2></div>
      {home && <span className="nz-label">{region}</span>}
    </header>}
    {home && <nav className="nz-doors" aria-label="What do you need?">
      {topics.map(({ id, title, hint }) =>
        <button key={id} type="button" onClick={() => choose(id)}
          aria-label={id === "food" ? "Food & groceries · Pantries and meals" : undefined}>
          <NeedFlower name={id === "home" ? "housing" : id} />
          <strong>{title}</strong><ChevronRight size={16} aria-hidden /><small>{hint}</small>
        </button>)}
      <Link href={destination("talk")} state={{ fromDrawer:true }} aria-label="Talk to someone"
        onClick={event => openSupport(event,"talk")}>
        <NeedFlower name="support"/><strong>Support</strong><ChevronRight size={16} aria-hidden /><small>Talk to someone</small>
      </Link>
    </nav>}
    {openFood && <DiscoverFood onBack={() => choose("")} urgent={safety} />}
    {clinic && primary && <>
      <LocalClinics rows={local} open={openProvider}/>
      <button className="nz-action nz-primary" type="button" onClick={() => choose("")}>Back to services</button>
    </>}
    {housing && primary && <>
      <HousingHelp rows={local} open={openProvider} area={area}/>
      <Link className="nz-action nz-primary" href={roomPath("houz",new URLSearchParams({intent:"looking"}))}
        state={{fromDrawer:true}}>Open housing search <ArrowUpRight size={18} aria-hidden/></Link>
    </>}
    {urgent ? <div className="nz-cards">
      <Link className="nz-action nz-primary" href={destination("urgent")} state={{ fromDrawer:true }} onClick={event => openSupport(event,"urgent")}>
        <ShieldAlert size={18} aria-hidden /> Urgent help
      </Link>
      <Link className="nz-action" href={destination("talk")} state={{ fromDrawer:true }} onClick={event => openSupport(event,"talk")}>
        Open crisis lines and support options <ArrowUpRight size={18} aria-hidden />
      </Link>
    </div> : !openFood && safety}
    {(clinic || housing) && primary && <BeforeCall urgent={safety} />}
    <div className="nz-directory">
      {listingState}
      <SearchBox value={search} onChange={value => {setSearch(value);setService("");setLimit(12);}} label="Search services or organizations" />
      <div className="nz-tools">
        <select aria-label="Service area" value={area} onChange={event => {setArea(event.target.value); setService(""); setLimit(12);}}>
          <option value="ALL">Oregon + Vancouver</option><option value="OR">Oregon</option><option value="VAN">Vancouver, WA</option>
        </select>
        <button type="button" aria-pressed={mine} onClick={() => user ? choose(mine ? "" : "saved") : setAuth(true)}>
          <Heart size={17} aria-hidden /> Saved{saved.size > 0 && user ? " · " + saved.size : ""}
        </button>
        {!setMapFilter && <Link href={fullMapHref("needz")}><Map size={17} aria-hidden /> Map</Link>}
      </div>
      {!home && !urgent && <Link className="nz-action" href={destination("talk")} state={{ fromDrawer:true }}
        onClick={event => openSupport(event,"talk")}>Talk to someone</Link>}
      {mine && hearts.isPending && <p role="status">Loading saved services…</p>}
      {mine && hearts.isError && <Retry retry={() => void hearts.refetch()}>Saved services unavailable.</Retry>}
      {!home && !urgent && (options.length > 1 || service) && <select aria-label="Filter services" value={service}
        onChange={event => {setService(event.target.value);setLimit(12);}}>
        <option value="">All services</option>
        {service && !options.includes(service) && <option value={service}>{service}</option>}
        {options.map(label => <option key={label}>{label}</option>)}
      </select>}
      {!home && (!mine || hearts.isSuccess) && (services.length ?
        <p role="status">{services.length} {services.length === 1 ? "directory listing" : "directory listings"}. Check availability directly.</p> :
        !listingState && <div className="nz-offline">
          <p role="status">{mine && !term ? "Heart a service to save it here." :
            nearby ? "No services in this selection. Choose another start." : "No matching services. Search by another need."}</p>
          <button type="button" className="nz-action" onClick={reset}>Start over</button>
        </div>)}
      {!urgent && !mine && section !== "all" && <ResourceGuides key={area + section + term}
        rows={local} categories={categoryIds} search={term} expand={section === "unsure"}
        fallback={!rows.length} onOpen={openProvider} />}
      {home ? <>
        <div className="nz-cards">{moreTopics.map(({id, title}) =>
          <button key={id} type="button" className="nz-action" onClick={() => choose(id)}>{title}</button>)}</div>
        <button className="nz-action" type="button" onClick={() => choose("all")}>Browse all resources</button>
      </> : <>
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
        {services.length > limit && <button type="button" className="nz-action" onClick={() => setLimit(n => n + 12)}>More services</button>}
      </>}
      {!urgent && !mine && <Link href={builderHref("needz")} className="nz-action">Suggest a resource <ArrowUpRight size={17} /></Link>}
    </div>
    </section>
    {provider}
    {!support && auth && <AuthModal onClose={() => setAuth(false)} />}
  </>;
}
