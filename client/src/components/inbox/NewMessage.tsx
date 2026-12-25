import { useRef, useState } from "react";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { clearSentDraft, draftKey, loadDraft, saveDraft, type MailDraft } from "./messageDrafts";

function useMailDraft(key: string) {
  const [draft, setDraft] = useState<MailDraft>(()=>loadDraft(key) ??
    {body:"",handle:"",requestId:crypto.randomUUID()});
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const sending = useRef(false);

  function update(change: Partial<Pick<MailDraft,"body"|"handle">>) {
    if (sending.current) return;
    const next = { ...draft, ...change, attempted:false, requestId:crypto.randomUUID() };
    setDraft(next);
    setError(saveDraft(key,next) ? "" : "This tab can’t save drafts. Keep your message open.");
  }

  async function deliver(send:(draft:MailDraft)=>Promise<void>) {
    if (sending.current || !draft.body.trim()) return false;
    sending.current = true;
    setBusy(true);
    setError("");
    const next = { ...draft, attempted:true };
    setDraft(next);
    saveDraft(key,next);
    try {
      await send(next);
      clearSentDraft(key,next.requestId);
      setDraft({body:"",handle:"",requestId:crypto.randomUUID()});
      return true;
    } catch (err) {
      const rejected = err instanceof Error && /^4\d\d:/.test(err.message);
      setError(rejected ? parseApiError(err, "Couldn’t send your message.")
        : "Delivery wasn’t confirmed. Retry to check and send once.");
      return false;
    } finally {
      sending.current=false;
      setBusy(false);
    }
  }
  return { draft, busy, error, update, deliver };
}

export function NewMessage({viewer,id,cancel,sent}:{
  viewer:number;id:string;cancel:()=>void;sent:()=>void;
}) {
  const { draft, busy, error, update, deliver } = useMailDraft(draftKey(viewer,"new",id));
  const peer = draft.handle.trim().replace(/^@/,"");
  return <form className="wi-compose" onSubmit={async event=>{
    event.preventDefault();
    if (!peer) return;
    const form = event.currentTarget;
    const ok = await deliver(async ({body,requestId})=>{
      await apiRequest("POST","/api/users/"+encodeURIComponent(peer)+"/message",{body:body.trim(),requestId});
    });
    if(ok && form.isConnected) sent();
  }}>
    <button type="button" onClick={cancel} disabled={busy}>Back to conversations</button>
    <h3>New message</h3>
    <label>Member handle<input required placeholder="@handle" autoCapitalize="none" autoComplete="off"
      autoCorrect="off" spellCheck={false} value={draft.handle} disabled={busy}
      onChange={e=>update({handle:e.target.value})}/></label>
    <label>Message<textarea required rows={4} maxLength={2000} value={draft.body}
      disabled={busy} onChange={e=>update({body:e.target.value})}/></label>
    {error && <p role="alert">{error}</p>}
    <button type="submit" disabled={busy || !peer || !draft.body.trim()}>
      {busy ? "Sending…" : draft.attempted ? "Retry send" : "Send message"}
    </button>
  </form>;
}

export function ReplyComposer({viewer,threadId,send}:{
  viewer:number;threadId:string;send:(id:string,body:string,requestId:string)=>Promise<void>;
}) {
  const {draft,busy,error,update,deliver}=useMailDraft(draftKey(viewer,"thread",threadId));
  const ready = !busy && !!draft.body.trim();
  const sendDraft = ()=>void deliver(({body,requestId})=>send(threadId,body.trim(),requestId));
  return <>
    {error && <p role="alert" className="wi-send-error">{error}</p>}
    <div className="inbox-exp-composer">
      <textarea className="inbox-exp-composer__input" rows={2} value={draft.body} disabled={busy}
        onChange={e=>update({body:e.target.value})} placeholder="Write a reply" aria-label="Write a reply"
        onKeyDown={e=>{
          if (e.key==="Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (ready) sendDraft();
          }
        }} />
      <button type="button" className={"inbox-exp-composer__send" + (ready ? " is-ready" : "")}
        onClick={sendDraft} disabled={!ready}>{busy ? "Sending…" : draft.attempted ? "Retry send" : "Send"}</button>
    </div>
  </>;
}
