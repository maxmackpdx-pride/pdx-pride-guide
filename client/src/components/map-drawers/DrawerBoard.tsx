/**
 * Five Map Drawers — the page-two bulletin board.
 *
 * One board engine for Placez, Outzide and Afterz (ZayDark has no board,
 * by law). Board law, from Tucker's rulings:
 * - Rows are 3 small posts or 1 wide post, nothing else.
 * - Posts are overlapping PAPER SQUARES with the standard React push pin —
 *   the board loses card design on purpose.
 * - People posts pin FIRST, rides after (the data hook sorts; the board
 *   never re-sorts).
 * - Expired posts stay pinned and turn grey (Placez living-history rule).
 * - The board is endless in eights: MORE POSTS appends 8 more rows.
 */
import { useMemo, useState } from "react";
import type { RoomBoardPost } from "./hooks";

const PIN_VARS = [
  "var(--neon-cyan)",
  "var(--neon-orange)",
  "var(--neon-yellow)",
  "var(--neon-magenta)",
  "var(--acid-green)",
];

function seedOf(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}

function PushPin({ seed }: { seed: number }) {
  const color = PIN_VARS[seed % PIN_VARS.length];
  return (
    <svg className="md-pin" viewBox="0 0 40 48" width="20" height="24" aria-hidden="true">
      <path d="M20 26 L20 46" stroke="var(--z-white, #fff)" strokeWidth="3" />
      <path
        d="M8 6 L32 6 L28 22 Q20 27 12 22 Z"
        fill={color}
        stroke="rgba(0,0,0,.45)"
        strokeWidth="1"
      />
      <ellipse cx="20" cy="6" rx="12" ry="4" fill={color} />
    </svg>
  );
}

function PaperPost({ post, wide, now, onOpen }: { onOpen?: (post:RoomBoardPost)=>void; post: RoomBoardPost; wide?: boolean; now: number }) {
  const seed = seedOf(post.id);
  const tilt = ((seed % 5) - 2) * 1.4;
  const expired = post.expiresAt ? new Date(post.expiresAt).getTime() < now : false;
  return (
    <article
      className={`md-post${wide ? " md-post--wide" : ""}${expired ? " md-post--expired" : ""}`}
      style={{ transform: `rotate(${tilt}deg)` }}
    >
      <PushPin seed={seed} />
      <span className="md-post__kind">{post.people ? "PEOPLE" : post.ride ? "RIDE" : post.kind.replaceAll("_", " ")}</span>
      <strong className="md-post__title">{onOpen?<button type="button" className="md-post-open" onClick={()=>onOpen(post)}>{post.title}</button>:post.title}</strong>
      {post.body && <p className="md-post__body">{post.buddyPreference && <strong>{post.buddyPreference} · </strong>}{post.body}</p>}
      <small className="md-post__meta">
        {[post.authorName, post.placeName, post.tripDate].filter(Boolean).join(" · ")}
      </small>
      {expired && <span className="md-post__expired-tag">EXPIRED</span>}
    </article>
  );
}

type Row = { wide: boolean; posts: RoomBoardPost[] };

function packRows(posts: RoomBoardPost[]): Row[] {
  const rows: Row[] = [];
  let i = 0;
  let wantWide = false;
  while (i < posts.length) {
    if (wantWide) {
      rows.push({ wide: true, posts: [posts[i]] });
      i += 1;
    } else {
      rows.push({ wide: false, posts: posts.slice(i, i + 3) });
      i += 3;
    }
    wantWide = !wantWide;
  }
  return rows;
}

export function DrawerBoard({
  posts,
  loading,
  error,
  emptyText, onOpen,
}: {
  posts: RoomBoardPost[] | undefined;
  loading?: boolean;
  error?: boolean;
  emptyText: string; onOpen?: (post:RoomBoardPost)=>void;
}) {
  const [rowCount, setRowCount] = useState(8);
  const rows = useMemo(() => packRows(posts ?? []), [posts]);
  const now = Date.now();

  if (loading) return <p className="md-status" role="status">Loading the board…</p>;
  if (error) return <p className="md-status" role="alert">The board could not load.</p>;
  if (!rows.length) return <p className="md-status">{emptyText}</p>;

  return (
    <div className="md-board">
      {rows.slice(0, rowCount).map((row, i) => (
        <div className={`md-board__row${row.wide ? " md-board__row--wide" : ""}`} key={i}>
          {row.posts.map(post => (
            <PaperPost key={post.id} post={post} wide={row.wide} now={now} onOpen={onOpen} />
          ))}
        </div>
      ))}
      {rows.length > rowCount && (
        <button type="button" className="md-more" onClick={() => setRowCount(c => c + 8)}>
          MORE POSTS
        </button>
      )}
    </div>
  );
}
