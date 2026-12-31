import { useListingDraft } from "@/components/inbox/useListingDraft";
import Exchanges from "../glitz/Exchanges";
import { GigReply } from "../gigz/GigReply";
import { listingHref } from "@/lib/boardRoom";
import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { useAuth } from "@/context/AuthContext";
import { MizzedRenewButton } from "../MizzedRenewButton";
import MizzedPrivate from "../MizzedPrivate";
import type { MissedConnectionPost } from "../MissedConnectionsPanel";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { memberProfileHref } from "@/lib/avatarLinks";
import { TalentFlyerTools } from "@/components/board/TalentFlyers";
import { Link } from "wouter";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, ChevronLeft, ChevronRight, MapPin, Search } from "lucide-react";
import { ShareIcon } from "@/components/icons/ShareIcon";
import ZLineIcon from "@/components/ZLineIcon";
import { boardCategories, intentLabels, type BoardCategory, type BoardPayload, type BoardPost } from "@/lib/allBoards";
import { canSaveBoardPost, boardFeaturePosts } from "@/lib/boardFeatures";
import type { Saves, RoomProps } from "./MarketWorld";
import { hauzPostLabels, hauzPostStyle } from "./hauzPosts";

// Public card fields that the general Boardz adapter does not need. Keep
// author data out of anonymous Mizzed notes, including search and related cards.
type PublicFields = {
  id: number; userId?: number | null; displayName?: string; name?: string; username?: string; posterPhotoUrl?: string;
  gigDate?: string; gigTime?: string; negotiable?: boolean; pickupPreference?: string;
  interestCount?: number; viewerInterested?: boolean; viewerSelected?: boolean;
  pickupNoticePending?: boolean;
};
export type Listing = BoardPost & {
  seller?: string; handle?: string; posterId?: number | null; avatar?: string; schedule?: string; negotiable?: boolean;
  pickup?: string; interestCount?: number; interested?: boolean; chosen?: boolean; noticePending?: boolean;
  placeId?: number;
};

export function listingPosts(category: BoardCategory, data: BoardPayload, userId?: number, mine = false, expired = false): Listing[] {
  const posts = boardFeaturePosts(category, data, userId, mine, expired);
  if (!Array.isArray(data)) return posts;
  if (category === "mizzed") {
    const venues = new Map((data as MissedConnectionPost[]).filter(p => p.placeName && p.placeId)
      .map(p => [p.id, p.placeId!]));
    return posts.map(post => ({ ...post, placeId: venues.get(post.id) }));
  }
  const rows = new Map((data as PublicFields[]).map(row => [row.id, row]));
  return posts.map(post => {
    const row = rows.get(post.id);
    if (!row) return post;
    return {
      ...post,
      seller: row.displayName || (row.username ? "@" + row.username : row.name),
      handle: row.username, posterId: row.userId, avatar: row.posterPhotoUrl,
      schedule: [row.gigDate, row.gigTime].filter(Boolean).join(" · "),
      negotiable: row.negotiable, pickup: row.pickupPreference,
      interestCount: row.interestCount, interested: row.viewerInterested,
      chosen: row.viewerSelected, noticePending: row.pickupNoticePending,
    };
  });
}

export const ListingNavigation = createContext<((post: Listing, origin: HTMLElement) => void) | null>(null);

export function ListingLink({ post, className, children }: {
  post: Listing; className?: string; children: ReactNode;
}) {
  const open = useContext(ListingNavigation);
  const label = post.category === "mizzed" ? post.isMine ? "Private replies" : post.status === "ACTIVE" ? "Reply privately" : undefined : undefined;
  return <a href={detailLink(post)} aria-label={label} className={className} onClick={event => {
    if (!open || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    open(post, event.currentTarget);
  }}>{children}</a>;
}

export function detailLink(post: BoardPost) {
  return listingHref(post.category, post.key);
}

export function SavePost({ post, saves }: { post: BoardPost; saves: Saves }) {
  const active = saves.saved.has(post.key);
  if (!active && !canSaveBoardPost(post)) return null;
  return <button className="mbm-heart" type="button" disabled={saves.pending}
    aria-pressed={active} aria-label={(active ? "Unsave " : "Save ") + post.title}
    onClick={() => saves.toggle(post)}>
    <ZLineIcon name="favorite" size={20} filled={active} />
  </button>;
}

export function SearchBox({ label, hint, value, onChange }: {
  label: string; hint: string; value: string; onChange: (next: string) => void;
}) {
  return <label className="mbm-search">
    <Search size={18} aria-hidden />
    <input type="search" aria-label={label} placeholder={hint} value={value}
      onChange={e => onChange(e.target.value)} />
  </label>;
}

export function matches(p: Listing, query: string) {
  return [p.title, p.area, p.seller, p.handle, p.schedule, p.description, p.value, p.detail, p.itemCategory, intentLabels[p.intent],
    ...(p.tags ?? [])].join(" ").toLowerCase().includes(query.trim().toLowerCase());
}

export function Chips({ label, options, active, select }: {
  label: string; options: Record<string, string>; active: string; select: (id: string) => void;
}) {
  return <div className="mbm-chips" role="group" aria-label={label}>
    {Object.entries(options).map(([id, name]) => <button type="button" key={id}
      aria-pressed={active === id} onClick={() => select(id)}>{name}</button>)}
  </div>;
}

export function Photo({ src }: { src?: string }) {
  const [failed, setFailed] = useState<string>();
  return src && src !== failed ? <img src={src} alt="" loading="lazy"
    onError={() => setFailed(src)} /> : null;
}

function kind(p: BoardPost) {
  if (p.housing) return hauzPostLabels[p.housing.type];
  if (p.isMine && !canSaveBoardPost(p)) return p.status?.replaceAll("_", " ");
  return p.category === "sellz" ? p.itemCategory || "For sale" : intentLabels[p.intent];
}

export function Products({ posts, saves }: { posts: Listing[]; saves: Saves }) {
  const [limit, setLimit] = useState(24);
  const visible = posts.slice(0, limit);
  const photos = visible.filter(p => p.category !== "gigz" || p.photo);
  return <>
    {!!photos.length && <div className="mbm-products">
      {photos.map(p => <article className="mbm-product" key={p.key}>
        <ListingLink post={p}>
          <span className="mbm-picture">
            {p.photo ? <Photo src={p.photo} /> : <span>{kind(p)}</span>}
          </span>
          <span className="mbm-identity">
            <span className="mbm-kicker">{kind(p)}</span>
            <strong>{p.title}</strong>
            {p.seller && <Seller post={p} />}
            <span className="mbm-clamp">{p.detail || p.description}</span>
          </span>
          <span className="mbm-price">
            {p.value && <b>{p.value}</b>}
            {p.area && <span><MapPin size={13} aria-hidden />{p.area}</span>}
          </span>
          <RequestMeter post={p} />
        </ListingLink>
        <SavePost post={p} saves={saves} />
      </article>)}
    </div>}
    {visible.filter(p => p.category === "gigz" && !p.photo).map(p =>
      <article className="mbm-job" key={p.key}>
        <ListingLink post={p}>
          <small>{[p.schedule, p.area].filter(Boolean).join(" · ") || kind(p)}</small>
          <strong>{p.title}</strong>
          <span>{p.value || p.detail || kind(p)}</span>
        </ListingLink>
        <SavePost post={p} saves={saves} />
      </article>)}
    {limit < posts.length && <button className="mbm-more" type="button"
      onClick={() => setLimit(n => n + 24)}>Show more</button>}
  </>;
}

// The published gallery swaps the hero and thumbnails. Keep motion user-driven.
export function Gallery({ posts, saves, art }: { posts: Listing[]; saves: Saves; art: boolean }) {
  const [key, pick] = useState("");
  const group = useId();
  const reduced = useReducedMotion();
  const items = posts.filter(p => p.photo).slice(0, 5);
  if (!items.length) return null;
  const current = Math.max(0, items.findIndex(p => p.key === key));
  const item = items[current];
  function step(by: number) {
    pick(items[(current + by + items.length) % items.length].key);
  }
  function frame(post: BoardPost) {
    return <motion.span className="mbm-frame" layoutId={reduced ? undefined : post.key}
      transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}>
      <Photo src={post.photo} />
    </motion.span>;
  }
  return <section aria-label="Featured listings" className="mbm-feature">
    <div className="mbm-row">
      <h3>{art ? "Featured art" : "Featured listings"}</h3>
      {items.length > 1 && <div className="mbm-ctrl">
        <button type="button" aria-label="Previous listing" onClick={() => step(-1)}><ChevronLeft size={17} /></button>
        <span aria-live="polite">{String(current + 1).padStart(2, "0")}</span>
        <button type="button" aria-label="Next listing" onClick={() => step(1)}><ChevronRight size={17} /></button>
      </div>}
    </div>
    <LayoutGroup id={group}>
      <div className="mbm-gallery">
        <article className="mbm-viewer">
          <ListingLink post={item}>
            {frame(item)}
            <span className="mbm-over">
              <span>{art ? "Meet the piece" : "Take a look"} <ArrowUpRight size={15} /></span>
              <span className="mbm-kicker">{kind(item)}</span>
              <strong className="mbm-clamp">{item.title}</strong>
              <span>{[item.value, item.area].filter(Boolean).join(" · ")}</span>
            </span>
          </ListingLink>
          <SavePost post={item} saves={saves} />
        </article>
        {items.length > 1 && <div className="mbm-thumbs">
          {items.filter(p => p.key !== item.key).map(p => <button type="button" key={p.key}
            aria-label={"Feature " + p.title} onClick={() => pick(p.key)}>{frame(p)}</button>)}
        </div>}
      </div>
    </LayoutGroup>
  </section>;
}

function Seller({ post }: { post: Listing }) {
  return <span className="mbm-seller">
    {post.avatar && <Photo src={post.avatar} />}
    <span>{post.seller}</span>
  </span>;
}

function RequestMeter({ post }: { post: Listing }) {
  if (post.intent !== "giving" || post.interestCount == null) return null;
  const count = Math.max(0, Math.min(3, post.interestCount));
  return <span className="mbm-meter">
    {[0, 1, 2].map(i => <i key={i} aria-hidden data-filled={i < count} />)}
    {count} of 3 requests
  </span>;
}

function ListingPhotos({ post, saves }: { post: Listing; saves: Saves }) {
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(false);
  const photos = post.photos?.length ? post.photos : post.photo ? [post.photo] : [];
  if (!photos.length) return <SavePost post={post} saves={saves} />;
  const current = index < photos.length ? index : 0;
  return <div className="mbm-inspect">
    <div className="mbm-photo-scroll" data-zoom={zoom} tabIndex={zoom ? 0 : undefined}>
      <Photo src={photos[current]} />
    </div>
    <button type="button" className="mbm-zoom" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
      <Search size={16} />{zoom ? "Show full photo" : "Inspect photo"}
    </button>
    <SavePost post={post} saves={saves} />
    {photos.length > 1 && <div className="mbm-film">
      {photos.map((src, i) => <button key={i} type="button" aria-pressed={i === current}
        aria-label={`Show photo ${i + 1}`} onClick={() => { setIndex(i); setZoom(false); }}>
        <Photo src={src} />
      </button>)}
    </div>}
  </div>;
}

function ShareListing({ post }: { post: Listing }) {
  const [status, setStatus] = useState("");
  const share = async () => {
    const url = new URL(detailLink(post), window.location.origin).href;
    try {
      if (navigator.share) await navigator.share({ title: post.title, url });
      else {
        await navigator.clipboard.writeText(url);
        setStatus("Link copied");
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setStatus("Couldn’t share this link.");
    }
  };
  return <button type="button" onClick={() => void share()}><ShareIcon size={16} />{status || (post.category === "mizzed" ? "Share original post" : "Share")}</button>;
}

type MessageProps = { post: Listing; endpoint: string; art: boolean; forMember: RoomProps["forMember"] };

// The server closes requests on a gift at three (storage.ts gifting interests). Say so on the button,
// so nobody thinks they joined a queue that doesn't exist.
const GIFT_REQUEST_SPOTS = 3;
function giftSpotsLabel(count?: number | null) {
  const left = Math.max(0, GIFT_REQUEST_SPOTS - Number(count || 0));
  return `Request item · ${left} of ${GIFT_REQUEST_SPOTS} spots left`;
}

function ListingMessage({ post, endpoint, art, forMember }: MessageProps) {
  const { user } = useAuth();
  const client = useQueryClient();
  const gift = post.category === "giftz";
  const sell = post.category === "sellz";
  const recipient = post.handle ? "@" + post.handle : post.seller || "the poster";
  const draft = useListingDraft({
    viewer: gift || sell || post.category === "gigz" ? user?.id : null,
    source: gift ? "giftz" : sell ? (art ? "artitz" : "sellz") : "gig-note",
    id: post.id, title: post.title, handle: recipient, recipient: post.posterId, intent: post.intent,
  });
  const text = draft.fields.note ?? "";
  const offer = draft.fields.offer ?? "";
  const [withOffer, showOffer] = useState(!!offer);
  const missed = post.category === "mizzed";
  const optional = post.intent === "grab";
  const action = gift && post.intent === "iso" ? "offer" : gift || sell ? "interest" : missed ? "reply" : "message";
  const label = missed ? "Reply privately" : sell ? (art ? "Enquire about this piece" : "Message the seller")
    : gift ? (post.intent === "iso" ? "Offer this item" : optional ? "On my way" : giftSpotsLabel(post.interestCount))
    : post.intent === "available" ? "Message talent" : "Reply to gig";
  const send = useMutation({
    mutationFn: async () => {
      const note = text.trim();
      const data = sell ? { note, offer: withOffer && post.negotiable ? offer.trim() || null : null }
        : gift ? { note } : { body: note };
      await apiRequest("POST", `${endpoint}/${post.id}/${action}`, data);
    },
    onSuccess: () => {
      draft.sent();
      for (const path of [endpoint, endpoint + "/mine", "/api/messages/unread-count", "/api/messages/sent"]) {
        void client.invalidateQueries({ queryKey: [path] });
      }
    },
  });
  if (!post.noticePending && (sell || gift && post.intent!=="iso") && (send.isSuccess || post.interested || post.chosen))
    return <><p role="status">{post.chosen ? "Reserved. Check your private pickup." : gift ? "Your request is in." : "Message sent."}</p>
      <Exchanges board={sell?"sellz":"giftz"} market={art ? "artitz" : undefined} postId={post.id}/></>;
  if (gift && post.status==="PICKUP_PENDING") return <p role="status">Reserved for pickup.</p>;
  if (post.chosen) return <p role="status">{post.noticePending ? "Pickup message pending." : "You were selected. Check your inbox for pickup."}</p>;
  if (send.isSuccess || post.interested) return <p role="status">{gift
    ? (post.intent === "iso" ? "Offer sent." : "Your request is in.")
    : missed ? "Private reply sent. Share a name in Inbox. Profiles only open if both of you agree." : "Message sent."}</p>;
  if (gift && post.intent === "giving" && (post.interestCount ?? 0) >= GIFT_REQUEST_SPOTS) return <p role="status">Full. All {GIFT_REQUEST_SPOTS} request spots are taken.</p>;
  if (!user) return <button type="button" className="mbm-cta" onClick={() => forMember(() => {})}>Sign in to reply</button>;
  return <form className="mbm-reply" data-inbox-listing={missed ? undefined : draft.id} onSubmit={e => {
    e.preventDefault();
    if (!send.isPending && (optional || text.trim())) send.mutate();
  }}>
    {!missed && <small>To {recipient}</small>}
    <label>{missed ? "Private reply" : gift ? "Note to the poster" : "Message"}{optional && " (optional)"}
      <textarea value={text} required={!optional} rows={3} maxLength={gift ? 240 : 500}
        placeholder={missed ? "What do you remember about that moment?" : gift && post.intent === "iso"
          ? "What can you offer?" : gift ? "Add a short note about pickup." : "Say hello…"}
        disabled={send.isPending} onChange={e => draft.edit({ note: e.target.value })} />
    </label>
    {missed && <small>Your reply opens an anonymous inbox thread.</small>}
    {sell && post.negotiable && <>
      <button type="button" aria-expanded={withOffer} disabled={send.isPending} onClick={() => {
          if (withOffer) draft.edit({ offer: "" });
          showOffer(!withOffer);
        }}>
        {withOffer ? "Remove offer" : "Make an offer"}
      </button>
      {withOffer && <label>Offer in dollars
        <input type="number" min="0.01" step="0.01" inputMode="decimal" required value={offer}
          disabled={send.isPending} onChange={e => draft.edit({ offer: e.target.value })} />
      </label>}
    </>}
    {draft.failed && <p role="alert">Your note is here, but this tab couldn’t save it.</p>}
    {send.isError && <p role="alert">{parseApiError(send.error, "Couldn’t send. Please try again.")}</p>}
    <button type="submit" className="mbm-cta" disabled={send.isPending || (!optional && !text.trim())}>
      {send.isPending ? "Sending…" : label}
    </button>
  </form>;
}

function HousingRequest({ post, forMember }: Pick<MessageProps, "post" | "forMember">) {
  const { openSheet } = useInboxSheet();
  const client = useQueryClient();
  const { user } = useAuth();
  const request = post.housing?.myRequest;
  const author = post.housing?.author;
  const recipient = author?.username ? "@" + author.username : author?.displayName || "the room poster";
  const draft = useListingDraft({
    viewer: user?.id, id: post.id, source: "housing", recipient: author?.userId,
    handle: recipient, title: post.title, intent: post.intent,
  });
  const kind = post.intent !== "forming" ? "CHAT"
    : post.housing?.isFull ? "WAITLIST" : "JOIN";
  const send = useMutation({
    mutationFn: async () => {
      const note = !request && kind === "CHAT" ? draft.fields.note?.trim() : undefined;
      const response = await apiRequest("POST", `/api/housing/${post.id}/request`, { kind, note });
      return response.json() as Promise<{ request: { status: string; threadId?: string }; conversationPending?: boolean }>;
    },
    onSuccess: () => {
      draft.sent();
      void client.invalidateQueries({ queryKey: ["/api/housing"] });
    },
  });
  const active = send.data?.request || request;
  const threadId = active && ["PENDING", "ACCEPTED"].includes(active.status) ? active.threadId : null;
  if (active?.status === "DECLINED") return <p>Request closed.</p>;
  if (post.intent === "managed") return null;
  return <>
    {user && !active && kind === "CHAT" && <div className="mbm-reply" data-inbox-listing={draft.id}>
      <label>Private note to {recipient} (optional)
        <textarea aria-label="Note to the room poster" rows={3} maxLength={1000} disabled={send.isPending}
          value={draft.fields.note ?? ""} onChange={e => draft.edit({ note: e.target.value })}/>
      </label>
      {draft.failed && <p role="alert">Your note is here, but this tab couldn’t save it.</p>}
    </div>}
    {send.isError && <p role="alert">{parseApiError(send.error, "Couldn’t complete the request.")}</p>}
    {send.isSuccess && <p role="status">{send.data.conversationPending ? "Request saved. Retry the conversation." : "Request sent."}</p>}
    <button type="button" className="mbm-cta" disabled={send.isPending}
      onClick={() => forMember(() => threadId
        ? openSheet({ view: "inbox", account: "personal", threadId }) : send.mutate())}>
      {send.isPending ? "Sending…" : threadId ? "Open chat" : active ? "Retry conversation"
        : kind === "WAITLIST" ? "Join waiting list" : kind === "JOIN" ? "Ask to join and chat" : "Ask to chat"}
    </button>
  </>;
}

function ListingActions({ post, endpoint, art, forMember }: MessageProps) {
  const { user } = useAuth();
  const active = canSaveBoardPost(post);
  return <>
    {post.category === "mizzed" && post.status === "EXPIRED" &&
      <>{post.isMine ? <MizzedRenewButton postId={post.id} /> : <p role="status">Expired. New replies are closed.</p>}</>}
    {post.category==="gigz" && active && user && <GigReply key={user.id+":"+post.id} gigId={post.id} talent={post.intent==="available"} mine={post.isMine} recipient={post.handle ? "@" + post.handle : post.seller} recipientId={post.posterId} title={post.title}/>}
    {post.isMine && post.intent === "available" && active && user &&
      <TalentFlyerTools gigId={post.id} accountId={user.id} />}
    {!post.isMine && active && (post.category === "housing"
      ? <HousingRequest post={post} forMember={forMember} />
      : post.status !== "RESERVED" || post.chosen
        ? <ListingMessage post={post} endpoint={endpoint} art={art} forMember={forMember} /> : null)}
    <div className="mbm-actions">
      <Link state={{fromDrawer:true}} href={detailLink(post)}>{post.isMine ? "Manage post" : post.intent === "managed" ? "Building & groups" : "Listing options"} <ArrowUpRight size={16} /></Link>
      <ShareListing post={post} />
    </div>
  </>;
}

export function ListingDetail({ post, posts, saves, section, forMember, close }: {
  post: Listing; posts: Listing[]; saves: Saves; section?: string; forMember: RoomProps["forMember"]; close: () => void;
}) {
  const { user } = useAuth();
  const back = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { back.current?.focus({ preventScroll: true }); }, []);
  const { endpoint, label } = boardCategories.find(item => item.id === post.category)!;
  const detail = useQuery({
    queryKey: [endpoint, post.id, user?.id],
    queryFn: () => apiRequest("GET", endpoint + "/" + post.id).then(r => r.json() as Promise<{ id: number }>),
    retry: 1,
  });
  const data = detail.data;
  const payload = post.category === "housing" ? { posts: [data] } : [data];
  const item = data && data.id === post.id
    ? listingPosts(post.category, payload as BoardPayload, user?.id, !!post.isMine, post.status === "EXPIRED")[0]
    : undefined;
  const art = section === "artitz";
  const available = item && !item.isDemo && !detail.isError;
  const p = available && item ? item : post;
  const profile = memberProfileHref(p.handle);
  const related = posts.filter(other => other.key !== p.key && other.category === p.category &&
    (!art || (p.handle && other.handle === p.handle))).slice(0, 4);
  const missed = p.category === "mizzed";
  if (missed && available && user && (p.isMine || p.status === "ACTIVE")) {
    const source = data as MissedConnectionPost;
    return <section className="mbm-detail" aria-label={p.title} onKeyDown={event => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    }}>
      <MizzedPrivate viewer={user.id} mine={p.isMine} postId={p.id} title={p.title}
        body={p.description} status={p.status!} placeName={source.placeName} placeId={p.placeId} back={close}/>
      <div className="mbm-actions">
        <Link state={{fromDrawer:true}} href={detailLink(p)}>{p.isMine ? "Manage post" : "Listing options"} <ArrowUpRight size={16}/></Link>
        <ShareListing post={p} />
        {canSaveBoardPost(p) && <button type="button" disabled={saves.pending} onClick={() => saves.toggle(p)}>
          {saves.saved.has(p.key) ? "Unsave post" : "Save post"}
        </button>}
      </div>
    </section>;
  }
  const facts = [p.schedule, p.area, p.detail, p.category === "sellz" ? p.pickup : null,
    p.housing?.deposit && "Deposit " + p.housing.deposit, p.housing?.rentNote].filter(Boolean);
  return <section className="mbm-detail" data-section={section} data-kind={p.intent}
    style={p.housing ? hauzPostStyle(p.housing.type) : undefined}
    aria-label={p.title} onKeyDown={event => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.stopPropagation();
        event.preventDefault();
        close();
      }
    }}>
    <div className="mbm-back">
      <button ref={back} type="button" onClick={close}><ChevronLeft size={18} /> Back</button>
      <span className="mbm-kicker">{art ? "Artitz" : p.housing ? "HAÜZ" : label}</span>
    </div>
    <article className="mbm-expanded-card">
      <ListingPhotos post={p} saves={saves} />
      <div className="mbm-copy">
        <div className="mbm-kicker">
          {missed ? p.value || "Mizzed" : kind(p)}
          {p.status && !missed && <span>{p.status.replaceAll("_", " ")}</span>}
        </div>
        <h2>{p.title}</h2>
        {!missed && p.value && <b>{p.value}</b>}
        {!!facts.length && <p className="mbm-facts">{facts.join(" · ")}</p>}
        <p className="mbm-description">{p.description}</p>
        {p.seller && (profile ? <Link className="mbm-profile" href={profile}>
          <Seller post={p} /><ArrowUpRight size={18} />
        </Link> : <Seller post={p} />)}
        <RequestMeter post={p} />
      </div>
    </article>
    {detail.isPending ? <p role="status">Checking availability…</p> : !available
      ? <div role="alert" className="mbm-notice">This listing couldn’t be opened.
        <button type="button" onClick={() => void detail.refetch()}>Try again</button></div>
      : <ListingActions key={String(user?.id)} post={p} endpoint={endpoint} art={art} forMember={forMember} />}
    {!!related.length && (p.category === "giftz" || p.category === "sellz" || p.category === "gigz") &&
      <div className="mbm-related">
        <h3>{art ? "More from " + p.seller : "More in " + label}</h3>
        <Products posts={related} saves={saves} />
      </div>}
  </section>;
}
