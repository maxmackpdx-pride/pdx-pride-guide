import { useChatModeration } from "@/components/ChatModeration";
import { useEffect, useRef, useState } from "react";
import { Radio } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest, parseApiError } from "@/lib/queryClient";

const path = "/api/maps/v1/zaydark/city-chat";
type Post = {
  id:number; body:string; name:string; replies?:number; parentId:number|null;
  state:"live"|"scheduled"|"cancelled"; publishAt:number; expiresAt:number|null;
};
const time = (value:number) => new Date(value).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
function localInput(value:number) {
  const date = new Date(value);
  return new Date(value-date.getTimezoneOffset()*60_000).toISOString().slice(0,16);
}

export default function CityChat({userId,alias}:{userId:number;alias:string}) {
  const cache = useQueryClient();
  const [posts,setPosts] = useState<Post[]|null>(null);
  const [thread,setThread] = useState<number|null>(null);
  const [offline,setOffline] = useState(false);
  const [attempt,retry] = useState(0);
  const [editor,edit] = useState<Post|"new"|null>(null);
  const [body,setBody] = useState("");
  const [publish,setPublish] = useState("");
  const [expiry,setExpiry] = useState("");
  const [notice,setNotice] = useState("");
  const key = useRef("");
  const existing = editor && editor!=="new" ? editor : null;
  function compose(post:Post|"new"|null) {
    const selected = post && post!=="new" ? post : null;
    edit(post);
    setBody(selected?.body ?? "");
    setPublish(selected ? localInput(selected.publishAt) : "");
    setExpiry(selected?.expiresAt ? localInput(selected.expiresAt) : "");
    setNotice("");
    key.current="";
  }
  function navigate(id:number|null) {
    setPosts(null);
    setThread(id);
    compose(null);
    send.reset();
  }
  useEffect(()=>{
    const stream = new EventSource(path+(thread ? "?thread="+thread : ""));
    let stopped=false;
    const stop=()=>{stopped=true;stream.close();};
    const lost=()=>{setPosts(null);setOffline(true);};
    const closed=()=>{
      if (stopped) return;
      lost();
      stop();
      void cache.invalidateQueries({queryKey:["/api/maps/v1/zaydark/entry",userId]});
    };
    stream.onmessage=e=>{
      if (stopped) return;
      try {
        const rows = JSON.parse(e.data);
        if (!Array.isArray(rows)) return closed();
        setPosts(rows);
        setOffline(false);
      } catch { closed(); }
    };
    stream.onerror=()=>{if (!stopped) stream.readyState===EventSource.CLOSED ? closed() : lost();};
    stream.addEventListener("closed",closed);
    return stop;
  },[userId,thread,attempt,cache]);

  const send = useMutation({
    mutationFn:async (change?:{id:number;action:"cancel"|"restore"})=>{
      if (change) return apiRequest("PATCH",path+"/"+change.id,{action:change.action});
      const data = {body:body.trim(), publishAt:publish ? Date.parse(publish) : null, expiresAt:expiry ? Date.parse(expiry) : null};
      if (existing) return apiRequest("PATCH",path+"/"+existing.id,{...data,action:"edit"});
      key.current ||= crypto.randomUUID();
      return apiRequest("POST",path,{...data,parentId:thread,requestId:key.current});
    },
    onSuccess:(_,change)=>{
      const status = change ? change.action==="cancel" ? "Schedule cancelled." : "Schedule restored."
        : existing ? "Schedule updated." : publish ? "Post scheduled." : thread ? "Reply posted." : "Posted.";
      compose(null);
      setNotice(status);
      retry(v=>v+1);
    },
    onError:error=>{
      if (/^(401|403):/.test(error.message)) void cache.invalidateQueries({queryKey:["/api/maps/v1/zaydark/entry",userId]});
    },
  });
  const desk = useChatModeration(path+"/moderation",!!posts,posts?.filter(row=>row.state==="live")??[],()=>retry(v=>v+1));
  const durationError = publish && (Date.parse(publish)<=Date.now() || Date.parse(publish)>Date.now()+86_400_000)
    ? "Choose a time within the next 24 hours."
    : expiry && Date.parse(expiry)<=(publish ? Date.parse(publish) : Date.now()) ? "Expiry must be after publication." : "";
  const canSend = !!body.trim() && !send.isPending && !desk.muted && !durationError && !!posts && (!existing || !!publish);
  const composer = <form className="zd-entry" onSubmit={e=>{e.preventDefault();if (canSend) send.mutate(undefined);}}
    onChange={()=>{key.current="";if (send.isError) send.reset();}}>
    <label>{thread ? "Reply" : existing ? "Edit post" : "New post"}
      <textarea maxLength={500} rows={3} value={body} required disabled={send.isPending}
        placeholder={thread ? "Add to the conversation" : "What’s happening in Portland?"}
        onChange={e=>setBody(e.currentTarget.value)}/>
    </label>
    {!thread && <>
      <label>Go live{!existing && " · leave blank to post now"}
        <input type="datetime-local" required={!!existing} value={publish} max={localInput(Date.now()+86_400_000)}
          onChange={e=>setPublish(e.currentTarget.value)}/>
      </label>
      <small>Schedule up to 24 hours ahead. Times use your device’s time zone.</small>
      <label>Expires · optional
        <input type="datetime-local" value={expiry} onChange={e=>setExpiry(e.currentTarget.value)}/>
      </label>
      {durationError && <p role="alert">{durationError}</p>}
    </>}
    <div className="zd-tools">
      {!thread && <button type="button" className="zd-button" disabled={send.isPending} onClick={()=>{compose(null);send.reset();}}>Back</button>}
      <button className="zd-button zd-primary" disabled={!canSend}>{send.isPending ? "Saving…" : thread ? "Post reply"
        : existing ? "Save changes" : publish ? "Schedule post" : "Post now"}</button>
    </div>
  </form>;

  return <section className="zd-forum" aria-label="City Chat">
    <h2><Radio aria-hidden/>City Chat</h2>
    <p>Posting as <strong>{alias}</strong></p>
    {thread && <button type="button" className="zd-button" disabled={send.isPending} onClick={()=>navigate(null)}>All posts</button>}
    {desk.panel}
    {send.isError && <p role="alert">{parseApiError(send.error,"Couldn’t save your post. Try again.")}</p>}
    {notice && <p role="status">{notice}</p>}
    {offline ? <div role="alert">City Chat disconnected. <button type="button" className="zd-button" onClick={()=>retry(v=>v+1)}>Retry</button></div>
      : !posts ? <p role="status">Opening City Chat…</p>
      : thread && !posts.length ? <p>This post is no longer available.</p> : <>
        {!desk.muted && !thread && (editor ? composer : <button type="button" className="zd-button zd-primary"
          onClick={()=>{compose("new");send.reset();}}>New post</button>)}
        {!editor && !posts.length && <p>No posts yet. Start the conversation.</p>}
        {!editor && posts.map(post=><article key={post.id} className={post.parentId ? "zd-reply" : undefined}>
          <strong>{post.name}</strong>
          <small>{post.state==="live" ? "Posted" : post.state==="scheduled" ? "Scheduled · Only you" : "Cancelled · Only you"}
            {" · "}{time(post.publishAt)}{post.expiresAt && " · Expires "+time(post.expiresAt)}</small>
          <p>{post.body}</p>
          {post.state==="live" ? <div className="zd-tools">
            {!thread && <button type="button" className="zd-button" onClick={()=>navigate(post.id)}>
              {post.replies ? post.replies+(post.replies===1?" reply":" replies") : "Reply"}
            </button>}
            {desk.messageAction(post.id)}
          </div> : <div className="zd-tools">
            {post.state==="scheduled" && <button type="button" className="zd-button" disabled={desk.muted || send.isPending}
              onClick={()=>{compose(post);send.reset();}}>Edit schedule</button>}
            <button type="button" className="zd-button" disabled={send.isPending || (desk.muted && post.state==="cancelled")}
              onClick={()=>send.mutate({id:post.id,action:post.state==="scheduled"?"cancel":"restore"})}>
              {post.state==="scheduled" ? "Cancel post" : "Restore"}
            </button>
          </div>}
        </article>)}
        {thread && !desk.muted && composer}
      </>}
  </section>;
}
