import {lazy,Suspense,useContext,useEffect,useRef,useState} from "react";
import {ActiveDrawer} from "./home/DrawerHistory";
import {Bell, LocateFixed, MapPin, Square} from "lucide-react";
import {useAuth} from "@/context/AuthContext";
import {apiRequest} from "@/lib/queryClient";
import {claimInstallNudge,isIosDevice,isStandalonePwa} from "@/lib/pwa";
import {hasPushSubscription,subscribeToPush} from "@/lib/pushNotifications";
import InstallModal from "@/components/pwa/InstallModal";
import "./GatheringLocation.css";

export type LivePoint={name:string;seen:number;expires:number;lat:number;lng:number};
type Props={kind:"afterz"|"zd"|"ride"|"pickup";roomId:string;viewer:"host"|"guest"};
type State={points:LivePoint[];canSend:boolean;opens:number;closes:number;now:number;activeUntil:number|null};
type Lease={token:string;expires:number};
const MapView=lazy(()=>import("./GuestPositionMap"));
const clock=(t:number)=>new Date(t).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit",timeZone:"America/Los_Angeles"});

export function ArrivalAlerts(){
  const [notice,setNotice]=useState("");
  const [show,setShow]=useState(false);
  const [install,setInstall]=useState(false);
  const ios=isIosDevice()&&!isStandalonePwa();
  useEffect(()=>{
    let alive=true;
    if(ios) {
      const timer=setTimeout(()=>{if(claimInstallNudge())setShow(true)},300);
      return ()=>clearTimeout(timer);
    }
    void hasPushSubscription().then(active=>{if(alive)setShow(!active)}).catch(()=>{});
    return ()=>{alive=false};
  },[ios]);
  if(!show)return null;
  return <div>
    <button type="button" onClick={async()=>{
      if(ios){setInstall(true);return}
      try{
        const result=await subscribeToPush();
        setNotice(result==="granted"?"Reminders enabled on this device.":result==="denied"?"Allow notifications in browser settings.":"Push is unavailable on this device.");
      }catch{setNotice("Couldn’t enable reminders. Try again.")}
    }}><Bell size={16} aria-hidden/>{ios?"Add to Home Screen for reminders":"Enable arrival reminders"}</button>
    {notice&&<p role="status">{notice}</p>}
    {install&&<InstallModal open onClose={()=>setInstall(false)}/>}
  </div>;
}

export function GatheringLocation(props:Props){
  const {user}=useAuth();
  if(!user)return null;
  return <PositionControls {...props} key={[props.kind,props.roomId,user.id].join("/")} account={user.id}/>;
}
function PositionControls({kind,roomId,viewer,account}:Props&{account:number}){
  const active=useContext(ActiveDrawer);
  const party=kind==="afterz"||kind==="zd";
  const url="/api/live-position/"+kind+"/"+encodeURIComponent(roomId);
  const cacheKey="zl:sharing:"+account+":"+url;
  const target=party && new URLSearchParams(location.search).get("share")==="1" &&
    new URLSearchParams(location.search).get(kind==="afterz"?"gathering":"night")===roomId;
  const [open,setOpen]=useState(target || (party&&viewer==="guest"));
  const [data,setData]=useState<State>();
  const [lease,setLease]=useState<Lease>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [revision,refresh]=useState(0);
  const root=useRef<HTMLElement>(null);
  const session=useRef(0);
  const [now,setNow]=useState(Date.now);
  const live=!!lease || !!data?.activeUntil;
  useEffect(()=>{if(target)root.current?.scrollIntoView({block:"center"})},[target]);
  useEffect(() => () => { session.current++; }, []);
  useEffect(()=>{
    if(!active || busy || (!open&&!live))return;
    let alive=true,inflight=false;
    const controller = new AbortController();
    async function check(){
      if(document.hidden||inflight)return;
      inflight=true;
      try{
        const response = await fetch(url, { credentials: "same-origin", cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(`${response.status}: Sharing unavailable`);
        const d: State = await response.json();
        if (!alive || document.hidden) return;
        setData(d);setNow(d.now);
        if(!d.activeUntil) {
          setLease(undefined);
          try{sessionStorage.removeItem(cacheKey)}catch{}
        } else if(target || d.canSend) {
          // Only resume a consented, unexpired grant in this tab. Opening a
          // push on a different device never grants location permission.
          try{
            const saved=JSON.parse(sessionStorage.getItem(cacheKey)??"null") as Lease|null;
            if(saved?.token && saved.expires===d.activeUntil)setLease(l=>l?.token===saved.token?l:saved);
          }catch{}
        }
      }catch(err){
        if(alive){
          setData(undefined);
          if(err instanceof Error && /^(401|403|404):/.test(err.message)){
            setLease(undefined);
            try{sessionStorage.removeItem(cacheKey)}catch{}
          }
          setError("Live location is unavailable for this trip.");
        }
      }finally{inflight=false}
    }
    void check();
    const interval=setInterval(check,25_000);
    const wake = () => {
      if (document.hidden) setData(previous => previous && { ...previous, points: [] });
      else {
        setNow(Date.now());
        void check();
      }
    };
    document.addEventListener("visibilitychange",wake);
    return ()=>{alive=false;controller.abort();clearInterval(interval);document.removeEventListener("visibilitychange",wake)};
  },[active,open,live,url,revision,target,cacheKey,busy]);
  useEffect(()=>{
    if(!active || (!open&&!live))return;
    const t=setInterval(()=>setNow(Date.now()),5000);
    return ()=>clearInterval(t);
  },[active,open,live]);
  async function stop(){
    session.current++;
    setLease(undefined);setBusy(true);
    try{sessionStorage.removeItem(cacheKey)}catch{}
    try{
      await apiRequest("DELETE",url);
      setData(d=>d?{...d,activeUntil:null}:d);
      setError("");
    }catch{setError("Updates stopped here. Couldn’t confirm removal. Try Stop again.")}
    finally{setBusy(false);refresh(i=>i+1)}
  }
  async function start(){
    if(!navigator.geolocation || !window.isSecureContext){setError("Location needs a secure connection and browser permission.");return}
    setError("");setBusy(true);
    const op=++session.current;
    try{
      const grant:Lease=await (await apiRequest("POST",url,{account,consent:true})).json();
      if(session.current!==op)return;
      try{sessionStorage.setItem(cacheKey,JSON.stringify(grant))}catch{}
      setLease(grant);
    }catch{setError("Couldn’t start sharing. Check the time and your invitation.")}
    finally{setBusy(false)}
  }
  useEffect(()=>{
    if(!active || !lease)return;
    let alive=true,watch:number|undefined,last=0,sending=false;
    const clear=()=>{if(watch!==undefined)navigator.geolocation.clearWatch(watch);watch=undefined};
    const expire=()=>{clear();setLease(undefined);try{sessionStorage.removeItem(cacheKey)}catch{};refresh(i=>i+1)};
    const timer=setTimeout(expire,Math.max(0,lease.expires-Date.now()));
    const update=async({coords}:GeolocationPosition)=>{
      if(!alive || document.hidden || Date.now()>=lease.expires || sending || Date.now()-last<19_000)return;
      last=Date.now();sending=true;
      try{
        await apiRequest("PUT",url,{account,token:lease.token,lat:coords.latitude,lng:coords.longitude});
        if(alive)setError("");
      }catch(e){
        if(!alive)return;
        if(e instanceof Error && /^(401|403|404):/.test(e.message))expire();
        setError("Location updates interrupted. Check your connection or access.");
      }finally{sending=false}
    };
    const failed=(e:GeolocationPositionError)=>{
      if(!alive||document.hidden)return;
      if(e.code===1){expire();void apiRequest("DELETE",url).catch(()=>{});setError("Location permission is off. Allow it in your browser and try again.")}
      else setError("Waiting for your location. Keep Zaylist open.");
    };
    const options={enableHighAccuracy:true,maximumAge:10_000,timeout:18_000};
    const read=()=>{
      if(document.hidden || !alive || !navigator.geolocation || Date.now()>=lease.expires)return;
      if(watch===undefined)watch=navigator.geolocation.watchPosition(update,failed,options);
      else if(Date.now()-last>=19_000)navigator.geolocation.getCurrentPosition(update,failed,options);
    };
    const visibility=()=>{if(document.hidden)clear();else read()};
    read();
    const interval=setInterval(read,25_000);
    document.addEventListener("visibilitychange",visibility);
    return ()=>{alive=false;clear();clearTimeout(timer);clearInterval(interval);document.removeEventListener("visibilitychange",visibility)};
  },[active,lease,cacheKey,url,account]);
  const points=active ? data?.points.filter(p=>p.expires>now)??[] : [];
  const recipients=party?"the host and accepted cohost":kind==="pickup"?"this pickup partner":"your driver or confirmed passengers";
  return <section className="trip-share" ref={root}>
    <button className="trip-toggle" type="button" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>
      <MapPin size={16} aria-hidden/>{live?"Sharing location":viewer==="host"?"Guest locations":"Live location"}<span aria-hidden>{open?"−":"+"}</span>
    </button>
    {(open||live)&&<div className="trip-body">
      {data?.canSend&&<>
        <p><strong>{party ? "Shared with your approved hosts" : kind === "pickup" ? "Shared with your pickup partner" : "Shared with your confirmed ride"}</strong></p>
        <p>Only {recipients} can see your dot. Keep Zaylist open. Your last update disappears in two minutes.</p>
        {data.opens>now?<p>Sharing opens {new Date(data.opens).toLocaleDateString("en-US",{timeZone:"America/Los_Angeles",month:"short",day:"numeric"})} at {clock(data.opens)} PT.</p>:
          !live&&data.closes>now&&<button type="button" disabled={busy} onClick={start}><LocateFixed size={17} aria-hidden/>Share for up to 1 hour</button>}
      </>}
      {live&&<button type="button" disabled={busy} onClick={stop}><Square size={13} aria-hidden/>Stop sharing · ends {clock(lease?.expires??data!.activeUntil!)} PT</button>}
      {viewer==="host"&&data&&!points.length&&<p>No one is sharing a location right now.</p>}
      {points.length>0&&<><Suspense fallback={<p>Opening map…</p>}><MapView points={points}/></Suspense>
        {points.map((p,i)=><p key={i}>{p.name} · updated {clock(p.seen)} PT</p>)}</>}
      {error&&<p role="status">{error}</p>}
      {party&&viewer==="guest"&&<ArrivalAlerts/>}
    </div>}
  </section>;
}
