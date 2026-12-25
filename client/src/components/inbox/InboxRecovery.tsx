import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { draftKey, listDrafts, loadDraft, type DraftRef } from "./messageDrafts";
import { listingDraftHref } from "./listingDrafts";
import type { Thread } from "./types";

function DraftRow({title,recipient,resume,origin}:{
  title:string;recipient:string;resume?:()=>void;origin?:string;
}) {
  return <li data-origin={origin}>
    <div><strong>{title}</strong><p>{recipient}</p></div>
    {resume && <button type="button" onClick={resume}>Resume</button>}
  </li>;
}

// Read current public metadata. Never infer a real sender or fetch private
// replies just to name an unsent Mizzed draft.
function MizzedDraft({id, viewer, navigate}:{id:string;viewer:number;navigate:(href:string)=>void}) {
  const path = "/api/missed-connections/" + id;
  const post = useQuery({
    queryKey:[path,viewer,"draft"],
    queryFn:async()=> (await apiRequest("GET",path)).json() as Promise<{
      id:number;title:string;placeName?:string;isMine?:boolean;status:string;
    }>,
    retry:false, staleTime:0,
  });
  if (post.isPending) return <li role="status">Checking Mizzed post…</li>;
  if (post.isError) return <li><p>Mizzed post unavailable.</p>
    <button type="button" onClick={()=>void post.refetch()}>Try again</button></li>;
  const active = post.data.id === Number(id) && post.data.status === "ACTIVE" && !post.data.isMine;
  return <DraftRow origin="mizzed" title={post.data.title || "Mizzed"} recipient={active
    ? "To " + (post.data.placeName ? post.data.placeName + " poster" : "the original poster")
    : "This post is closed."}
    resume={active ? ()=>navigate("/b?drawer=hub&tab=mizzed&board=mizzed&post=mizzed%3A"+id+"&listing=1") : undefined}/>;
}

export function PrivateDrafts({viewer,threads,back,openThread,compose,navigate,loading,failed,retry}:{
  viewer:number;threads:Thread[];back:()=>void;openThread:(id:string)=>void;compose:(id:string)=>void;
  navigate:(href:string,listing?:string)=>void;loading:boolean;failed:boolean;retry:()=>void;
}) {
  const [drafts] = useState(()=>listDrafts(viewer));
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(()=>{heading.current?.focus();},[]);
  function render({id,kind}:DraftRef) {
    const key = draftKey(viewer,kind,id);
    if (kind === "mizzed") return <MizzedDraft key={key} viewer={viewer} id={id} navigate={navigate}/>;
    if (kind === "thread") {
      if (loading || failed) return null;
      const thread = threads.find(t=>t.id===id);
      if (!thread || thread.archived) return <DraftRow key={key} title="Private reply"
        recipient={thread?.archived ? "Restore the archived conversation to reply." : "Conversation unavailable."}/>;
      const dark = thread.contextType?.startsWith("ZAYDARK");
      const title = dark ? "Private message" : thread.contextLabel ||
        (thread.subject !== "(no subject)" && thread.subject) || "Conversation";
      const name = dark ? "your private contact" :
        thread.anonymous && thread.name === "Anonymous" ? "your Mizzed contact" : thread.name;
      return <DraftRow key={key} origin={thread.cat} title={title} recipient={"To " + name} resume={()=>openThread(id)}/>;
    }
    const draft = loadDraft(key);
    if (!draft) return null;
    if (kind === "listing") {
      const href = listingDraftHref(id);
      return <DraftRow key={key} origin={id.split(":")[0]} title={draft.title || "Listing"}
        recipient={"To " + (draft.handle || "the original poster")}
        resume={href ? ()=>navigate(href,id) : undefined}/>;
    }
    const handle = draft.handle.trim().replace(/^@/,"");
    return <DraftRow key={key} title="New message"
      recipient={handle ? "To @" + handle : "Choose a recipient before sending."} resume={()=>compose(id)}/>;
  }
  const hasThreads = drafts.some(row=>row.kind==="thread");
  return <section className="wi-recovery" data-inbox="R1">
    <div className="wi-draft-head"><h2 tabIndex={-1} ref={heading}>Private drafts</h2>
      <div className="wi-kicker">Inbox / {drafts.length}</div>
    </div>
    <p>Only you can see these in this tab. Resume to review.</p>
    {!drafts.length && <p role="status">No drafts yet.</p>}
    {hasThreads && (failed ? <p role="alert">Couldn’t load conversations. <button type="button" onClick={retry}>Try again</button></p>
      : loading && <p role="status">Loading conversations…</p>)}
    <ul>{drafts.map(render)}</ul>
    <button type="button" className="wi-return" onClick={back}>Back to messages</button>
  </section>;
}

type Delivery = { id:string; title:string };
const deliveries = "/api/inbox/delivery";

function RetryDelivery({item,viewer,back}:{item:Delivery;viewer:number;back:()=>void}) {
  const client = useQueryClient();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(()=>{heading.current?.focus();},[]);
  const retry = useMutation({
    mutationFn:()=>apiRequest("POST",deliveries+"/"+encodeURIComponent(item.id)+"/retry",{}),
    onSettled:()=>void client.invalidateQueries({queryKey:[deliveries,viewer]}),
  });
  const unavailable = retry.isError && /^404:/.test(retry.error.message);
  return <section className="wi-recovery" data-inbox="IN1">
    <div className="wi-kicker">Inbox / Delivery</div>
    <h2 tabIndex={-1} ref={heading}>{retry.isSuccess ? "Update sent" : "Reply saved"}</h2>
    {!retry.isSuccess && <p>Your answer is saved, but the update did not reach the other person.</p>}
    <div className="wi-delivery-card"><strong>{item.title}</strong>
      <p>Your decision has already been recorded.</p>
    </div>
    <div className="wi-delivery-card">
      <strong>Delivery</strong>
      {retry.isError ? <p role="alert">{unavailable ? "This update is no longer pending." :
        "Delivery is still pending. Your decision is saved."}</p> :
        <p role="status">{retry.isSuccess ? "The update was delivered." : retry.isPending ? "Sending the update…" : "Waiting to send the update."}</p>}
    </div>
    {!retry.isSuccess && !unavailable &&
      <button className="wi-primary" type="button" disabled={retry.isPending} onClick={()=>retry.mutate()}>Retry delivery</button>}
    <button type="button" className="wi-return" onClick={back}>Back to messages</button>
  </section>;
}

// Pending notifications are independent of both message sends and decisions.
// Only the transport endpoint is reachable from the retry action.
export function DeliveryNotices({viewer,back,children}:{viewer:number;back:()=>void;children:ReactNode}) {
  const [selected,setSelected] = useState<Delivery|null>(null);
  const pending = useQuery({
    queryKey:[deliveries,viewer],
    queryFn:async()=>(await apiRequest("GET",deliveries)).json() as Promise<{items:Delivery[]}>,
    refetchInterval:20_000, retry:1, staleTime:0,
  });
  if (selected) return <RetryDelivery viewer={viewer} item={selected} back={()=>{setSelected(null);back();}}/>;
  return <>
    {pending.isError ? <p role="alert" className="wi-pending">Couldn’t check delivery.
      <button type="button" onClick={()=>void pending.refetch()}>Try again</button></p> :
      pending.data?.items?.map(item=><button type="button" key={item.id} data-delivery className="wi-pending"
        onClick={()=>setSelected(item)}><strong>Reply saved</strong> {item.title} · Review delivery</button>)}
    {children}
  </>;
}
