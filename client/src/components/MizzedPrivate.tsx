import { useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, LockKeyhole } from "lucide-react";
import { Link } from "wouter";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { presentationFor } from "./placez/presentation";
import { recoveredPresentation } from "./placez/recoveredPresentation";
import { publicStorefront } from "./placez/discoveryListing";
import type { PlacePresentation } from "./placez/placezAdapter";
import "./MizzedPrivate.css";

const places: Record<number, PlacePresentation> = { ...presentationFor(), ...recoveredPresentation };
const endpoint = "/api/missed-connections";

// Only approved public Placez artwork is eligible. Post images, profiles and
// unverified location hints never supply a venue photo.
export function MizzedVenue({ id, name }: { id?: number | null; name?: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!id || !name || failed) return null;
  const storefront = publicStorefront(id, name);
  const image = places[id]?.heroUrl ?? (storefront ? "/placez-photos/" + storefront + ".webp" : null);
  return image && <img className="mz-venue" alt="" loading="lazy" decoding="async" src={image}
    onError={() => setFailed(true)} />;
}

type Draft = { body: string; requestId: string };
type Reply = { threadId: string; body: string; createdAt: string; isRead: boolean };
type Props = {
  postId: number;
  viewer: number;
  title: string;
  body: string;
  status: string;
  placeName?: string | null;
  placeId?: number | null;
  mine?: boolean;
  back: () => void;
};

function readDraft(key: string): Draft {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key) || "null");
    if (typeof draft?.body === "string" && draft.body.length <= 500 && typeof draft.requestId === "string")
      return draft;
  } catch { /* An unavailable store still permits an in-memory reply. */ }
  return { body: "", requestId: crypto.randomUUID() };
}

function saveDraft(key: string, draft: Draft) {
  try {
    if (draft.body.trim()) sessionStorage.setItem(key, JSON.stringify(draft));
    else sessionStorage.removeItem(key);
    return true;
  } catch { return false; }
}

function messagePath(thread: string) {
  return "/inbox?thread=" + encodeURIComponent(thread);
}

function Replies({ postId, viewer, title, body, status, back }: Props) {
  const url = endpoint + "/" + postId + "/replies";
  const replies = useQuery({
    queryKey: [url, viewer],
    queryFn: async () => (await apiRequest("GET", url)).json() as Promise<Reply[]>,
    gcTime: 0, staleTime: 0, retry: 1, refetchInterval: 30_000,
  });
  return <section data-mizzed="MZ1" className="mz-private" aria-label="Private replies">
    <div className="mz-kicker">Mizzed / Your post</div>
    <h2>Private replies</h2>
    <p>{title} {status === "ACTIVE" ? "is still on the board." : "is no longer active."} Only you can see the replies to your post.</p>
    {replies.isPending ? <p role="status">Loading private replies…</p>
      : replies.isError ? <div role="alert" className="mz-card">
        <p>Private replies are unavailable. Your place is saved.</p>
        <button type="button" className="mz-action" onClick={() => void replies.refetch()}>Try again</button>
      </div>
      : !replies.data.length ? <p role="status">No private replies yet.</p>
      : replies.data.map((reply, i) => <Link className="mz-card mz-message" key={reply.threadId}
          href={messagePath(reply.threadId)} state={{fromDrawer:true}}>
        <strong>{replies.data.length === 1 ? "One reply" : "Reply " + (i + 1)}
          {!reply.isRead && <span className="mz-kicker">New</span>}<ChevronRight aria-hidden size={18}/></strong>
        <p>{reply.body}</p>
      </Link>)}
    <div className="mz-card"><strong>Original post</strong><p>{body}</p></div>
    <button type="button" className="mz-action mz-primary" onClick={back}>Back to Mizzed</button>
  </section>;
}

function PrivateReply({ postId, viewer, title, body, placeId, placeName, back }: Props) {
  const client = useQueryClient();
  const key = "zaylist.mizzed.draft." + viewer + "." + postId;
  const [draft, setDraft] = useState(() => readDraft(key));
  const [saveError, setSaveError] = useState(false);
  const receipt = useRef<HTMLHeadingElement>(null);
  const poster = placeName?.trim() ? placeName.trim() + " poster" : "the original poster";
  const send = useMutation({
    gcTime: 0,
    mutationFn: async (input: Draft) => {
      const response = await apiRequest("POST", endpoint + "/" + postId + "/reply", input);
      return response.json() as Promise<Reply>;
    },
    onSuccess: (_, input) => {
      // A delayed acknowledgement must never remove a newer draft.
      if (readDraft(key).requestId === input.requestId) saveDraft(key, { ...input, body: "" });
      for (const path of ["/api/messages/unread-count", "/api/messages/sent", "/api/messages/inbox"])
        void client.invalidateQueries({ queryKey: [path] });
    },
  });
  useLayoutEffect(() => {
    if (send.isSuccess) receipt.current?.focus();
  }, [send.isSuccess]);
  function saveAndBack() {
    if (saveDraft(key, draft)) back();
    else setSaveError(true);
  }
  if (send.isSuccess) return <section className="mz-private" data-mizzed="R2">
    <div className="mz-kicker">Mizzed / Private message</div>
    <h2 ref={receipt} tabIndex={-1}>Reply sent</h2>
    <div className="mz-card">
      <strong>{title}</strong>
      <p>To {poster}</p>
      <p className="mz-sent">{send.data.body}</p>
    </div>
    <p>Only the author of this Mizzed post can see your reply.</p>
    <Link className="mz-action mz-primary" href={messagePath(send.data.threadId)}
      state={{fromDrawer:true}}>Open messages</Link>
    <button type="button" className="mz-action" onClick={back}>Back to Mizzed</button>
  </section>;
  return <form className="mz-private" data-mizzed="U79" onSubmit={e => {
    e.preventDefault();
    if (!draft.body.trim() || send.isPending) return;
    saveDraft(key, draft);
    send.mutate({ ...draft, body: draft.body.trim() });
  }}>
    <div className="mz-heading">
      <button type="button" aria-label="Back to Mizzed" disabled={send.isPending} onClick={saveAndBack}><ChevronLeft aria-hidden /></button>
      <div><div className="mz-kicker">Mizzed / Private draft</div><h2>{title}</h2></div>
    </div>
    <MizzedVenue id={placeId} name={placeName}/>
    <p>{body}</p>
    <label className="mz-card">
      <span className="mz-kicker">Your reply</span>
      <textarea aria-label="Private reply" placeholder="What do you remember about that moment?"
        value={draft.body} maxLength={500} rows={3} required disabled={send.isPending}
        onChange={e => {
          const updated = { body: e.target.value, requestId: crypto.randomUUID() };
          setDraft(updated);
          setSaveError(false);
          saveDraft(key, updated);
          if (send.isError) send.reset();
        }} />
      <span className="mz-note"><LockKeyhole aria-hidden size={16}/>Only {poster} sees your reply.</span>
    </label>
    {saveError && <p role="alert">This browser couldn’t save your draft. Your reply is still here.</p>}
    {send.isError && <p role="alert">{parseApiError(send.error, "Couldn’t send your reply. Please try again.")}</p>}
    <div className="mz-actions">
      <button type="button" className="mz-action" disabled={send.isPending} onClick={saveAndBack}>Save &amp; back</button>
      <button type="submit" className="mz-action mz-primary" disabled={!draft.body.trim() || send.isPending}>
        {send.isPending ? "Sending…" : placeName ? "Send to " + poster : "Reply privately"}
      </button>
    </div>
    <p>Replies open a private conversation. Profiles stay hidden until both of you agree to share.</p>
  </form>;
}

export default function MizzedPrivate(props: Props) {
  const Content = props.mine ? Replies : PrivateReply;
  return <Content key={props.viewer + ":" + props.postId} {...props} />;
}
