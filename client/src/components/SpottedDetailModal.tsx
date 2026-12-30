import { Link } from "wouter";
import { confirmSheet } from "@/components/ConfirmSheet";
import { useInlineBoardCard } from "@/components/board/BoardCardContinuity";
import {BOARD_TEXT_LIMITS,BOARD_NEIGHBORHOODS} from "@shared/boardCardPresentation";
import BoardComposerPreview from "@/components/board/BoardComposerPreview";
import BoardPostFace from "@/components/board/BoardPostFace";
import "@/components/board/BoardOpenReadability.css";
import MizzedPrivate from "./MizzedPrivate";
import { MizzedRenewButton } from "./MizzedRenewButton";
import { useAuth } from "@/context/AuthContext";
import AuthModal from "@/components/AuthModal";
import { ArrowUpRight } from "lucide-react";
import DetailActions from "@/components/DetailActions";
import { useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useOpenCardClose } from "@/hooks/useOpenCardClose";
import { Button } from "@/components/ds";
import { BoardGlassMotif } from "@/components/board/GiftListingCard";
import "@/components/board/OpenBoardCard.css";

/**
 * The MIZZED CONNECTION detail card - the same overlay you get when you tap a
 * post on the board. Shared so the hub feed can open the identical card instead
 * of bouncing to the board page. Self-contained: owns the private-reply flow.
 *
 * Deep-glass SoT §2.4: --glass-card with room accent (var(--room-mizzed)) + quote motif.
 */
export type SpottedDetailModalProps = {
  presentation?: "eventz";
  postId: number;
  title: string;
  body: string;
  place: string;
  placeId?: number | null;
  placeName?: string | null;
  kindLabel: string;
  kindColor: string;
  isMine?: boolean;
  status?: string;
  isDemo?: boolean;
  /**
   * The post lives outside /api/missed-connections (e.g. an OutZide wall
   * post). Its id belongs to a different id space, so reply, edit and report
   * — which target /api/missed-connections/<id> — stay locked; the source
   * card is where the conversation happens.
   */
  external?: boolean;
  source?: { label: string; title: string; image: string | null; href: string; note: string } | null;
  onClose: () => void;
};

const MC_GLASS = "var(--room-mizzed)";

export default function SpottedDetailModal({
  postId,
  title,
  body,
  place,
  placeId,
  placeName,
  kindLabel,
  kindColor,
  onClose,
  isMine = false,
  status = "ACTIVE",
  isDemo = false,
  external = false,
  source,
  presentation,
}: SpottedDetailModalProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const [showAuth,setShowAuth] = useState(false);
  const privateView = user && !external && !isDemo && (isMine || status === "ACTIVE");
  const inline = useInlineBoardCard();
  const { dialogRef, requestClose } = useOpenCardClose(onClose, !showAuth);

  const [editing,setEditing]=useState(false);
  const [editTitle,setEditTitle]=useState(title);
  const [editBody,setEditBody]=useState(body);
  const [reportReason,setReportReason]=useState("");
  const ownerMutation=useMutation({
    mutationFn:({method,data}:{method:"PUT"|"DELETE";data?:Record<string,string>})=>apiRequest(method,`/api/missed-connections/${postId}`,data),
    onSuccess:()=>{void queryClient.invalidateQueries({queryKey:["/api/missed-connections"]});void queryClient.invalidateQueries({queryKey:["/api/missed-connections/mine"]});void queryClient.invalidateQueries({queryKey:["/api/outz/wall"]});void queryClient.invalidateQueries({queryKey:["/api/outz/board"]});setEditing(false);toast({title:"Connection updated"});},
    onError:(error:Error)=>toast({title:"Could not update",description:error.message,variant:"destructive"}),
  });
  const reportMutation=useMutation({mutationFn:()=>apiRequest("POST",`/api/missed-connections/${postId}/report`,{reason:reportReason}),onSuccess:()=>{setReportReason("");toast({title:"Report sent"});},onError:(error:Error)=>toast({title:"Could not report",description:error.message,variant:"destructive"})});
  const glassVars = {
    "--listing-accent": MC_GLASS,
    "--spotted-accent": MC_GLASS,
    "--c": MC_GLASS,
    "--_c": MC_GLASS,
  } as CSSProperties;

  // Portal to <body> so the fixed-position overlay escapes any transformed
  // ancestor (e.g. the feed's ScrollReveal wrappers) and centers on the viewport.
  const content = (
    <>
    <div className="board-detail-backdrop" onClick={requestClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal={inline ? undefined : true}
        aria-label={title || "Untitled post"}
        tabIndex={-1}
        className={`boardz-open-surface board-detail-modal board-detail-modal--spotted board-detail-modal--glass board-open-card--shared pdx-glass-rebind board-open-readable board-open-readable--mizzed${presentation ? " ab-open-card" : ""}`}
        onClick={e => e.stopPropagation()}
        style={glassVars}
      >
        <span className="board-open-card__rule" aria-hidden="true" />
        <div className="board-open-readable__close"><DetailActions label="listing" onClose={requestClose} /></div>
        <div className="board-card-scroll">
        {privateView && user ? <MizzedPrivate viewer={user.id} mine={isMine} title={title}
          body={body} status={status} postId={postId} placeId={placeName ? placeId : null}
          placeName={placeName} back={requestClose} /> : <>
        <BoardPostFace category="mizzed" post={{id:postId,title,body,venueHint:place,dayOfWeek:kindLabel,status,createdAt:'',isDemo}} hero/>
        <div className="board-detail-modal__meta" style={{ position: "relative", zIndex: 1 }}>
          <span className="board-detail-modal__live-dot" aria-hidden="true" />
          <span className="board-detail-modal__meta-line" style={{ color: kindColor || MC_GLASS }}>
            MIZZED CONNECTION · {kindLabel}
            {place ? ` · ${place}` : ""}
          </span>
        </div>
        <h3 className="display section-heading board-detail-modal__quote-title" style={{ position: "relative", zIndex: 1 }}>
          “{title || body.slice(0, 80)}”
        </h3>
        <p className="board-copy-sm board-detail-modal__body" style={{ position: "relative", zIndex: 1 }}>
          {body}
        </p>
        </>}
        {source && <div className="mizzed-source-link"><span>FROM THE {source.label.toUpperCase()} CARD</span><div>{source.image && <img src={source.image} alt="" />}<div><strong>{source.title}</strong><small>{source.note}</small><Link state={{fromDrawer:true}} href={source.href}>Open source card <ArrowUpRight size={14} aria-hidden="true" /></Link></div></div></div>}
        {status === "EXPIRED" && <p role="status" className="board-demo-notice">Expired. New replies are closed.</p>}
        {isDemo && <p className="board-demo-notice" role="note">Example connection. Private replies are disabled.</p>}
        {external && !isDemo && <p className="board-demo-notice" role="note">Posted on the OutZide destination card. Open the source card to reply there.</p>}
        {isDemo || external ? null : isMine ? <div className="board-detail-modal__actions" style={{position:"relative",zIndex:1}}>
          {status === "EXPIRED" && <MizzedRenewButton postId={postId} />}
          {editing ? <form onSubmit={e=>{e.preventDefault();ownerMutation.mutate({method:"PUT",data:{title:editTitle,body:editBody}});}}><label>Title<input className="board-text-field" maxLength={BOARD_TEXT_LIMITS.title} value={editTitle} onChange={e=>setEditTitle(e.target.value)}/></label><label>Message<textarea className="board-text-field" maxLength={500} rows={5} required value={editBody} onChange={e=>setEditBody(e.target.value)}/></label><Button type="submit" disabled={ownerMutation.isPending||!editBody.trim()}>Save changes</Button><Button type="button" onClick={()=>setEditing(false)}>Cancel</Button></form> : <Button onClick={()=>setEditing(true)}>Edit connection</Button>}
          {status==="ACTIVE" && <Button disabled={ownerMutation.isPending} onClick={()=>ownerMutation.mutate({method:"PUT",data:{status:"ARCHIVED"}})}>Close connection</Button>}
          <Button disabled={ownerMutation.isPending} onClick={()=>{void confirmSheet({kicker:"MIZZED · DELETE",title:"Delete this connection?",confirmLabel:"Delete",cancelLabel:"Keep it",destructive:true}).then(ok=>{if(ok)ownerMutation.mutate({method:"DELETE"},{onSuccess:onClose});});}}>Delete</Button>
        </div> : status === "EXPIRED" ? null : status !== "ACTIVE" ? <p role="status">This connection is closed.</p> : <div className="board-detail-modal__actions" style={{ position: "relative", zIndex: 1 }}>
          {!user && <Button onClick={() => setShowAuth(true)}>Sign in to reply</Button>}
          <details><summary>Report this connection</summary><label>Reason<input className="board-text-field" value={reportReason} onChange={e=>setReportReason(e.target.value)}/></label><Button disabled={!reportReason.trim()||reportMutation.isPending} onClick={()=>user ? reportMutation.mutate() : setShowAuth(true)}>Send report</Button></details>
        </div>}
        </div>
      </div>
    </div>
    {showAuth && <AuthModal onClose={()=>setShowAuth(false)} defaultTab="register"/>}
    </>
  );
  return inline ? content : createPortal(content, document.body);
}
