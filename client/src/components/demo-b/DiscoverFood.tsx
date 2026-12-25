import { FoodPickup } from "@/components/resources/FoodPickup";
import { useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import type { FoodResults, FoodType } from "@shared/foodResources";
import { apiRequest } from "@/lib/queryClient";
import { Retry } from "./DiscoverCommon";

const types: [FoodType,string][] = [
  ["groceries","Pantries"], ["meals","Meals"], ["produce","Produce"], ["snap","Use SNAP"],
];

function external(url: string | null) {
  return url && /^https?:\/\//i.test(url) ? url : undefined;
}

// Keep the ZIP in the active form only. A result is fetched only after submission.
export default function DiscoverFood() {
  "use memo";
  const [input, setInput] = useState("");
  const [zip, setZip] = useState("");
  const [type, setType] = useState<FoodType>("groceries");
  const [page, setPage] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  const params = new URLSearchParams({zip, type, page:String(page)});
  const result = useQuery<FoodResults>({
    queryKey: ["/api/food-resources",zip,type,page],
    queryFn: () => apiRequest("GET", "/api/food-resources?" + params).then(response => response.json()),
    enabled: !!zip, retry:false, gcTime:0, refetchOnWindowFocus:false,
  });
  const data = result.data;
  const direct = new URL("https://foodfinder.oregonfoodbank.org/");
  if (zip) direct.searchParams.set("q",zip);
  if (type === "snap") direct.searchParams.set("campaign","1");
  useLayoutEffect(() => {
    if (data && heading.current) {
      heading.current.focus({preventScroll:true});
      heading.current.scrollIntoView({block:"nearest"});
    }
  }, [data]);

  return <section className="bdis-food" aria-label="Food Finder">
    <form className="bdis-zip" action="https://foodfinder.oregonfoodbank.org/" method="get" target="_blank" rel="noopener noreferrer"
      onSubmit={event => {
        event.preventDefault();
        if (input === zip && page === 1) void result.refetch();
        else {setZip(input);setPage(1);}
      }}>
      <label>ZIP code<input name="q" required pattern="[0-9]{5}" inputMode="numeric" title="Enter a five-digit ZIP code"
        maxLength={5} autoComplete="postal-code" placeholder="97215" value={input}
        onChange={event => {setInput(event.target.value); setZip(""); setPage(1);}} /></label>
      <button type="submit" disabled={result.isFetching}>Find food</button>
      <small>Search Oregon Food Bank in Oregon and Southwest Washington. Only your ZIP is needed. Your exact location stays private.</small>
    </form>
    <div className="bdis-food-types" role="group" aria-label="Food type">
      {types.map(([id,label]) => <button key={id} type="button" aria-pressed={type === id}
        onClick={() => {setType(id);setPage(1);}}>{label}</button>)}
    </div>
    {type === "snap" && <>
      <p>SNAP provides monthly grocery benefits. In Washington, it’s called Basic Food.
        For online orders, check whether the store accepts EBT at checkout.</p>
      <div className="bdis-contacts">
        <a href="https://www.oregon.gov/odhs/food/Pages/snap.aspx" target="_blank" rel="noopener noreferrer">Oregon SNAP</a>
        <a href="https://www.dshs.wa.gov/esa/community-services-offices/basic-food" target="_blank" rel="noopener noreferrer">Washington Basic Food</a>
        <a href="https://doubleuporegon.org/how-it-works/" target="_blank" rel="noopener noreferrer">Double Up Food Bucks</a>
      </div>
    </>}
    {zip && result.isPending && <p role="status">Finding food near {zip}…</p>}
    {zip && result.isError && <Retry retry={() => void result.refetch()}>Food Finder couldn’t load. Try again or search Oregon Food Bank directly.</Retry>}
    {zip && data && <>
      <h3 role="status" ref={heading} tabIndex={-1}>{data.total} {data.total === 1 ? "option" : "options"} near {zip}</h3>
      {data.stale && <p role="status">Showing earlier results. Check with the provider before you go.</p>}
      {!data.resources.length && <p>Try another food type or a nearby ZIP code.</p>}
      {data.resources.map(place => {
        const site = external(place.website) || external(place.sourceUrl);
        const online = external(place.onlineUrl);
        return <article key={place.id} className="bdis-food-stop">
          <h3>{place.name}</h3>
          <p>{[place.distance,...place.categories].filter(Boolean).join(" · ")}</p>
          {place.address && <p>{place.address}</p>}
          <details>
            <summary>Hours and visit details</summary>
            {place.hours.length ? place.hours.map((hour,i) => <p key={i}>{hour}</p>) : <p>Check the provider’s current hours.</p>}
            {place.notes && <p>{place.notes}</p>}
            {place.serviceArea && <p>{place.serviceArea}</p>}
          </details>
          <FoodPickup place={place} zip={zip} type={type} stale={data.stale}/>
          <div className="bdis-contacts">
            {place.phone && <a href={"tel:" + place.phone.replace(/[^\d+]/g,"")}>Call {place.phone}</a>}
            {site && site !== online && <a href={site} target="_blank" rel="noopener noreferrer">{place.website ? "Visit website" : "Food Finder listing"} <ArrowUpRight size={15}/></a>}
            {online && <a href={online} target="_blank" rel="noopener noreferrer">{place.onlineLabel || "Online services"} <ArrowUpRight size={15}/></a>}
          </div>
        </article>;
      })}
      {data.totalPages > 1 && <div className="bdis-tools">
        <button type="button" disabled={page === 1} onClick={() => setPage(page-1)}>Previous</button>
        <span>Page {page} of {data.totalPages}</span>
        <button type="button" disabled={page >= data.totalPages || page >= 100} onClick={() => setPage(page+1)}>Next</button>
      </div>}
    </>}
    <a href={direct.href} target="_blank" rel="noopener noreferrer">Oregon Food Bank’s Food Finder <ArrowUpRight size={15}/></a>
  </section>;
}
