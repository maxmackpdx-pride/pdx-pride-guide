import { DrawerCard } from "@/components/cards/CardStage";
import { lazy, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { selectedBoardPost, boardListHref } from "@/lib/boardRoom";
import { closeDrawerDestination } from "@/lib/drawerRoutes";
import { roomPath } from "@shared/discoveryRooms";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import AuthModal from "@/components/AuthModal";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/queryClient";
import { boardCategories, type BoardPayload, type BoardPost } from "@/lib/allBoards";
import { ListingNavigation, ListingDetail, listingPosts, detailLink, type Listing } from "./MarketCards";
import { Glitz, Gigz, Houz, Mizzed } from "./MarketRooms";
import "./Market.css";

const BoardDrawerPost = lazy(() => import("./BoardDrawerPost"));
const rooms = {
  boardz: { name: "Glitz Market", asset: "glitz", board: "giftz", Body: Glitz },
  gigz: { name: "Gigz", asset: "gigz", board: "gigz", Body: Gigz },
  houz: { name: "HAÜZ", asset: "our-hauz", board: "housing", Body: Houz },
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
  const [owner, setOwner] = useState<number | null>(params.get("mine") === "1" && user ? user.id : null);
  const [, navigate] = useLocation();
  const mine = !!user && (world === "mizzed" ? params.get("mine") === "1" : owner === user.id);
  const expired = world === "mizzed" && !mine && params.get("status") === "expired";
  const selection = selectedBoardPost(params);
  function open(post: Listing, button: HTMLElement) {
    const art = button.closest("[data-section=artitz]");
    const destination = world === "mizzed" && user
      ? "/b?drawer=hub&tab=mizzed&board=mizzed&post=" + encodeURIComponent(post.key)
      : detailLink(post);
    const href = destination + "&listing=1" + (art ? "&art=1" : "")
      + (mine ? "&mine=1" : expired ? "&status=expired" : params.get("saved") === "1" ? "&saved=1" : "");
    navigate(href, {state: {fromDrawer:true}});
  }
  function close() {
    if (selection) closeDrawerDestination(navigate, boardListHref(params, selection.category));
  }
  const { board, Body } = rooms[world];
  const categories = boardCategories.filter(c => c.id === board || (world === "boardz" && c.id === "sellz"));
  // Match the main Boards query keys, including the signed-in viewer and owner scope.
  const feeds = useQueries({
    queries: categories.map(c => {
      const path = mine ? c.endpoint + "/mine" : c.endpoint;
      return {
        queryKey: [path, "all-boards", user?.id, ...(expired ? ["expired"] : [])],
        queryFn: async () => {
          const payload = await (await apiRequest("GET", expired ? path + "?status=expired" : path)).json();
          if (!Array.isArray(c.id === "housing" ? payload?.posts : payload)) throw Error("Invalid board response");
          return payload as BoardPayload;
        },
      };
    }),
  });
  const posts = feeds.flatMap((feed, i) => feed.data
    ? listingPosts(categories[i].id, feed.data, user?.id, mine, expired)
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
  const savedOnly = params.get("saved") === "1";
  const loading = feeds.some(f => f.isPending) || (savedOnly && bookmarks.isPending);
  const visible = savedOnly && (world === "houz" || world === "mizzed") ? posts.filter(p => saved.has(p.key)) : posts;
  const saves: Saves = {
    saved, pending: save.isPending || (!!user && (bookmarks.isPending || savedError)),
    toggle: post => forMember(() => save.mutate(post)),
  };
  const current = posts.find(p => p.category === selection?.category && p.id === selection.id);
  // Detail replaces the tab panel, so it needs its own market accent.
  const marketSection = current?.category === "sellz"
    ? (params.get("art") === "1" ? "artitz" : "sellz")
    : current?.category === "giftz" ? "giftz" : undefined;
  const restricted = mine || savedOnly;
  const heading = mine ? "My posts" : "Saved";
  const listing = current && <ListingDetail key={current.key} post={current} posts={posts}
    section={marketSection} saves={saves} forMember={forMember} close={close} />;
  return <ListingNavigation.Provider value={open}>
    {(failed.length > 0 || savedError) && <div className="mbm-notice" role="alert">
      {failed.length ? world === "mizzed" ? "Board unavailable. Your place is saved." : "Some posts couldn’t load." : "Saved posts couldn’t load."}
      <button type="button" onClick={() => {
        for (const feed of failed) void feed.refetch();
        if (savedError) void bookmarks.refetch();
      }}>{world === "mizzed" ? "Try again" : "Retry"}</button>
    </div>}
    {save.isError && <p className="mbm-notice" role="alert">Couldn’t update your saved posts. Try again.</p>}
    {!selection && <>
    {restricted && (world === "houz" || world === "mizzed") && <div className="mbm-back">
      <button type="button" onClick={() => closeDrawerDestination(navigate, roomPath(world))}>Back</button>
      <h3>{heading}</h3>
    </div>}
    <Body {...{ params, posts: visible, saves, mine, forMember }}
      setMine={show => setOwner(show && user ? user.id : null)}
      ready={!loading && !failed.length && !savedError} />
    {loading && <p className="mbm-empty" role="status">{world === "mizzed" ? "Loading the board…" : "Loading posts…"}</p>}
    </>}
    {selection && (current
      ? world === "boardz" || world === "mizzed" ? listing
        : <DrawerCard label={rooms[world].name} onClose={close} market={world}>{listing}</DrawerCard>
      : loading ? <p className="mbm-empty" role="status">Loading post…</p>
      : selection.category === "mizzed" ? <BoardDrawerPost params={params} {...selection} />
      : <div className="mbm-empty" role="status">This post is no longer available.
          <button type="button" onClick={close}>Back to listings</button></div>)}
    {auth && <AuthModal onClose={() => setAuth(false)} />}
  </ListingNavigation.Provider>;
}

export default function MarketWorld({ world }: { world: World }) {
  const search = useSearch();
  const room = rooms[world];
  const params = new URLSearchParams(search);
  const {user, loading} = useAuth();
  const [, navigate] = useLocation();
  if (!user && (params.get("mine") === "1" || params.get("saved") === "1")) {
    if (loading) return <p role="status">Checking your account…</p>;
    return <AuthModal onClose={reason => {
      if (reason !== "success") closeDrawerDestination(navigate, roomPath(world, params));
    }} />;
  }
  return <section className="mbm" data-market={world} aria-label={room.name}>
    {!(world === "mizzed" && selectedBoardPost(params)) && <header className="mbm-brand">
      <img src={`/brand/tour/rev4/${room.asset}.webp`} alt={room.name} />
    </header>}
    <MarketFeed key={user?.id ?? "guest"} world={world} params={params} />
  </section>;
}
