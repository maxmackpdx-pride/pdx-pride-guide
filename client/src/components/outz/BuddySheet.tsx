import {useRef,useLayoutEffect,useState} from "react";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {X,Lock,Users} from "lucide-react";
import {apiRequest} from "@/lib/queryClient";
import {useInboxSheet} from "@/context/InboxSheetContext";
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
 const {open:inbox,closeSheet}=useInboxSheet();
 const inboxEntry=useRef(false);
 useLayoutEffect(()=>{
   if(!target)return;
   const token=target.token;
   const back=()=>{
     if(history.state?.outzAvailability!==token){
       if(inboxEntry.current)closeSheet();
       inboxEntry.current=false;
       setTarget(null);
     }else if(inboxEntry.current&&history.state?.buddyInbox!==token){
       inboxEntry.current=false;
       closeSheet();
     }
   };
   addEventListener("popstate",back);
   return ()=>removeEventListener("popstate",back);
 },[target,closeSheet]);
 useLayoutEffect(()=>{
   if(!target||history.state?.outzAvailability!==target.token)return;
   if(target.member!==member){setTarget(null);return}
   if(inbox&&!inboxEntry.current){
     inboxEntry.current=true;
     history.pushState({...history.state,buddyInbox:target.token},"",location.href);
   }else if(!inbox&&inboxEntry.current){
     inboxEntry.current=false;
     if(history.state?.buddyInbox===target.token)history.back();
   }
 },[inbox,member,target]);
 function close(){
   if(target&&history.state?.outzAvailability===target.token&&!inboxEntry.current)history.back();
 }
 function open(place:string,name:string,saved:boolean){
   if(!member||target||save.isPending)return;
   const token=crypto.randomUUID();
   const opener=document.querySelector<HTMLElement>('.outz-native-dialog:not([inert]) .outz-expanded-save')
     ?? (document.activeElement instanceof HTMLElement?document.activeElement:null);
   opener?.focus({preventScroll:true});
   history.pushState({...history.state,outzAvailability:token},"",location.href);
   save.reset();
   setTarget({place,name,member,saved,token,opener});
   if(!saved)save.mutate(place);
 }
 const sheet=target&&target.member===member?<BuddySheet key={member+":"+target.place} {...target}
   close={close} pending={!target.saved&&!save.isSuccess} failed={save.isError}
   retry={()=>save.mutate(target.place)} follow={()=>update(target.place,true)}/>:null;
 return {open,sheet};
}
type Props=Heart&{close:()=>void;pending:boolean;failed:boolean;retry:()=>void;follow:()=>Promise<unknown>};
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
function Editor({place,name,member,close,follow,entry}:Props&{entry?:Saved}){
 const {openSheet}=useInboxSheet(),cache=useQueryClient();
 const [windows,setWindows]=useState<Choice[]>(()=>entry?.windows?.filter(x=>weekdays.some(d=>d===x.day))??[]);
 const [dirty,setDirty]=useState(false);
 const act=useMutation({mutationFn:async(action:string)=>{
   if(action==="remove")return follow();
   return apiRequest("POST",endpoint,{action,place,...(action==="submit-weekly"?{windows}:{})});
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
 <legend className="ozh-lab">Weekly availability · Pick one or both</legend>
 <div className="ozh-slots">{weekdays.map(day=><div className="ozh-row" key={day}>
   <span>{day}</span>
   {periods.map(slot=><button type="button" key={slot} aria-label={day+" "+slot}
     aria-pressed={windows.some(x=>x.day===day&&x.slot===slot)}
     onClick={()=>toggle(day,slot)}>{slot}</button>)}
 </div>)}</div>
 </fieldset>
 <p className="ozh-note"><Lock/><span>These choices repeat weekly until you edit or stop. Submit to join private Inbox chats automatically. Others see your profile and only the shared weekday and time of day.</span></p>
 <div className="ozh-btns">
 <button className="ozh-primary" disabled={act.isPending||!windows.length||!dirty} onClick={()=>act.mutate("submit-weekly")}><Users/>Save weekly availability &amp; join chats</button>
 {entry?.rooms.map(({room,day,slot})=><button key={room} className="ozh-ghost" onClick={e=>{openSheet({view:"chats",account:"personal",group:{kind:"OUTZ_TRIP",id:room,title:name+" · "+day+(slot?" · "+slot:"")}},e.currentTarget)}}>Open Inbox · {day}{slot?" · "+slot:""}</button>)}
 {!!entry?.windows?.length&&<><p role="status">{entry.rooms.length?"Matching is on":"Waiting for a match"}. Stopping keeps existing chats. Leave a chat in Inbox.</p>
 <button className="ozh-ghost" disabled={act.isPending} onClick={()=>act.mutate("stop")}>Stop matching</button></>}
 <button className="ozh-ghost" onClick={close}>{entry?.windows?.length?"Done":"Keep saved only"}</button>
 <button className="ozh-ghost" disabled={act.isPending} onClick={()=>act.mutate("remove")}>Remove save</button>
 {act.isError&&<p role="alert">Could not update. Reopen to check your availability.</p>}
 </div></>
}
