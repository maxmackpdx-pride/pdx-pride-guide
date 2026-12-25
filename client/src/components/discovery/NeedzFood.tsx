import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ChevronLeft, LockKeyhole, MapPin } from "lucide-react";
import { NEEDZ_ZIP_ERROR, needzZipArea, type FoodResults, type FoodType } from "@shared/foodResources";
import { FoodPickup } from "@/components/resources/FoodPickup";
import "./NeedzFood.css";

const types: [FoodType, string][] = [
  ["groceries", "Pantries"], ["meals", "Meals"], ["produce", "Produce"], ["snap", "SNAP"],
];
const outgoing = { target: "_blank", rel: "noopener noreferrer" };
const time = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  timeZone: "America/Los_Angeles", timeZoneName: "short",
});

function external(url: string | null) {
  return url && /^https?:\/\//i.test(url) ? url : undefined;
}

function Benefits() {
  return <div className="nz-benefits">
    <h3>Get more from SNAP</h3>
    <p>SNAP provides monthly grocery benefits. In Washington, it’s called Basic Food.</p>
    <p>Find Double Up Food Bucks locations. Check each program’s rules and confirm EBT for online orders.</p>
    <a href="https://www.oregon.gov/odhs/food/Pages/snap.aspx" {...outgoing}>Oregon SNAP</a>
    <a href="https://www.dshs.wa.gov/esa/community-services-offices/basic-food" {...outgoing}>Washington Basic Food</a>
    <a href="https://doubleuporegon.org/how-it-works/" {...outgoing}>How Double Up works</a>
  </div>;
}

// Both routes use the same search. Honor old ZIP prefills without submitting
// them on a person's behalf or putting them back in navigation history.
export function NeedzFood({ onBack, inDrawer, urgent }: { onBack?: () => void; inDrawer?: boolean; urgent?: ReactNode } = {}) {
  const [initial] = useState(() => new URLSearchParams(window.location.search));
  const [input, setInput] = useState(() => (initial.get("zip") || "").replace(/\D/g, "").slice(0, 5));
  const [zip, setZip] = useState("");
  const [error, setError] = useState("");
  const [type, setType] = useState<FoodType>(() =>
    types.find(([id]) => id === initial.get("foodType"))?.[0] || "groceries");
  const [page, setPage] = useState(1);
  const heading = useRef<HTMLParagraphElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const params = new URLSearchParams({ zip, type, page: String(page) });
  const result = useQuery<FoodResults>({
    queryKey: ["/api/food-resources?" + params],
    enabled: !!zip, retry: false, gcTime: 0, refetchOnWindowFocus: false,
  });
  const data = result.data;
  const direct = new URL("https://foodfinder.oregonfoodbank.org/");
  if (zip) direct.searchParams.set("q", zip);
  if (type === "snap") direct.searchParams.set("campaign", "1");
  useLayoutEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("zip");
    if (!inDrawer) {
      if (type === "groceries") url.searchParams.delete("foodType");
      else url.searchParams.set("foodType", type);
    }
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  }, [type, inDrawer]);
  useLayoutEffect(() => {
    if (!data || !heading.current) return;
    heading.current.focus({ preventScroll: true });
    heading.current.scrollIntoView({ block: "nearest" });
  }, [data]);

  return <section className="needz-food" data-needz="U115" aria-label="Food Finder">
    <div className="nz-food-head">
      {onBack && <button type="button" aria-label="Back to services" onClick={onBack}><ChevronLeft size={20}/></button>}
      <div><span className="nz-food-tag">Food / Oregon + Vancouver</span><h2>Find food</h2></div>
    </div>
    <form noValidate onSubmit={event => {
      event.preventDefault();
      if (!needzZipArea(input)) {
        setError(NEEDZ_ZIP_ERROR);
        field.current?.focus();
        return;
      }
      setError("");
      if (input === zip && page === 1) void result.refetch();
      else { setZip(input); setPage(1); }
    }}>
      <label className="nz-food-tag" htmlFor="needz-food-zip">ZIP code</label>
      <div className="nz-food-lookup">
        <div>
          <MapPin aria-hidden size={18} />
          <input id="needz-food-zip" ref={field} required pattern="[0-9]{5}" inputMode="numeric" maxLength={5}
            autoComplete="postal-code" placeholder="97215" value={input} aria-invalid={!!error}
            aria-describedby={error ? "needz-food-error" : "needz-food-private"}
            onChange={event => {
              setInput(event.target.value); setError(""); setZip(""); setPage(1);
            }} />
        </div>
        <button type="submit" className="nz-food-fill" disabled={result.isFetching}>Find food</button>
      </div>
      {error && <p id="needz-food-error" role="alert">{error}</p>}
      <p id="needz-food-private"><LockKeyhole aria-hidden size={16}/>Exact location stays private.</p>
    </form>
    <div className="nz-food-types" role="group" aria-label="Food type">
      {types.map(([id, label]) => <button key={id} type="button" aria-pressed={type === id}
        onClick={() => { setType(id); setPage(1); }}>{label}</button>)}
    </div>
    {urgent ?? <a href="/needz?door=urgent">Are you safe?</a>}
    {type === "snap" && <Benefits />}
    {!zip && <p>Use a ZIP code to search Oregon Food Bank. No account or GPS needed.</p>}
    {zip && result.isPending && <p role="status">Finding food near {zip}…</p>}
    {zip && result.isError && <div role="alert">
      <p>Food Finder couldn’t load. Try again or search Oregon Food Bank directly.</p>
      <button type="button" onClick={() => void result.refetch()}>Try again</button>
    </div>}
    {zip && data && <>
      <p role="status" ref={heading} tabIndex={-1}>{data.total} {data.total === 1 ? "option" : "options"} near {zip}</p>
      {(data.stale || result.isError) && <p role="status">Showing earlier results. Check with the provider before you go.</p>}
      {!data.resources.length && <p>Try another food type or a nearby ZIP code.</p>}
      {data.resources.map(place => {
        const site = external(place.website) || external(place.sourceUrl);
        const online = external(place.onlineUrl);
        const phone = place.phone?.replace(/[^\d+]/g, "");
        return <article key={place.id}>
          <div className="nz-food-result">
            <img src="/brand/needz/food.png" width={64} height={74} alt="" />
            <div>
              <span className="nz-food-tag">Near {zip}{place.distance && " / " + place.distance}</span>
              <h3>{place.name}</h3>
              <p>{place.hours[0] || "Check hours with the provider."}</p>
            </div>
          </div>
          <FoodPickup place={place} zip={zip} type={type} stale={data.stale || result.isError} />
          <details>
            <summary>Hours and visit details</summary>
            <p>{place.name}</p>
            {place.categories.length > 0 && <p>{place.categories.join(" · ")}</p>}
            {place.address && <p>{place.address}</p>}
            {place.hours.length ? place.hours.map((hour, i) => <p key={i}>{hour}</p>) : <p>Check the provider’s current hours.</p>}
            {place.notes && <p>{place.notes}</p>}
            {place.serviceArea && <p>Service area: {place.serviceArea}</p>}
            {phone && <a href={"tel:" + phone}>Call {place.phone}</a>}
            {site && site !== online && <a href={site} {...outgoing}>{place.website ? "Visit website" : "Food Finder listing"} <ArrowUpRight size={16}/></a>}
          </details>
          {online && <a href={online} {...outgoing}>{place.onlineLabel || "Online services"} <ArrowUpRight size={16}/></a>}
        </article>;
      })}
      {data.totalPages > 1 && <div className="nz-food-pages">
        <button type="button" disabled={page === 1 || result.isFetching} onClick={() => setPage(page - 1)}>Previous</button>
        <span>{page} of {data.totalPages}</span>
        <button type="button" disabled={page >= data.totalPages || page >= 100 || result.isFetching} onClick={() => setPage(page + 1)}>Next</button>
      </div>}
      <p>{Number.isFinite(Date.parse(data.fetchedAt)) && "Retrieved " + time.format(new Date(data.fetchedAt)) + ". "}Hours and availability can change.</p>
    </>}
    <a href={direct.href} {...outgoing}>Oregon Food Bank’s Food Finder <ArrowUpRight size={16}/></a>
  </section>;
}
