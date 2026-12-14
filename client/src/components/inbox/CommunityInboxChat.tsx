import { useChatModeration } from "@/components/ChatModeration";
import {Bell, BellOff, ChevronLeft, LogOut} from "lucide-react";
import {useEffect,useState} from 'react';
import {useQuery,useMutation} from '@tanstack/react-query';
import {useAuth} from '@/context/AuthContext';
import {apiRequest,queryClient} from '@/lib/queryClient';
export default function CommunityInboxChat({slug,title,onBack}:{slug:string;title:string;onBack:()=>void}) {
 const {user}=useAuth(); const [body,setBody]=useState(''); const key=['community-chat',slug,user?.id];
 const [postAs,setPostAs]=useState<"mod"|"self">("mod");
 const url=`/api/communities/${encodeURIComponent(slug)}/chat`;
 const q=useQuery<any>({queryKey:key,enabled:!!user,queryFn:()=>apiRequest('GET',url).then(r=>r.json()),refetchInterval:8000,refetchOnMount:"always",retry:false});
 const mutation=useMutation({mutationFn:({method,path,data}:{method:string;path:string;data?:unknown})=>apiRequest(method,url+path,data),onSuccess:()=>{setBody('');void queryClient.invalidateQueries({queryKey:key});void queryClient.invalidateQueries({queryKey:['/api/chats/mine']});}});
 useEffect(()=>setBody(''),[slug,user?.id]);
 const last=q.isFetchedAfterMount?q.data?.messages?.at(-1)?.id:null;
 useEffect(()=>{if(user&&last&&!q.isError)void apiRequest('PUT',url+'/read',{lastReadId:last}).then(()=>Promise.all([
   queryClient.invalidateQueries({queryKey:['/api/chats/mine',user.id]}),
   queryClient.invalidateQueries({queryKey:['/api/card-notifications',user.id]}),
 ])).catch(()=>{});},[last,slug,user?.id,q.isError]);
 const desk=useChatModeration(url+'/moderation',!!user&&q.isFetchedAfterMount&&!q.isError&&q.data?.mode==='chat',q.data?.messages??[],q.refetch);
 if(!user)return <p>Sign in to view this chat.</p>;
 const chat=q.isFetchedAfterMount&&!q.isError?q.data:null;
 const muteLabel=chat?.muted?"Turn notifications on":"Mute notifications";
 const canSend=Boolean(body.trim())&&!mutation.isPending;
 return <section className="inbox-group-chat">
   <header className="inbox-group-chat__head">
     <button type="button" className="inbox-exp-icon-btn" aria-label="Back to inbox" onClick={onBack}><ChevronLeft size={18}/></button>
     <div className="inbox-group-chat__titles">
       <div className="inbox-group-chat__title-row"><span className="inbox-group-chat__title">{title}</span></div>
       <div className="inbox-group-chat__meta">{chat?.mode==="news"?"News feed":"Scenez chat"}</div>
     </div>
     {chat && <>
       <button type="button" className="inbox-exp-icon-btn" aria-label={muteLabel} title={muteLabel}
         disabled={mutation.isPending} onClick={()=>mutation.mutate({method:"PATCH",path:"/membership",data:{muted:!chat.muted}})}>
         {chat.muted?<Bell size={18}/>:<BellOff size={18}/>}
       </button>
       <button type="button" className="inbox-exp-icon-btn" aria-label="Leave chat" title="Leave chat"
         disabled={mutation.isPending} onClick={()=>mutation.mutateAsync({method:"DELETE",path:"/membership"}).then(onBack).catch(()=>{})}>
         <LogOut size={18}/>
       </button>
     </>}
   </header>
   {desk.panel}
   <div className="inbox-group-chat__messages">
     {q.isError?<p role="alert">This chat is no longer available. Follow the page and join its chat to continue.</p>
       :!chat?<p role="status">Loading…</p>
       :!chat.messages.length?<p className="inbox-group-chat__empty">No messages yet.</p>
       :chat.messages.map((m:any)=><article key={m.id} className={`inbox-group-chat__msg${m.isMine?" inbox-group-chat__msg--mine":""}`}>
         <div className={`inbox-group-chat__bubble inbox-exp-bubble inbox-exp-bubble--${m.isMine?"self":"other"}`}>
           {!m.isMine&&<strong className="inbox-group-chat__author">{m.displayName||m.username}</strong>}
           {m.isMine&&m.asMod&&<strong className="inbox-group-chat__author">You · as Mod</strong>}
           <p>{m.body}</p>{desk.messageAction(m.id)}
         </div>
       </article>)}
   </div>
   {/* Mods stay anonymous unless they choose otherwise (Dec 14). The line names who the room will see before sending. */}
   {chat?.canPost&&!desk.muted&&chat.canPostAsMod&&<p className="inbox-group-chat__host-hint" role="status">
     Posting as <strong>{postAs==="mod"?"Mod":(user.displayName||user.username)}</strong>{" · "}
     <button type="button" onClick={()=>setPostAs(postAs==="mod"?"self":"mod")}>{postAs==="mod"?"Post as you instead":"Post as Mod instead"}</button>
   </p>}
   {chat?.canPost&&!desk.muted?<form className="inbox-group-chat__composer inbox-exp-composer"
     onSubmit={e=>{e.preventDefault();if(canSend)mutation.mutate({method:"POST",path:"",data:{body,...(chat.canPostAsMod&&postAs==="mod"?{postAs:"mod"}:{})}});}}>
     <input className="inbox-exp-composer__input" aria-label="Message" placeholder="Write a message" maxLength={500}
       value={body} onChange={e=>setBody(e.target.value)}/>
     <button className={`inbox-exp-composer__send${canSend?" is-ready":""}`} disabled={!canSend}>Send</button>
   </form>:chat?.mode==="news"&&<p className="inbox-group-chat__host-hint">Updates from the page managers.</p>}
   {mutation.isError&&<p role="alert">Could not complete that action. Please try again.</p>}
 </section>;
}
