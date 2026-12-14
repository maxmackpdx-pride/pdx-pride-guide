import { useRef, useState } from "react";
import { confirmSheet } from "@/components/ConfirmSheet";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pin, Shield } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import "./ChatModeration.css";

type Snapshot = {
  limit: number;
  moderator: boolean;
  muted: boolean;
  cooldown: number | null;
  seats: {id:number; name:string; mine:boolean; votes:number; voted:boolean}[];
  restrictions: {id:number; name:string; action:string}[];
  pinned: {id:number; body:string} | null;
};
type Message = {
  id:number; body:string; isMine?:boolean; isAnonymous?:boolean;
  name?:string; displayName?:string | null; username?:string | null;
};
type Action = {action:string; seat?:number; message?:number; restriction?:number};

// Only the host room knows which messages the current viewer is allowed to see.
export function useChatModeration(endpoint:string, enabled:boolean, messages:Message[], refresh?:()=>unknown) {
  const {user} = useAuth();
  const key = ["chat-moderation",endpoint,user?.id];
  const query = useQuery<Snapshot>({
    queryKey:key, enabled:enabled && !!user, retry:false, gcTime:0, staleTime:0,
    refetchInterval:15_000,
    queryFn:()=>apiRequest("GET",endpoint).then(r=>r.json()),
  });
  const desk = useRef<HTMLDetailsElement>(null);
  const [selectedId, setSelectedId] = useState(0);
  const state = enabled && query.isFetchedAfterMount && !query.isError ? query.data : undefined;
  const panel = !enabled || !user ? null : state ?
    <ModeratorDesk key={endpoint+":"+user.id} endpoint={endpoint} state={state} messages={messages} refresh={refresh} desk={desk} chosen={selectedId} choose={setSelectedId} />
    : query.isError ? <div className="chat-desk"><button type="button" onClick={()=>void query.refetch()}>Retry moderator desk</button></div> : null;
  const messageAction = (id: number) => state?.moderator ? <button className="chat-desk__message-action" type="button" aria-label={"Moderate message " + id} onClick={()=>{
    setSelectedId(id);
    if (desk.current) {
      desk.current.open = true;
      desk.current.querySelector("select")?.focus();
    }
  }}>Moderate</button> : null;
  return {panel, muted:!!state?.muted, messageAction};
}

function ModeratorDesk({endpoint,state,messages,refresh,desk,chosen,choose}:{
  endpoint:string;state:Snapshot;messages:Message[];refresh?:()=>unknown;
  desk: React.RefObject<HTMLDetailsElement | null>; chosen: number; choose: (id:number)=>void;
}) {
  const {user} = useAuth();
  const client = useQueryClient();
  const [notice,setNotice] = useState("");
  const action = useMutation({
    mutationFn: async (body:Action) => (await apiRequest("POST",endpoint,body)).json() as Promise<Snapshot>,
    onMutate:()=>setNotice(""),
    onSuccess:(data,body)=>{
      client.setQueryData(["chat-moderation",endpoint,user?.id],data);
      if (body.action === "delete") choose(0);
      setNotice(body.action === "vote" ? "Vote recorded." : "Chat updated.");
      void refresh?.();
    },
    onError:()=>void client.invalidateQueries({queryKey:["chat-moderation",endpoint,user?.id]}),
  });
  const act = (body:Action, warning?:string) => {
    if (action.isPending) return;
    if (!warning) { action.mutate(body); return; }
    void confirmSheet({ kicker: "CHAT · MODERATOR", title: warning, confirmLabel: "Confirm", cancelLabel: "Cancel", destructive: true })
      .then(ok => { if (ok && !action.isPending) action.mutate(body); });
  };
  const selected = messages.find(m=>m.id===chosen);
  const free = state.limit - state.seats.length;
  const pinned = state.pinned;
  return <div className="chat-desk">
    {pinned && <details className="chat-desk__pin">
      <summary><Pin size={14} aria-hidden/> <span>Pinned · {pinned.body}</span></summary>
      <p>{pinned.body}</p>
    </details>}
    {state.muted && <p role="status">You can read this chat while muted.</p>}
    <details ref={desk}>
      <summary><Shield size={15} aria-hidden/> Moderator desk · {free} of {state.limit} open</summary>
      <fieldset disabled={action.isPending}>
        <legend className="sr-only">Chat moderators</legend>
        {!state.moderator && !state.muted && (state.cooldown ?
          <p>You can claim again on {new Date(state.cooldown).toLocaleString()}.</p> :
          free>0 && <button type="button" onClick={()=>act({action:"claim"})}>Claim a moderator spot</button>)}
        <p>First come, first seated. Post or moderate here each month to keep your spot. Four members voting within 36 hours remove a moderator. A lapse or impeachment means 30 days before claiming again.</p>
        {state.seats.map((s,i)=><div className="chat-desk__row" key={s.id}>
          <strong>{i+1}. {s.name} · {s.votes}/4</strong>
          {!s.mine && <button type="button" disabled={s.voted} onClick={()=>act({action:"vote",seat:s.id},"Vote to remove "+s.name+" as a moderator of this chat?")}>{s.voted?"Voted":"Impeach"}</button>}
        </div>)}
        {state.moderator && <>
          <p>Actions apply only to this chat.</p>
          {pinned && <button type="button" onClick={()=>act({action:"unpin",message:pinned.id})}>Unpin message</button>}
          {!!messages.length && <label>Manage a message
            <select value={selected?.id || ""} onChange={e=>{choose(Number(e.target.value));setNotice("");}}>
              <option value="">Choose a message</option>
              {[...messages].reverse().map(m=><option key={m.id} value={m.id}>
                {m.isMine ? "You" : m.isAnonymous ? "Anonymous" : m.name || m.displayName || m.username || "Member"} · {m.body.slice(0,58)}
              </option>)}
            </select>
          </label>}
          {selected && <>
            <p>{selected.body}</p>
            <div className="chat-desk__row">
              <button type="button" onClick={()=>act({action:"pin",message:selected.id})}>Pin</button>
              <button type="button" onClick={()=>act({action:"delete",message:selected.id},"Delete this message from this chat?")}>Delete</button>
              {!selected.isMine && <>
                <button type="button" onClick={()=>act({action:"mute",message:selected.id},"Stop this sender from posting in this chat?")}>Mute</button>
                <button type="button" onClick={()=>act({action:"remove",message:selected.id},"Remove this sender from this chat?")}>Remove</button>
              </>}
            </div>
          </>}
          {state.restrictions.map(r=><div className="chat-desk__row" key={r.id}>
            <span>{r.name} · {r.action==="mute"?"Muted":"Removed"}</span>
            <button type="button" onClick={()=>act({action:"restore",restriction:r.id})}>{r.action==="mute"?"Unmute":"Restore access"}</button>
          </div>)}
        </>}
        {action.isError && <p role="alert">{parseApiError(action.error,"Couldn’t update this chat.")}</p>}
        {notice && <p role="status">{notice}</p>}
      </fieldset>
    </details>
  </div>;
}
