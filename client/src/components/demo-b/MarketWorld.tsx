import { useLayoutEffect, useRef, useState } from "react";
import { useSearch } from "wouter";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import AuthModal from "@/components/AuthModal";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/queryClient";
import { boardCategories, type BoardPayload, type BoardPost } from "@/lib/allBoards";
import { ListingNavigation, ListingDetail, listingPosts, type Listing } from "./MarketCards";
import { Glitz, Gigz, Houz, Mizzed } from "./MarketRooms";
import "./Market.css";

const rooms = {
  boardz: { name: "Glitz Market", asset: "glitz", board: "giftz", Body: Glitz },
  gigz: { name: "Gigz", asset: "gigz", board: "gigz", Body: Gigz },
  houz: { name: "My Hoüz", asset: "our-hauz", board: "housing", Body: Houz },
  mizzed: { name: "Mizzed Connections", asset: "mizzed", board: "mizzed", Body: Mizzed },
} as const;

type World = keyof typeof rooms;
export type Saves = {
  saved: Set<string>;
  pending: boolean;
  toggle: (post: BoardPost) => void;
};
export type RoomProps = {
  params: URLSearchParams;
  posts: Listing[];
  saves: Saves;
  mine: boolean;
  setMine: (mine: boolean) => void;
  forMember: (action: () => void) => void;
  ready: boolean;
};

function MarketFeed({ world, params }: { world: World; params: URLSearchParams }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const [auth, setAuth] = useState(false);
  const [owner, setOwner] = useState<number | null>(null);
  const mine = !!user && owner === user.id;
  const [selection, select] = useState<{ key: string; section?: string } | null>(null);
  const origin = useRef<{ button: HTMLElement; scroller: Element; top: number } | null>(null);
  function open(post: Listing, button: HTMLElement) {
    if (!origin.current) {
      const scroller = button.closest(".mobile-home__body") ?? document.documentElement;
      origin.current = { button, scroller, top: scroller.scrollTop };
    }
    select({ key: post.key, section: button.closest<HTMLElement>("[data-section]")?.dataset.section });
  }
  useLayoutEffect(() => {
    const before = origin.current;
    if (!before) return;
    before.scroller.scrollTop = selection ? 0 : before.top;
    if (!selection) {
      before.button.focus({ preventScroll: true });
      origin.current = null;
    }
  }, [selection]);
  const { board, Body } = rooms[world];
  const categories = boardCategories.filter(c => c.id === board || (world === "boardz" && c.id === "sellz"));
  // Match the main Boards query keys, including the signed-in viewer and owner scope.
  const feeds = useQueries({
    queries: categories.map(c => {
      const path = mine ? c.endpoint + "/mine" : c.endpoint;
      return {
        queryKey: [path, "all-boards", user?.id],
        queryFn: async () => {
          const payload = await (await apiRequest("GET", path)).json();
          if (!Array.isArray(c.id === "housing" ? payload?.posts : payload)) throw Error("Invalid board response");
          return payload as BoardPayload;
        },
      };
    }),
  });
  const posts = feeds.flatMap((feed, i) => feed.data
    ? listingPosts(categories[i].id, feed.data, user?.id, mine)
    : []).filter(p => !p.isDemo);
  const bookmarks = useQuery<string[]>({
    queryKey: ["/api/boards/saved", user?.id],
    queryFn: () => apiRequest("GET", "/api/boards/saved").then(r => r.json()),
    enabled: !!user,
  });
  const saved = new Set(user ? [
    ...(bookmarks.data ?? []), ...posts.filter(p => p.saved).map(p => p.key),
  ] : []);
  const save = useMutation({
    mutationFn: (p: BoardPost) => apiRequest(saved.has(p.key) ? "DELETE" : "PUT",
      `/api/boards/${p.category}/posts/${p.id}/save`),
    onSuccess: async (_, post) => {
      const paths = ["/api/boards/saved"];
      if (post.category === "sellz") paths.push("/api/sellz/saved/ids");
      const category = categories.find(c => c.id === post.category);
      if (category) paths.push(category.endpoint, category.endpoint + "/mine");
      await Promise.all(paths.map(path => client.invalidateQueries({ queryKey: [path] })));
    },
  });
  const forMember = (action: () => void) => {
    if (user) action();
    else setAuth(true);
  };
  const failed = feeds.filter(f => f.isError);
  const savedError = !!user && bookmarks.isError;
  const loading = feeds.some(f => f.isPending);
  const saves: Saves = {
    saved, pending: save.isPending || (!!user && (bookmarks.isPending || savedError)),
    toggle: post => forMember(() => save.mutate(post)),
  };
  const current = posts.find(p => p.key === selection?.key);
  return <ListingNavigation.Provider value={open}>
    {(failed.length > 0 || savedError) && <div className="mbm-notice" role="alert">
      {failed.length ? "Some posts couldn’t load." : "Saved posts couldn’t load."}
      <button type="button" onClick={() => {
        for (const feed of failed) void feed.refetch();
        if (savedError) void bookmarks.refetch();
      }}>Retry</button>
    </div>}
    {save.isError && <p className="mbm-notice" role="alert">Couldn’t update your saved posts. Try again.</p>}
    <div hidden={!!selection}>
    <Body {...{ params, posts, saves, mine, forMember }}
      setMine={show => setOwner(show && user ? user.id : null)}
      ready={!loading && !failed.length && !savedError} />
    {loading && <p className="mbm-empty" role="status">Loading posts…</p>}
    </div>
    {selection && (current
      ? <ListingDetail key={current.key} post={current} posts={posts} section={selection.section}
          saves={saves} forMember={forMember} close={() => select(null)} />
      : <div className="mbm-empty" role="status">This post is no longer available.
          <button type="button" onClick={() => select(null)}>Back to listings</button></div>)}
    {auth && <AuthModal onClose={() => setAuth(false)} />}
  </ListingNavigation.Provider>;
}

export default function MarketWorld({ world }: { world: World }) {
  const search = useSearch();
  const room = rooms[world];
  return <section className="mbm" data-market={world} aria-label={room.name}>
    <header className="mbm-brand">
      <img src={`/brand/tour/rev4/${room.asset}.webp`} alt={room.name} />
    </header>
    <MarketFeed key={world + search} world={world} params={new URLSearchParams(search)} />
  </section>;
}
