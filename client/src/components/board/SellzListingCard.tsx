import { useListingDraft } from "@/components/inbox/useListingDraft";
import { confirmSheet } from "@/components/ConfirmSheet";
import Exchanges from "../glitz/Exchanges";
import BoardAreaSelect from "@/components/board/BoardAreaSelect";
import BoardMotifSetting from "./BoardMotifSetting";
import {BOARD_TEXT_LIMITS} from "@shared/boardCardPresentation";
import BoardComposerPreview from "@/components/board/BoardComposerPreview";
import BoardPostFace from "@/components/board/BoardPostFace";
import { ArrowRight, Images } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  applySellzSavedToggle,
  beginInFlight,
  endInFlight,
  restoreQueries,
  SELLZ_SAVED_KEY,
  snapshotQueries,
} from "@/lib/optimisticCache";
import { Bookmark, MessageCircle, ShieldAlert, Tag } from "lucide-react";
import { ShareIcon } from "@/components/icons/ShareIcon";
import { queryClient } from "@/lib/queryClient";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/hooks/use-toast";
import UserAvatar from "@/components/UserAvatar";
import { memberProfileHref } from "@/lib/avatarLinks";
import { timeAgo } from "@/lib/timeAgo";

export type SellzInterest = { id: number; userId: number; note: string; offerCents?: number | null; status: string; username: string; displayName?: string | null };
export type SellzPost = {
  motifChoice?: string;
  /** Seeded demo content, marked by the server (board 18). */
  isDemo?: boolean;
  id: number; userId: number; title: string; description: string; category: string; condition: string;
  priceCents: number; negotiable: boolean; neighborhood: string; pickupPreference: string; photoUrls: string[];
  status: string; createdAt: string; expiresAt: string; interestCount: number; isMine: boolean; viewerSelected?: boolean; pickupNoticePending?: boolean;
  username: string; displayName?: string | null; posterPhotoUrl?: string | null; avatarChoice?: number; posterAvatarRing?: string | null;
  interests?: SellzInterest[];
};

const ACCENT = "var(--room-sellz)";
const money = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

type Props = {
  skipLeadPhoto?: boolean; post: SellzPost; expanded: boolean; saved: boolean; onToggle: () => void; onRequireAuth: () => void; onDeleted?: () => void };

export default function SellzListingCard({ post, skipLeadPhoto = false, expanded, saved, onToggle, onRequireAuth, onDeleted }: Props) {
  const { user } = useAuth();
  const { toast } = useToast();
  const draft = useListingDraft({
    viewer: post.isDemo ? null : user?.id, source: "sellz", id: post.id, title: post.title,
    recipient: post.userId, handle: post.username ? "@" + post.username : post.displayName || "the poster",
    intent: "selling",
  });
  const note = draft.fields.note ?? "Is this available?";
  const offer = draft.fields.offer ?? "";
  const [report, setReport] = useState("");
  const [editing, setEditing] = useState(false);
  const savePendingRef = useRef(new Set<number>());
  const [edit, setEdit] = useState({ title: post.title, description: post.description, category: post.category, condition: post.condition, price: String(post.priceCents / 100), negotiable: post.negotiable, neighborhood: post.neighborhood, pickupPreference: post.pickupPreference,motifChoice:post.motifChoice||"default" });
  const mutate = useMutation({
    mutationFn: async ({ path, method = "POST", body }: { path: string; method?: string; body?: any }) => {
      const r = await fetch(path, { method, credentials: "include", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || r.statusText);
      return data;
    },
    onMutate: async (vars) => {
      const isSave = /\/save$/.test(vars.path);
      if (!isSave) return { isSave: false };
      const snap = await snapshotQueries(queryClient, SELLZ_SAVED_KEY);
      applySellzSavedToggle(queryClient, post.id);
      return { isSave: true, snap };
    },
    onError: (error: any, _vars, ctx) => {
      if (ctx?.snap) restoreQueries(queryClient, ctx.snap);
      toast({ title: "Could not update", description: error.message, variant: "destructive" });
    },
    onSuccess: (data, vars) => {
      if (vars.path.endsWith("/interest")) draft.sent();
      if (vars.path.endsWith("/choose")) toast({title:data.pickupNoticePending ? "Buyer selected. Pickup message pending." : "Pickup message sent"});
      if (vars.method === "DELETE") onDeleted?.();
    },
    onSettled: (_data, _err, vars) => {
      if (/\/save$/.test(vars.path)) endInFlight(savePendingRef.current, post.id);
      queryClient.invalidateQueries({ queryKey: ["/api/sellz"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sellz/mine"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sellz/saved/ids"] });
      queryClient.invalidateQueries({ queryKey: ["/api/boards/saved"] });
    },
  });
  const act = (path: string, body?: any, method?: string) => {
    if (!user) return onRequireAuth();
    if (/\/save$/.test(path)) {
      if (!beginInFlight(savePendingRef.current, post.id)) return;
    }
    mutate.mutate({ path, body, method });
  };
  const share = async () => {
    if ((window as any).ZayShare) return (window as any).ZayShare.open({world:"glitz",board:"sellz",id:post.id,title:post.title,image:post.photoUrls?.[0],detail:"Sellz"});
    const url = `${window.location.origin}/map?layer=sellz&sell=${post.id}`;
    if (navigator.share) await navigator.share({ title: post.title, url }).catch(() => {});
    else { await navigator.clipboard.writeText(url); toast({ title: "Link copied" }); }
  };
  const style = { "--listing-accent": ACCENT, "--c": ACCENT, "--_c": ACCENT } as CSSProperties;
  const isDemo = post.isDemo;
  const statusLabel = post.status === "ACTIVE" ? "Available" : post.status.charAt(0) + post.status.slice(1).toLowerCase();
  useEffect(() => {
    if (!expanded || !saved || !user) return;
    fetch(`/api/sellz/${post.id}/seen`, { method: "POST", credentials: "include" }).catch(() => undefined);
  }, [expanded, saved, user, post.id]);
  if (!expanded) return <BoardPostFace category="sellz" post={post} onOpen={onToggle}/>;
  return (
    <article id={`sellz-post-${post.id}`} className={`boardz-open-surface board-listing-card board-listing-card--makeover board-listing-card--glass sellz-card${expanded ? " is-expanded" : ""} pdx-glass-rebind`} style={style}>
      {post.viewerSelected && <p>{post.pickupNoticePending ? "Reserved for you · pickup message pending" : "Reserved for you · check your inbox"}</p>}
      {isDemo ? <span className="pdx-demo-sticker" aria-hidden="true">DEMO</span> : null}
      <BoardPostFace category="sellz" post={post} hero/>
      <button className="sellz-card__open" type="button" onClick={onToggle} aria-expanded={expanded} aria-controls={`sellz-details-${post.id}`} aria-label={`${expanded ? "Close" : "Open"} listing: ${post.title}`} />
      <div className="board-listing-card__row">
        <div className="board-listing-card__thumb" style={!post.photoUrls?.[0] ? { background: "linear-gradient(135deg,var(--room-sellz),var(--z-black))" } : undefined}>
          {post.photoUrls?.[0] ? <img src={post.photoUrls[0]} alt="" /> : <Tag size={54} aria-hidden="true" />}
          <span className={`sellz-card__availability${post.status !== "ACTIVE" ? " sellz-card__availability--inactive" : ""}${post.status === "RESERVED" ? " sellz-card__availability--reserved" : ""}`}>{statusLabel}</span>
          {saved ? <span className="sellz-card__saved"><Bookmark size={11} fill="currentColor" aria-hidden="true" /> Saved</span> : null}
          {post.photoUrls?.length > 1 ? <span className="board-listing-card__thumb-badge"><Images size={12} aria-hidden="true" /> {post.photoUrls.length}</span> : null}
        </div>
        <div className="board-listing-card__main">
          <div className="board-listing-card__tags"><span className="board-listing-card__kind board-listing-card__kind--text">{post.category}</span><span className="board-listing-card__time">{timeAgo(post.createdAt)}</span>{expanded && <span className="board-listing-card__status">{statusLabel}</span>}</div>
          <h3 className="board-listing-card__title">{post.title}</h3>
          <div className="sellz-card__price">{money(post.priceCents)}{post.negotiable ? <small> OBO</small> : null}</div>
          <p className="sellz-card__summary">{post.description}</p>
          <div className="board-listing-card__poster"><UserAvatar photoUrl={post.posterPhotoUrl} avatarChoice={post.avatarChoice} avatarRing={post.posterAvatarRing} displayName={post.displayName} username={post.username} href={memberProfileHref(post.username)} onClick={(e: MouseEvent) => e.stopPropagation()} size={18} /><span>@{post.username} · {post.neighborhood}</span></div>
          <div className="board-listing-card__footer"><span className="board-listing-card__status">{post.condition} · {post.pickupPreference}</span><span className="board-listing-card__cta">{expanded ? "Close" : "View details"} <ArrowRight size={14} aria-hidden="true" /></span></div>
        </div>
      </div>
      {expanded ? <div id={`sellz-details-${post.id}`} className="board-listing-card__expand">
        {post.photoUrls?.slice(skipLeadPhoto ? 1 : 0).length ? <div className="gifting-photo-gallery">{post.photoUrls.slice(skipLeadPhoto ? 1 : 0).map((url, i) => <img key={url} src={url} alt={`${post.title}, photo ${i + 1 + (skipLeadPhoto ? 1 : 0)}`} />)}</div> : null}
        <p>{post.description}</p>
        <div className="gifting-details">{post.condition} · {post.pickupPreference} · {post.neighborhood}</div>
        <div className="gifting-listing-actions">
          <button type="button" onClick={share}><ShareIcon size={14} /> Share</button>
          <button type="button" disabled={mutate.isPending && savePendingRef.current.has(post.id)} onClick={() => act(`/api/sellz/${post.id}/save`)}><Bookmark size={14} fill={saved ? "currentColor" : "none"} /> {saved ? "Saved" : "Save"}</button>
        </div>
        {!post.isMine && post.status === "ACTIVE" ? <div className="gifting-response">
          <textarea value={note} disabled={mutate.isPending} onChange={e => draft.edit({note: e.target.value})} maxLength={500} aria-label="Message to seller" />
          {post.negotiable ? <input className="board-text-field" inputMode="decimal" placeholder="Optional offer, $" value={offer} disabled={mutate.isPending} onChange={e => draft.edit({note, offer: e.target.value})} /> : null}
          <button type="button" onClick={() => act(`/api/sellz/${post.id}/interest`, { note, offer: offer || null })}><MessageCircle size={15} /> Message seller</button>
        </div> : null}
        {post.isMine ? <details className="gifting-owner-panel">
          <summary>Manage your listing</summary>
          <div className="gifting-owner-actions">
            <button onClick={() => setEditing(value => !value)}>{editing ? "Cancel edit" : "Edit listing"}</button>
            {post.status === "ACTIVE" ? !post.interests?.some(i=>i.status==="INTERESTED") && <button onClick={() => act(`/api/sellz/${post.id}/reserve`)}>Reserve</button> : <button onClick={() => act(`/api/sellz/${post.id}/reopen`)}>Reopen</button>}
            <button onClick={() => act(`/api/sellz/${post.id}/sold`)}>Mark sold</button>
            <button onClick={() => act(`/api/sellz/${post.id}/renew`)}>Renew 30 days</button>
            <button onClick={() => { void confirmSheet({ kicker: "SELLZ · DELETE", title: `Delete ${post.title}?`, confirmLabel: "Delete", cancelLabel: "Keep it", destructive: true }).then(ok => { if (ok) act(`/api/sellz/${post.id}`, undefined, "DELETE"); }); }}>Delete</button>
          </div>
          {editing ? <div className="gifting-response sellz-edit-form">
            <BoardComposerPreview category="sellz" fields={{...post,...edit,priceCents:Math.round(Number(edit.price.replace(/[$,]/g,""))*100)}}/><BoardMotifSetting category="sellz" value={edit.motifChoice} onChange={motifChoice=>setEdit({...edit,motifChoice})}/>
            <input maxLength={BOARD_TEXT_LIMITS.title} className="board-text-field" value={edit.title} onChange={e => setEdit({ ...edit, title: e.target.value })} aria-label="Listing title" />
            <textarea maxLength={BOARD_TEXT_LIMITS.description} value={edit.description} onChange={e => setEdit({ ...edit, description: e.target.value })} aria-label="Listing description" />
            <input maxLength={BOARD_TEXT_LIMITS.price} className="board-text-field" inputMode="decimal" value={edit.price} onChange={e => setEdit({ ...edit, price: e.target.value })} aria-label="Price" />
            <select className="board-text-field" value={edit.condition} onChange={e => setEdit({ ...edit, condition: e.target.value })} aria-label="Condition"><option>New</option><option>Like new</option><option>Good</option><option>Fair</option><option>For parts</option></select>
            <label>Public neighborhood<BoardAreaSelect value={edit.neighborhood} onChange={neighborhood => setEdit({ ...edit, neighborhood })} /></label>
            <label><input type="checkbox" checked={edit.negotiable} onChange={e => setEdit({ ...edit, negotiable: e.target.checked })} /> Open to offers</label>
            <button onClick={() => { act(`/api/sellz/${post.id}`, edit, "PUT"); setEditing(false); }}>Save changes</button>
          </div> : null}
          {post.interests?.map(interest => <div className="gifting-interest" key={interest.id}><span><strong>@{interest.username}</strong> {interest.offerCents ? `offered ${money(interest.offerCents)}` : "asked"}: {interest.note}</span>{interest.status === "SELECTED" && <span>Selected</span>}{interest.status==="INTERESTED" && post.status==="ACTIVE" && <Exchanges board="sellz" interestId={interest.id}/>}{interest.status === "SELECTED" && post.pickupNoticePending && <button onClick={() => act(`/api/sellz/${post.id}/interests/${interest.id}/choose`)}>Retry pickup message</button>}</div>)}
        </details> : <details className="gifting-report"><summary><ShieldAlert size={14} /> Report listing</summary><textarea aria-label="Reason for reporting this listing" value={report} onChange={e => setReport(e.target.value)} /><button onClick={() => act(`/api/sellz/${post.id}/report`, { reason: report })}>Send report</button></details>}
      </div> : null}
    </article>
  );
}
