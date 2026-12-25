import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, Heart, Radio, UserRound, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import DiscoveryIdentityEditor from "@/components/profile/DiscoveryIdentityEditor";
import "./zay-live.css";

const base = "/api/maps/v1/zaydark";
type Deck = {
  next: {name:string; card:string; answers?:string[]} | null;
  matches: {name:string; username:string}[];
  remaining: number;
  swipes: {limit:number; left:number};
};

export default function ZayLive({account, name}: {account:number; name:string}) {
  const consent = useQuery<{signedIn:boolean; adultOptIn:boolean}>({
    queryKey:[base+"/consent",account],
    queryFn:()=>apiRequest("GET",base+"/consent").then(r=>r.json()),
    gcTime:0, staleTime:0, retry:false,
  });
  const [deck,setDeck] = useState<Deck|null>(null);
  const [dirty,setDirty] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(false);
  const [dx,setDx] = useState(0);
  const drag=useRef<{x:number;y:number;card:string}|null>(null);
  const token=useRef("");
  const pulse=useRef<number>(0);
  const expiry=useRef<number>(0);
  const active=consent.data?.adultOptIn && consent.data.signedIn && !consent.isError;

  const liveDialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const onAir = !!active && !!deck;
  useLayoutEffect(() => {
    const dialog = liveDialog.current;
    if (!onAir || !dialog) return;
    // The native top layer keeps the drawer in place and its controls inert.
    // A heartbeat refresh must never steal focus or reopen the dialog.
    dialog.showModal();
    return () => {
      dialog.close();
      trigger.current?.focus({ preventScroll: true });
    };
  }, [onAir]);

  function stop() {
    const key=token.current;
    token.current="";
    clearTimeout(pulse.current);
    clearTimeout(expiry.current);
    drag.current=null;
    setDx(0);
    setDeck(null);
    setBusy(false);
    if(key) void fetch(base+"/live",{
      method:"POST",keepalive:true,credentials:"same-origin",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action:"stop",token:key}),
    }).catch(()=>{ /* A lost stop expires server-side in at most 20 seconds. */ });
  }
  useEffect(()=>{
    if(!active) stop();
    const hide=()=>{if(document.hidden)stop()};
    document.addEventListener("visibilitychange",hide);
    window.addEventListener("pagehide",stop);
    return ()=>{
      document.removeEventListener("visibilitychange",hide);
      window.removeEventListener("pagehide",stop);
      stop();
    };
  },[active]);

  async function update(action:"start"|"pulse"|"pass"|"like",card?:string) {
    if(document.hidden || !active) return stop();
    if(action==="start"){
      if(token.current)return;
      token.current=crypto.randomUUID();
    }
    const key=token.current;
    if(!key)return;
    clearTimeout(pulse.current);
    setError(false);
    setBusy(true);
    const started=Date.now();
    try {
      const response=await fetch(base+"/live",{
        method:"POST",credentials:"same-origin",cache:"no-store",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action,token:key,card,account,name,shareAlias:action==="start"}),
        signal:AbortSignal.timeout(9000),
      });
      if(!response.ok) throw Error();
      const data:Deck=await response.json();
      if(token.current!==key)return;
      const left=data.remaining-(Date.now()-started);
      if(!(left>0))throw Error();
      clearTimeout(expiry.current);
      expiry.current=window.setTimeout(stop,left);
      if(left>7000)pulse.current=window.setTimeout(()=>void update("pulse"),6500);
      setDeck(data);
      setBusy(false);
    } catch {
      if(token.current!==key)return;
      stop();
      setError(true);
      void consent.refetch();
    }
  }

  if(!active)return null;
  const candidate=deck?.next;
  return <section className="zl" aria-label="Portland Live">
    <div className="zl-head">
      <h2><Radio size={21} aria-hidden/>{deck?"On air":"Portland Live"}</h2>
      <button ref={trigger} aria-haspopup="dialog" type="button" className={"zd-button"+(deck||busy?"":" zd-primary")}
        disabled={dirty} onClick={()=>deck||busy?stop():void update("start")}>
        {deck||busy?"Stop Live":"Go Live"}
      </button>
    </div>
    {!deck ? <>
      <p>Adults in your Portland audience will see your alias <b>{name}</b>. No GPS. Mutual likes reveal profile links and let you message through Inbox.</p>
      <p className="zd-byline">10 swipes a day, 25 for City Chat moderators. Likes and passes both count.</p>
      <p className="zd-byline">Opening City Chat, leaving the drawer or hiding this tab ends Live. Matches last while you’re both live.</p>
      {!busy && <DiscoveryIdentityEditor account={account} live onDirty={setDirty}/>}
      {dirty && <p role="status">Save or cancel your choices before going live.</p>}
      {busy&&<p role="status">Connecting…</p>}
      {error&&<p role="alert">Disconnected. Visibility expires within 20 seconds. Try again.</p>}
    </> : <dialog ref={liveDialog} className="zl-swipez" aria-label="Swipez"
      onCancel={e=>{e.preventDefault();stop()}}
      onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();stop()}}}
      onPointerDown={e=>e.stopPropagation()} onTouchStart={e=>e.stopPropagation()}>
      <header className="zl-head">
        <h2><Radio size={21} aria-hidden/>Swipez</h2>
        <button className="zd-button" type="button" onClick={stop}><X size={16} aria-hidden/>Stop Live</button>
      </header>
      <div>
        <p>Live as <b>{name}</b> · Portland room</p>
        <p className="zl-count">{deck.swipes.left} of {deck.swipes.limit} swipes left today</p>
      </div>
      {candidate ? <>
        <div className="zl-card" key={candidate.card} style={{transform:"translateX("+dx+"px) rotate("+dx/16+"deg)"}}
          onPointerDown={e=>{
            e.stopPropagation();
            if(busy||!e.isPrimary||e.button!==0)return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current={x:e.clientX,y:e.clientY,card:candidate.card};
          }}
          onPointerMove={e=>{if(e.isPrimary&&drag.current)setDx(Math.max(-88,Math.min(88,e.clientX-drag.current.x)))}}
          onPointerCancel={()=>{drag.current=null;setDx(0)}}
          onPointerUp={e=>{
            e.stopPropagation();
            const d=drag.current;
            drag.current=null;setDx(0);
            if(!d||busy||candidate.card!==d.card)return;
            const delta=e.clientX-d.x;
            if(Math.abs(delta)>Math.max(58,Math.abs(e.clientY-d.y)*1.6))
              void update(delta>0?"like":"pass",d.card);
          }}>
          <UserRound className="zl-avatar" aria-hidden strokeWidth={1.3}/>
          <strong aria-live="polite">{candidate.name}</strong>
          {!!candidate.answers?.length && <p>{candidate.answers.join(" · ")}</p>}
          <small>{dx>55?"Like":dx< -55?"Pass":"Swipe left to pass, right to like"}</small>
        </div>
        <div className="zd-tools">
          <button type="button" className="zd-button" disabled={busy} onClick={()=>void update("pass",candidate.card)}><X size={17} aria-hidden/>Pass</button>
          <button type="button" className="zd-button zd-primary" disabled={busy} onClick={()=>void update("like",candidate.card)}><Heart size={17} aria-hidden/>Like</button>
        </div>
        <small>Likes and passes both count.</small>
      </> : <p className="zl-empty" role="status">{deck.swipes.left ? "No new faces right now. We’ll check again while you’re live." : "Out of swipes. They reset at midnight Pacific."}</p>}
      {deck.matches.length>0&&<div aria-live="polite" className="zl-matches">
        <b>Mutual likes</b>
        {deck.matches.map(match=><a key={match.username} className="zd-button" onClick={stop} href={"/u/"+encodeURIComponent(match.username)}>
          {match.name} · View profile <ArrowUpRight size={15} aria-hidden/>
        </a>)}
        <small>Choose Message on a profile to start an Inbox conversation. Opening a profile ends Live.</small>
      </div>}
    </dialog>}
  </section>;
}
