import "./MemberGroupChat.css";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { confirmSheet } from "@/components/ConfirmSheet";
import { Bell, BellOff, ChevronLeft, Flag, LogOut, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { groupsPath, historyLabel, smallGroupLimit, type GroupConversation, type GroupWorld } from "@shared/memberGroups";
import { useChatModeration } from "@/components/ChatModeration";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";

type Change =
  | { path:"messages"; body:string; requestId:string }
  | { path:"report"; message:number }
  | { path:"membership"; muted:boolean }
  | { path:"exit"; action:"delete"|"step-down"|"leave" };

export default function MemberGroupChat({world,id,onBack}:{world:GroupWorld;id:string;onBack:()=>void}) {
  const {user} = useAuth();
  const path = groupsPath(world)+"/"+encodeURIComponent(id);
  const cache = useQueryClient();
  const list = useRef<HTMLDivElement>(null);
  const [body,setBody] = useState("");
  const [notice,setNotice] = useState("");
  const query = useQuery<GroupConversation>({
    queryKey:[path,user?.id], enabled:!!user, refetchInterval:8_000, refetchOnMount:"always",
    gcTime:0, retry:false, queryFn:()=>apiRequest("GET",path).then(r=>r.json()),
  });
  const chat = user && query.isFetchedAfterMount && !query.isError ? query.data : null;
  const desk = useChatModeration(path+"/moderation",!!chat,chat?.messages??[],query.refetch);
  const last = chat?.messages.at(-1);
  useEffect(()=>{
    const parent = list.current;
    if (!user || !parent || !last) return;
    if (last.isMine || parent.scrollTop+parent.clientHeight > parent.scrollHeight-140 || parent.dataset.initial!=="yes") {
      parent.scrollTop = parent.scrollHeight;
      parent.dataset.initial = "yes";
    }
    void apiRequest("PUT",path+"/read",{lastReadId:last.id})
      .then(()=>cache.invalidateQueries({queryKey:["/api/chats/mine",user.id]})).catch(()=>{});
  },[last?.id,path,user?.id,cache]);
  const action = useMutation({
    mutationFn: ({path:verb,...data}:Change) => apiRequest(verb==="membership"?"PATCH":"POST",path+"/"+verb,data),
    onMutate:()=>setNotice(""),
    onSuccess:(_,change)=>{
      if (change.path==="messages") setBody("");
      if (change.path==="report") setNotice("Sent for review.");
      void cache.invalidateQueries({queryKey:["/api/chats/mine"]});
      if (change.path==="exit") {
        void cache.invalidateQueries({queryKey:[groupsPath("scenez")]});
        void cache.invalidateQueries({queryKey:[groupsPath("zaydark")]});
        onBack();
      } else void query.refetch();
    },
    onError:()=>void query.refetch(),
  });

  const canDelete = !!chat?.founder && chat.members<=smallGroupLimit;
  const label = canDelete ? "Delete group" : chat?.founder ? "Step down and leave" : "Leave group";
  const muteLabel = chat?.muted ? "Turn notifications on" : "Mute notifications";
  const canSend = body.trim() && !action.isPending && !desk.muted;
  const exit = () => {
    if (!chat || action.isPending) return;
    const question = canDelete ? "Delete this chat and its messages for everyone? Your monthly slot returns, but the creation still counts toward this year’s three." :
      chat.founder ? "More than 15 members. Step down and leave? The group stays open and any moderator spot you hold becomes available." :
        "Leave this group?";
    const exitAction = canDelete?"delete":chat.founder?"step-down":"leave";
    void confirmSheet({ kicker: "INBOX · GROUP CHAT", title: canDelete ? "Delete this chat?" : chat.founder ? "Step down and leave?" : "Leave this group?",
      body: canDelete || chat.founder ? question : undefined, confirmLabel: canDelete ? "Delete" : chat.founder ? "Step down" : "Leave", cancelLabel: "Stay", destructive: true })
      .then(ok => { if (ok) action.mutate({path:"exit",action:exitAction}); });
  };

  return <section className="inbox-group-chat" aria-label="Member group chat">
    <header className="inbox-group-chat__head">
      <button type="button" className="inbox-exp-icon-btn" aria-label="Back to inbox" onClick={onBack}><ChevronLeft size={18}/></button>
      <div className="inbox-group-chat__titles">
        <div className="inbox-group-chat__title-row"><span className="inbox-group-chat__title">{chat?.title||"Group chat"}</span></div>
        {chat && <small>{chat.members} {chat.members===1?"member":"members"}{chat.founder?" · Founder":""}</small>}
      </div>
      {chat && <>
        <button type="button" className="inbox-exp-icon-btn" aria-label={muteLabel} title={muteLabel} disabled={action.isPending}
          onClick={()=>action.mutate({path:"membership",muted:!chat.muted})}>{chat.muted?<BellOff size={18}/>:<Bell size={18}/>}</button>
        <button className="inbox-exp-icon-btn" type="button" aria-label={label} title={label} disabled={action.isPending}
          onClick={exit}>{canDelete?<Trash2 size={18}/>:<LogOut size={18}/>}</button>
      </>}
    </header>
    {chat && <div className="inbox-group-chat__policy">
      {historyLabel(chat.history)} {world==="zaydark" && <>Posting as <strong>{chat.alias}</strong>.</>}
    </div>}
    {desk.panel}
    <div className="inbox-group-chat__messages" ref={list}>
      {query.isError ? <p role="alert">This chat is unavailable. <button type="button" onClick={()=>void query.refetch()}>Retry</button></p>
        : !chat ? <p role="status">Opening chat…</p>
        : chat.messages.length===0 ? <p className="inbox-group-chat__empty">No messages yet. Say hello.</p>
        : chat.messages.map(message=><article key={message.id}
          className={"inbox-group-chat__msg"+(message.isMine?" inbox-group-chat__msg--mine":"")}>
          <div className={"inbox-group-chat__bubble inbox-exp-bubble inbox-exp-bubble--"+(message.isMine?"self":"other")}>
            {!message.isMine && <strong className="inbox-group-chat__author">{message.displayName}</strong>}
            <p>{message.body}</p>{desk.messageAction(message.id)}
          </div>
          {!message.isMine && <button type="button" className="inbox-exp-icon-btn" aria-label={"Report message from "+message.displayName}
            disabled={action.isPending} onClick={()=>{
              void confirmSheet({ kicker: "INBOX · REPORT", title: "Report this message?", body: "This sends it to the site team for review.", confirmLabel: "Report", cancelLabel: "Cancel" })
                .then(ok => { if (ok) action.mutate({path:"report",message:message.id}); });
            }}><Flag size={16}/></button>}
        </article>)}
    </div>
    {action.isError && <p role="alert">{parseApiError(action.error,"Couldn’t update this chat.")}</p>}
    {notice && <p role="status">{notice}</p>}
    {chat && !desk.muted && <form className="inbox-group-chat__composer inbox-exp-composer" onSubmit={e=>{
      e.preventDefault();
      if (canSend) action.mutate({path:"messages",body,requestId:crypto.randomUUID()});
    }}>
      <input aria-label="Message" className="inbox-exp-composer__input" placeholder="Write a message" maxLength={500}
        value={body} disabled={action.isPending} onChange={e=>setBody(e.target.value)}/>
      <button className={"inbox-exp-composer__send"+(canSend?" is-ready":"")} disabled={!canSend}>Send</button>
    </form>}
  </section>;
}
