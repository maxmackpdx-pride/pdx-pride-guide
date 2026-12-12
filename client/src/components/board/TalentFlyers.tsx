import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Megaphone } from "lucide-react";
import { Link } from "wouter";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import "./TalentFlyers.css";

type Flyer = { id: number; title: string; skills: string | null; imageUrl: string | null };
type Eligibility = { card: Flyer; published: boolean; nextEligibleAt: number | null };
const endpoint = "/api/gig-flyers";

function FlyerArt({card}:{card:Flyer}) {
  return <span className="talent-flyer">
    {card.imageUrl && <img loading="lazy" alt="" src={card.imageUrl}/>}
    <span className="talent-flyer-copy">
      <small>Gigz · Available</small>
      <strong>{card.title}</strong>
      {card.skills && <span>{card.skills}</span>}
      <b>View talent <ArrowUpRight size={16} aria-hidden="true"/></b>
    </span>
  </span>;
}

export function TalentFlyerWall() {
  const wall = useQuery<Flyer[]>({
    queryKey:[endpoint],queryFn:async()=> (await apiRequest("GET",endpoint)).json(),
    staleTime:30000, refetchInterval:60000, refetchOnWindowFocus:true, retry:1,
  });
  if (wall.isError || !wall.data?.length) return null;
  return <section className="talent-flyers" aria-label="Available talent">
    <header>
      <h3>Local talent</h3>
      <Link href="/gigz/new?type=LOOKING_FOR_WORK">Offer your skills <ArrowUpRight size={16} aria-hidden="true"/></Link>
    </header>
    <div className="talent-flyer-row">
      {wall.data.map(card=><Link key={card.id} href={"/gigz?post="+card.id} aria-label={"View talent · "+card.title}>
        <FlyerArt card={card}/>
      </Link>)}
    </div>
  </section>;
}

export function TalentFlyerTools({gigId,accountId}:{gigId:number;accountId:number}) {
  const [open,setOpen] = useState(false);
  const client = useQueryClient();
  const path = "/api/gigs/"+gigId+"/flyer";
  const key = [endpoint,"mine",accountId,gigId];
  const preview = useQuery<Eligibility>({
    queryKey:key, enabled:open, queryFn:async()=> (await apiRequest("GET",path)).json(),
    retry:false, staleTime:0, refetchOnWindowFocus:true,
  });
  const action = useMutation({
    mutationFn:async(method:"POST"|"DELETE"):Promise<Eligibility> => (await apiRequest(method,path)).json(),
    onSuccess:data=>client.setQueryData(key,data),
    onSettled:()=>client.invalidateQueries({queryKey:[endpoint]}),
  });
  const state = preview.data;
  return <div className="talent-tools">
    <button className="talent-preview-toggle" type="button" aria-expanded={open} onClick={()=>{setOpen(!open);action.reset();}}>
      <Megaphone size={17} aria-hidden="true"/> Flyer Wall {open?"· Hide preview":"· Preview"}
    </button>
    {open&&<div className="talent-tools-body">
      {preview.isPending?<p role="status">Loading preview…</p>:preview.isError?
        <p role="alert">{parseApiError(preview.error,"Preview unavailable.")} <button type="button" onClick={()=>preview.refetch()}>Retry</button></p>:
        state&&<>
          <FlyerArt card={state.card}/>
          <div className="talent-tools-actions">
            <p>{state.published?"Your card is on the Events Flyer Wall.":"Show your talent card on the Events Flyer Wall."}</p>
            <small>{state.nextEligibleAt
              ? "Next flyer "+new Date(state.nextEligibleAt).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})
              : "One flyer every 90 days. Edit your post to change the photo or copy."}</small>
            {state.published&&<small>Removing this flyer keeps your next posting date.</small>}
            {(state.published||!state.nextEligibleAt)&&
              <button type="button" disabled={action.isPending||preview.isFetching}
                onClick={()=>action.mutate(state.published?"DELETE":"POST")}>
                {action.isPending?"Saving…":state.published?"Remove from wall":"Post to Flyer Wall"}
              </button>}
            {action.isError&&<p role="alert">{parseApiError(action.error,"Could not update your flyer.")}</p>}
            {action.isSuccess&&!state.published&&<p role="status">Flyer removed.</p>}
          </div>
        </>}
    </div>}
  </div>;
}
