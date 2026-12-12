import { useId, useState } from "react";
import { Link } from "wouter";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Heart, MapPin, Search } from "lucide-react";
import { intentLabels, type BoardPost } from "@/lib/allBoards";
import { canSaveBoardPost } from "@/lib/boardFeatures";
import type { Saves } from "./MarketWorld";

export function detailLink(post: BoardPost) {
  return `/boardz?board=${post.category}&post=${encodeURIComponent(post.key)}`;
}

export function SavePost({ post, saves }: { post: BoardPost; saves: Saves }) {
  const active = saves.saved.has(post.key);
  if (!active && !canSaveBoardPost(post)) return null;
  return <button className="mbm-heart" type="button" disabled={saves.pending}
    aria-pressed={active} aria-label={(active ? "Unsave " : "Save ") + post.title}
    onClick={() => saves.toggle(post)}>
    <Heart size={19} fill={active ? "currentColor" : "none"} aria-hidden />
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

export function matches(p: BoardPost, query: string) {
  return [p.title, p.area, p.description, p.value, p.detail, p.itemCategory, intentLabels[p.intent],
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
  if (p.isMine && !canSaveBoardPost(p)) return p.status?.replaceAll("_", " ");
  return p.category === "sellz" ? p.itemCategory || "For sale" : intentLabels[p.intent];
}

export function Products({ posts, saves }: { posts: BoardPost[]; saves: Saves }) {
  const [limit, setLimit] = useState(24);
  const visible = posts.slice(0, limit);
  const photos = visible.filter(p => p.category !== "gigz" || p.photo);
  return <>
    {!!photos.length && <div className="mbm-products">
      {photos.map(p => <article className="mbm-product" key={p.key}>
        <Link href={detailLink(p)}>
          <span className="mbm-picture">
            {p.photo ? <Photo src={p.photo} /> : <span>{kind(p)}</span>}
          </span>
          <span className="mbm-identity">
            <span className="mbm-kicker">{kind(p)}</span>
            <strong>{p.title}</strong>
            <span className="mbm-clamp">{p.detail || p.description}</span>
          </span>
          <span className="mbm-price">
            {p.value && <b>{p.value}</b>}
            {p.area && <span><MapPin size={13} aria-hidden />{p.area}</span>}
          </span>
        </Link>
        <SavePost post={p} saves={saves} />
      </article>)}
    </div>}
    {visible.filter(p => p.category === "gigz" && !p.photo).map(p =>
      <article className="mbm-job" key={p.key}>
        <Link href={detailLink(p)}>
          <small>{p.area || kind(p)}</small>
          <strong>{p.title}</strong>
          <span>{p.value || p.detail || kind(p)}</span>
        </Link>
        <SavePost post={p} saves={saves} />
      </article>)}
    {limit < posts.length && <button className="mbm-more" type="button"
      onClick={() => setLimit(n => n + 24)}>Show more</button>}
  </>;
}

// The published gallery swaps the hero and thumbnails. Keep motion user-driven.
export function Gallery({ posts, saves, art }: { posts: BoardPost[]; saves: Saves; art: boolean }) {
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
      <h3>{art ? "In the spotlight" : "A few good finds"}</h3>
      {items.length > 1 && <div className="mbm-ctrl">
        <button type="button" aria-label="Previous listing" onClick={() => step(-1)}><ChevronLeft size={17} /></button>
        <span aria-live="polite">{String(current + 1).padStart(2, "0")}</span>
        <button type="button" aria-label="Next listing" onClick={() => step(1)}><ChevronRight size={17} /></button>
      </div>}
    </div>
    <LayoutGroup id={group}>
      <div className="mbm-gallery">
        <article className="mbm-viewer">
          <Link href={detailLink(item)}>
            {frame(item)}
            <span className="mbm-over">
              <span>{art ? "Meet the piece" : "Take a look"} <ArrowUpRight size={15} /></span>
              <span className="mbm-kicker">{kind(item)}</span>
              <strong className="mbm-clamp">{item.title}</strong>
              <span>{[item.value, item.area].filter(Boolean).join(" · ")}</span>
            </span>
          </Link>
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
