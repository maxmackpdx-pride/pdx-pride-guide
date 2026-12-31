import { weekdayStyle } from "@/lib/dsColors";
import {useEffect,useLayoutEffect,useState} from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {X,Lock,Check} from "lucide-react";
import {apiRequest} from "@/lib/queryClient";
import {createPortal} from "react-dom";
import {weekdays} from "@shared/outzWeekdays";

import {CardStage} from "@/components/cards/CardStage";
import {useOpenCardClose} from "@/hooks/useOpenCardClose";
import "./BuddySheet.css";

const endpoint="/api/outz/trip-days";
const periods=["Morning","Afternoon"] as const;
type Choice={day:string;slot:typeof periods[number]};
type Saved={place:string;windows:Choice[];rooms:{day:string;slot:Choice["slot"]|null;room:string}[]};
type Heart={place:string;name:string;member:number;saved:boolean;token:string;opener:HTMLElement|null};
export function useBuddyHeart(member:number|undefined,update:(id:string,remove:boolean)=>Promise<unknown>){
 const [target,setTarget]=useState<Heart|null>(null);
 const save=useMutation({mutationFn:(id:string)=>update(id,false)});
 const [notice,setNotice]=useState<Heart|null>(null);
 useLayoutEffect(()=>{
   if(target&&target.member!==member)setTarget(null);
   if(notice&&notice.member!==member)setNotice(null);
 },[member,target,notice]);
 useLayoutEffect(()=>{
   if(!target)return;
   const back=()=>{if(history.state?.outzAvailability!==target.token)setTarget(null)};
   addEventListener("popstate",back);
   return ()=>removeEventListener("popstate",back);
 },[target]);
 useEffect(()=>{
   if(!notice||target)return;
   const clear=()=>setNotice(null);
   const timer=setTimeout(clear,12000);
   addEventListener("popstate",clear);
   return ()=>{clearTimeout(timer);removeEventListener("popstate",clear)};
 },[notice,target]);
 function close(saved=false){
   if(target&&history.state?.outzAvailability===target.token){
     if(saved)setNotice(target);
     history.back();
   }
 }
 function open(place:string,name:string,saved:boolean){
   if(!member||target||save.isPending)return;
   const token=crypto.randomUUID();
   const opener=document.querySelector<HTMLElement>('.outz-native-dialog:not([inert]) .outz-expanded-save')
     ?? (document.activeElement instanceof HTMLElement?document.activeElement:null);
   opener?.focus({preventScroll:true});
   history.pushState({...history.state,outzAvailability:token},"",location.href);
   setNotice(null);
   save.reset();
   setTarget({place,name,member,saved,token,opener});
   if(!saved)save.mutate(place);
 }
 const sheet=target&&target.member===member?<BuddySheet key={member+":"+target.place} {...target}
   close={()=>close()} submitted={()=>close(true)} pending={!target.saved&&!save.isSuccess} failed={save.isError}
   retry={()=>save.mutate(target.place)} follow={()=>update(target.place,true)}/>:null;
 const status=!target&&notice&&notice.member===member?<SaveStatus heart={notice}/>:null;
 return {open,sheet:sheet??status};
}
function matched(entry?:Saved){
 return entry?.rooms.some(room=>entry.windows.some(w=>w.day===room.day&&w.slot===room.slot));
}
const waiting="No match yet. A private chat will appear in your Inbox when someone else is free here at the same time.";
const ready="You have a match here. Your private chat is in your Inbox.";
function SaveStatus({heart}:{heart:Heart}){
 const data=useQuery<Saved[]>({queryKey:[endpoint,heart.member],gcTime:0,refetchOnMount:"always",retry:false,refetchInterval:5000,
   queryFn:()=>apiRequest("GET",endpoint).then(r=>r.json())});
 const entry=data.isFetchedAfterMount&&!data.isError?data.data?.find(x=>x.place===heart.place):undefined;
 const footer=heart.opener?.closest(".outz-expanded-footer");
 return createPortal(<div className="ozh-confirm" role="status">
   <strong>Weekly availability saved</strong>
   {entry?.windows.length?(matched(entry)?ready:waiting):"Matches will appear in your private Inbox."}
 </div>,footer??document.body);
}
type Props=Heart&{submitted:()=>void;close:()=>void;pending:boolean;failed:boolean;retry:()=>void;follow:()=>Promise<unknown>};
export function BuddySheet(props:Props){
 const {dialogRef,requestClose}=useOpenCardClose(props.close,true,{origin:null});
 useLayoutEffect(()=>{
   const opener=props.opener;
   const parent=opener?.closest<HTMLElement>('.outz-native-dialog');
   const previous=parent?.inert;
   if(parent)parent.inert=true;
   return ()=>{
     if(parent)parent.inert=!!previous;
     if(opener?.isConnected)opener.focus({preventScroll:true});
   };
 },[props.opener]);
 const remove=useMutation({mutationFn:props.follow,onSuccess:props.close});
 const data=useQuery<Saved[]>({queryKey:[endpoint,props.member],gcTime:0,refetchOnMount:"always",retry:false,refetchInterval:10000,
  queryFn:()=>apiRequest("GET",endpoint).then(r=>r.json())});
 return <CardStage className="outz-family-stage" onClose={requestClose}>
  <div role="dialog" aria-modal="true" tabIndex={-1} id="ozHeartSheet" ref={dialogRef} aria-label={props.name+" weekly availability"}>
  <div className="ozh-head"><div className="ozh-ttl"><span className="ozh-k">{props.pending?"Save destination":"Saved · Buddies"}</span>
  <h3 className="ozh-t">{props.name}</h3></div><button className="ozh-x" data-modal-initial-focus="" aria-label="Close availability" onClick={requestClose}><X/></button></div>
  {props.failed?<><p role="alert">Could not save this location.</p><button onClick={props.retry}>Retry</button></>:
    props.pending?<p role="status">Saving location…</p>:data.isError?<div className="ozh-btns">
      <p role="alert">Private scheduling is unavailable. Your location is saved.</p>
      <button disabled={remove.isPending} onClick={()=>remove.mutate()}>Remove save</button>
      {remove.isError&&<p role="alert">Could not remove save.</p>}
    </div>:data.isFetchedAfterMount&&data.data?<Editor {...props} entry={data.data.find(x=>x.place===props.place)}/>:<p role="status">Loading…</p>}
 </div></CardStage>;
}
function Editor({place,member,close,submitted,follow,entry}:Props&{entry?:Saved}){
 const cache=useQueryClient();
 const [windows,setWindows]=useState<Choice[]>(()=>entry?.windows?.filter(x=>weekdays.some(d=>d===x.day))??[]);
 const [dirty,setDirty]=useState(false);
 const act=useMutation({mutationFn:async(action:string)=>{
   if(action==="remove")return follow();
   return apiRequest("POST",endpoint,{action,place,...(action==="submit-weekly"?{windows}:{})});
 },onSuccess:async(_,action)=>{
   if(action==="submit-weekly"){
     void cache.invalidateQueries({queryKey:["/api/chats/mine",member]});
     submitted();
     return;
   }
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
 <legend className="ozh-lab">Weekly availability · Pick one or both</legend>
 <div className="ozh-slots">{weekdays.map(day=><div className="ozh-row" key={day} style={weekdayStyle(day) as React.CSSProperties}>
   <span>{day}</span>
   {periods.map(slot=><button type="button" key={slot} aria-label={day+" "+slot}
     aria-pressed={windows.some(x=>x.day===day&&x.slot===slot)}
     onClick={()=>toggle(day,slot)}>{slot}</button>)}
 </div>)}</div>
 </fieldset>
 <p className="ozh-note"><Lock/><span>Repeats weekly until you edit or stop. Matches here automatically open a private Inbox chat. Only your profile and shared times are visible to matches.</span></p>
 <div className="ozh-btns">
 <button className="ozh-primary" disabled={act.isPending||!windows.length||!dirty} onClick={()=>act.mutate("submit-weekly")}><Check/>Save weekly availability</button>
 {!!entry?.windows?.length&&<><p role="status">{matched(entry)?ready:waiting} Stopping keeps existing chats.</p>
 <button className="ozh-ghost" disabled={act.isPending} onClick={()=>act.mutate("stop")}>Stop matching</button></>}
 <button className="ozh-ghost" onClick={close}>{entry?.windows?.length?"Done":"Keep saved only"}</button>
 <button className="ozh-ghost" disabled={act.isPending} onClick={()=>act.mutate("remove")}>Remove save</button>
 {act.isError&&<p role="alert">Could not update. Reopen to check your availability.</p>}
 </div></>
}
