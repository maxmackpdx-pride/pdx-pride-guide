import { useId, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { pushCopyIssue, type PushAudience, type PushTier } from "@shared/hostPushPolicy";

interface Audience { key: PushAudience; remaining: number | null; limit: number | null; windowDays: number; reachable: number }
type Preview = {allowed:false} | {allowed:true;configured:boolean;tier:PushTier;audiences:Audience[]};
type Receipt = {id:number;devices:number;sent:number;queued:number;sending:number;unconfirmed:number;failed:number;skipped:number};
type EventOption = {id:number;title:string};

export default function PushComposer({events = [], selectedEvent, focused=false}: {events?:EventOption[];selectedEvent?:EventOption;focused?:boolean}) {
  const {user} = useAuth();
  const qc = useQueryClient();
  const prefix = useId();
  const [target,setTarget] = useState<number | null>(null);
  const eventId = selectedEvent?.id || target || events[0]?.id || null;
  const [audience,setAudience] = useState<PushAudience>(selectedEvent ? "rsvps" : "followers");
  const [title,setTitle] = useState("");
  const [body,setBody] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [receiptId,setReceiptId] = useState<number | null>(null);
  const request = useRef({payload:"",key:""});
  const [open,setOpen] = useState(focused);
  const [review,setReview] = useState<string | null>(null);
  const query = useQuery({
    queryKey:["/api/hub/push",user?.id,eventId],enabled:!!user,
    queryFn:() => apiRequest("GET","/api/hub/push" + (eventId ? `?eventId=${eventId}` : "")).then(r => r.json() as Promise<Preview>),
  });
  const receipt = useQuery({
    queryKey:["/api/hub/push/receipt",user?.id,receiptId],enabled:!!receiptId,
    queryFn:() => apiRequest("GET",`/api/hub/push/${receiptId}/receipt`).then(r => r.json() as Promise<Receipt>),
    refetchInterval:q => (q.state.data?.queued || q.state.data?.sending) ? 2000 : false,
  });
  const preview = query.data;
  if (query.isPending && focused) return <p role="status">Checking your audience…</p>;
  if (!preview?.allowed) return focused ? <p role="alert">Push is unavailable for this audience.</p> : null;
  const selected = preview.audiences.find(a => a.key === audience);
  const options = preview.audiences.filter(a => a.key !== "rsvps" || eventId);
  const copyIssue = pushCopyIssue(title,body);
  const canPreview = !!selected && !!title.trim() && !!body.trim() && !copyIssue && !busy;
  const canSend = canPreview && selected.remaining !== 0 && selected.reachable > 0 && preview.configured;
  const audienceName = (key: PushAudience) => key === "rsvps" ? "Event RSVPs" : key === "followers" ? "Followers" : "Everyone";
  const signature = JSON.stringify([audience,eventId,title,body,selected?.reachable]);
  const reviewing = review === signature;
  async function send() {
    if (!canSend || !reviewing) return;
    const message = {audience,eventId:audience==="rsvps" || selectedEvent ? eventId : null,title:title.trim(),body:body.trim()};
    const payload=JSON.stringify(message);
    if (request.current.payload!==payload) request.current={payload,key:crypto.randomUUID()};
    setBusy(true);setError("");
    await apiRequest("POST","/api/hub/push",{...message,requestKey:request.current.key}).then(async response => {
      const result = await response.json() as Receipt;
      qc.setQueryData(["/api/hub/push/receipt",user?.id,result.id],result);
      setReceiptId(result.id); setReview(null); setTitle(""); setBody(""); request.current={payload:"",key:""};
      await qc.invalidateQueries({queryKey:["/api/hub/push"]});
    }).catch(e => setError(parseApiError(e,"Could not send this push")))
      .finally(() => setBusy(false));
  }
  return <section className="zl-section zl-push" aria-label="Push notification">
    {!focused && <button type="button" className="zl-disclosure" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span>Push notification</span><span aria-hidden="true">{open ? "−" : "+"}</span>
    </button>}
    {open && <form onSubmit={e => {e.preventDefault();if (canPreview && !reviewing) setReview(signature);}}>
      {reviewing ? <p className="zl-label">{audienceName(audience)}
        {audience==="rsvps" && " · " + (selectedEvent?.title || events.find(event => event.id === eventId)?.title)}
      </p> : <>
        <label className="zl-label">Audience
          <select className="zl-select" value={audience} onChange={e => {setAudience(e.target.value as PushAudience);setReview(null);setError("");}}>
            {options.map(a => <option key={a.key} value={a.key}>{audienceName(a.key)}</option>)}
          </select>
        </label>
        {audience==="rsvps" && !selectedEvent && !!events.length && <label className="zl-label">Event
          <select className="zl-select" value={eventId || ""} onChange={e => {setTarget(Number(e.target.value));setReview(null);}}>
            {events.map(event => <option value={event.id} key={event.id}>{event.title}</option>)}
          </select></label>}
      </>}
      {selected && <p className="zl-note" role="status">{selected.reachable} subscribed {selected.reachable===1 ? "person" : "people"} · {selected.remaining===null ? "Unlimited sends" :
        `${selected.remaining} of ${selected.limit} sends left per ${selected.windowDays===1 ? "day" : selected.windowDays+" days"}`}</p>}
      {reviewing ? <div className="zl-lock-preview" aria-label="Lock screen preview">
        <span>Lock screen preview · Zaylist</span><strong>{title.trim()}</strong><p>{body.trim()}</p>
      </div> : <>
        <label className="zl-label" htmlFor={prefix+"title"}>
          <span>Title <small className="zl-charcount">{title.length}/40</small></span>
          <input id={prefix+"title"} className="zl-input" maxLength={40} value={title} onChange={e=>{setTitle(e.target.value);setReview(null);}} required />
        </label>
        <label className="zl-label" htmlFor={prefix+"body"}>
          <span>Message <small className="zl-charcount">{body.length}/110</small></span>
          <textarea id={prefix+"body"} className="zl-textarea" maxLength={110} value={body} onChange={e=>{setBody(e.target.value);setReview(null);}} required />
        </label>
      </>}
      {copyIssue && <p className="zl-error" role="status">{copyIssue}</p>}
      {!preview.configured && <p className="zl-note">Device push is unavailable.</p>}
      {error && <p className="zl-error" role="alert">{error}</p>}
      {reviewing ? <div className="zl-row">
        <button type="button" className="zl-btn" disabled={busy} onClick={()=>{setReview(null);setError("");}}>Edit</button>
        <button type="button" className="zl-btn zl-btn--primary" disabled={!canSend} onClick={()=>void send()}>{busy ? "Sending…" : "Confirm and send"}</button>
      </div> : <button type="submit" className="zl-btn zl-btn--primary" disabled={!canPreview}>Preview push</button>}
    </form>}
    {receipt.data && <p className="zl-note" role="status">Push service accepted {receipt.data.sent} of {receipt.data.devices} device requests{receipt.data.queued ? ` · ${receipt.data.queued} queued` : ""}{receipt.data.sending ? ` · ${receipt.data.sending} sending` : ""}{receipt.data.unconfirmed ? ` · ${receipt.data.unconfirmed} unconfirmed` : ""}{receipt.data.failed ? ` · ${receipt.data.failed} failed` : ""}{receipt.data.skipped ? ` · ${receipt.data.skipped} no longer eligible` : ""}.</p>}
  </section>;
}

export function PushMemberships() {
  const [username,setUsername] = useState("");
  const [tier,setTier] = useState("standard");
  const [note,setNote] = useState("");
  const [busy,setBusy] = useState(false);
  return <details className="zl-access"><summary>Sender access</summary>
    <form onSubmit={async e => {
      e.preventDefault();setBusy(true);setNote("");
      await apiRequest("PUT","/api/hub/push/access",{username,tier}).then(async res => {
        const saved=await res.json() as {username:string;tier:PushTier|null};
        setNote(`@${saved.username} · ${saved.tier || "no"} sender access`);setUsername("");
      }).catch(e => setNote(parseApiError(e,"Could not update access")))
        .finally(() => setBusy(false));
    }}>
      <label className="zl-label">Account username<input className="zl-input" value={username} onChange={e=>setUsername(e.target.value)} required/></label>
      <label className="zl-label">Sender access<select className="zl-select" value={tier} onChange={e=>setTier(e.target.value)}>
        <option value="standard">Standard</option><option value="paid">Paid member</option><option value="off">Remove membership grant</option>
      </select></label>
      <button className="zl-btn" type="submit" disabled={busy || !username.trim()}>Save access</button>
      {note && <p className="zl-note" role="status">{note}</p>}
    </form></details>;
}
