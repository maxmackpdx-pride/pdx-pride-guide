import {useRef,useLayoutEffect,useState} from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {X,Lock,Users} from "lucide-react";
import {apiRequest} from "@/lib/queryClient";
import {useInboxSheet} from "@/context/InboxSheetContext";
import {addCalendarDays,pacificTodayDate} from "@shared/riverBrats";

import "./BuddySheet.css";

const endpoint="/api/outz/trip-days";
const periods=["Morning","Afternoon"] as const;
type Choice={day:string;slot:typeof periods[number]};
type Saved={place:string;windows:Choice[];rooms:{day:string;slot:Choice["slot"]|null;room:string}[]};
const formatDay=(date:string)=>new Date(date+"T12:00Z").toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric",timeZone:"America/Los_Angeles"});
type Heart={place:string;name:string;member:number;saved:boolean};
export function useBuddyHeart(member:number|undefined,update:(id:string,remove:boolean)=>Promise<unknown>){
 const [target,setTarget]=useState<Heart|null>(null);
 const save=useMutation({mutationFn:(id:string)=>update(id,false)});
 const close=()=>setTarget(null);
 function open(place:string,name:string,saved:boolean){
   if(!member||save.isPending)return;
   save.reset();
   setTarget({place,name,member,saved});
   if(!saved)save.mutate(place);
 }
 const sheet=target&&target.member===member?<BuddySheet key={member+":"+target.place} {...target}
   close={close} pending={!target.saved&&!save.isSuccess} failed={save.isError}
   retry={()=>save.mutate(target.place)} follow={()=>update(target.place,true)}/>:null;
 return {open,sheet};
}
type Props=Heart&{close:()=>void;pending:boolean;failed:boolean;retry:()=>void;follow:()=>Promise<unknown>};
export function BuddySheet(props:Props){
 const ref=useRef<HTMLDialogElement>(null);
 const remove=useMutation({mutationFn:props.follow,onSuccess:props.close});
 const data=useQuery<Saved[]>({queryKey:[endpoint,props.member],gcTime:0,refetchOnMount:"always",retry:false,refetchInterval:10000,
  queryFn:()=>apiRequest("GET",endpoint).then(r=>r.json())});
 useLayoutEffect(()=>{const el=ref.current!;el.showModal();return()=>el.close()},[]);
 return <dialog id="ozHeartSheet" ref={ref} aria-label={props.name} onCancel={props.close}>
  <div className="ozh-grab"/><div className="ozh-head"><div className="ozh-ttl"><span className="ozh-k">{props.pending?"Save destination":"Saved · Buddies"}</span>
  <h3 className="ozh-t">{props.name}</h3></div><button className="ozh-x" aria-label="Close" onClick={props.close}><X/></button></div>
  {props.failed?<><p role="alert">Could not save this location.</p><button onClick={props.retry}>Retry</button></>:
    props.pending?<p role="status">Saving location…</p>:data.isError?<div className="ozh-btns">
      <p role="alert">Private scheduling is unavailable. Your location is saved.</p>
      <button disabled={remove.isPending} onClick={()=>remove.mutate()}>Remove save</button>
      {remove.isError&&<p role="alert">Could not remove save.</p>}
    </div>:data.isFetchedAfterMount&&data.data?<Editor {...props} entry={data.data.find(x=>x.place===props.place)}/>:<p role="status">Loading…</p>}
 </dialog>;
}
function Editor({place,name,member,close,follow,entry}:Props&{entry?:Saved}){
 const {openSheet}=useInboxSheet(),cache=useQueryClient(),today=pacificTodayDate();
 const dates=Array.from({length:7},(_,i)=>addCalendarDays(today,i+1));
 const [windows,setWindows]=useState<Choice[]>(()=>entry?.windows?.filter(x=>dates.includes(x.day))??[]);
 const [dirty,setDirty]=useState(false);
 const act=useMutation({mutationFn:async(action:string)=>{
   if(action==="remove")return follow();
   return apiRequest("POST",endpoint,{action,place,...(action==="submit-windows"?{windows}:{})});
 },onSuccess:async(_,action)=>{
   await Promise.all([[endpoint,member],["/api/chats/mine"]].map(queryKey=>cache.invalidateQueries({queryKey})));
   if(action==="remove")close();
   if(action==="stop")setWindows([]);
   setDirty(false);
 }});
 function toggle(day:string,slot:Choice["slot"]){
   setDirty(true);
   setWindows(list=>list.some(x=>x.day===day&&x.slot===slot)
     ?list.filter(x=>x.day!==day||x.slot!==slot):[...list,{day,slot}]);
 }
 return <>
 <fieldset disabled={act.isPending} style={{border:0,padding:0,margin:0,minWidth:0}}>
 <legend className="ozh-lab">Pick one or both · Pacific time</legend>
 <div className="ozh-slots">{dates.map(day=><div className="ozh-row" key={day}>
   <time dateTime={day}>{formatDay(day)}</time>
   {periods.map(slot=><button type="button" key={slot} aria-label={day+" "+slot}
     aria-pressed={windows.some(x=>x.day===day&&x.slot===slot)}
     onClick={()=>toggle(day,slot)}>{slot}</button>)}
 </div>)}</div>
 </fieldset>
 <p className="ozh-note"><Lock/><span>Submit to join private Inbox chats automatically. Each group sees your profile and the shared date and time of day here. Other choices stay private. More buddies can join later.</span></p>
 <div className="ozh-btns">
 <button className="ozh-primary" disabled={act.isPending||!windows.length||!dirty} onClick={()=>act.mutate("submit-windows")}><Users/>Submit &amp; join matching chats</button>
 {entry?.rooms.map(({room,day,slot})=><button key={room} className="ozh-ghost" onClick={e=>{close();openSheet({view:"chats",account:"personal",group:{kind:"OUTZ_TRIP",id:room,title:name+" · "+day+(slot?" · "+slot:"")+" PT"}},e.currentTarget)}}>Open Inbox · {formatDay(day)}{slot?" · "+slot:""}</button>)}
 {!!entry?.windows?.length&&<><p role="status">{entry.rooms.length?"Matching is on":"Waiting for a match"}. Stopping keeps existing chats. Leave a chat in Inbox.</p>
 <button className="ozh-ghost" disabled={act.isPending} onClick={()=>act.mutate("stop")}>Stop matching</button></>}
 <button className="ozh-ghost" onClick={close}>{entry?.windows?.length?"Done":"Keep saved only"}</button>
 <button className="ozh-ghost" disabled={act.isPending} onClick={()=>act.mutate("remove")}>Remove save</button>
 {act.isError&&<p role="alert">Could not update. Reopen to check your availability.</p>}
 </div></>
}
