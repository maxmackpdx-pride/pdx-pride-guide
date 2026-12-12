import { useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowUpRight, MessageCircle } from "lucide-react";
import { Link } from "wouter";
import type { CommunitySummary, CommunityDetail } from "@shared/community";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { builderHref } from "./builders";
import AuthModal from "@/components/AuthModal";
import { CardHeartButton } from "@/components/CardHeartButton";
import { sceneModel, sceneTypes } from "@/components/scenez/sceneModel";
import { apiRequest } from "@/lib/queryClient";
import DiscoverSceneDetails from "./DiscoverSceneDetails";
import { Art, Retry, SearchBox, Tabs, useCommunities, type RoomProps } from "./DiscoverCommon";

function membership(c: CommunitySummary) {
  if (c.viewerRole) return "Open scene";
  if (c.viewerMembershipStatus === "pending") return "Request pending";
  if (c.membershipPolicy === "invite") return "By invitation";
  return c.membershipPolicy === "request" ? "Request to join" : "Join scene";
}

// Only request posts when the member chooses News. Leave posting and moderation
// in the existing workspace, where the server checks the viewer's permissions.
function SceneNews({ scene }: { scene: CommunitySummary }) {
  const { user } = useAuth();
  const path = "/api/communities/" + encodeURIComponent(scene.slug);
  const result = useQuery<CommunityDetail>({
    queryKey: [path, user?.id],
    queryFn: () => apiRequest("GET", path).then(response => response.json()),
    enabled: !!user && !!scene.viewerRole && scene.viewerFollowing,
    staleTime: 30_000, retry: false,
  });
  if (result.isError) return <Retry retry={() => void result.refetch()}>Updates unavailable.</Retry>;
  if (!result.data) return <p role="status">Loading updates…</p>;
  if (!result.data.viewerFollowing || !result.data.posts.length) return <p>No recent posts.</p>;
  return <>{result.data.posts.slice(0, 2).map(post =>
    <div key={post.id} className="bdis-news"><strong>{post.title}</strong><p>{post.body}</p></div>)}</>;
}

export default function DiscoverScenez({ params }: RoomProps) {
  "use memo";
  const { user } = useAuth();
  const { openSheet } = useInboxSheet();
  const communities = useCommunities();
  const cache = useQueryClient();
  const [auth, setAuth] = useState(false);
  const [detail,setDetail] = useState<CommunitySummary | null>(null);
  const back = useRef<HTMLButtonElement>(null);
  const origin = useRef<{node: HTMLAnchorElement; top: number; scroller: HTMLElement | null} | null>(null);
  useLayoutEffect(() => {
    if (detail) {
      back.current?.focus({preventScroll:true});
      back.current?.scrollIntoView({block:"start"});
    } else if (origin.current) {
      const {node,top,scroller} = origin.current;
      if (scroller) scroller.scrollTop = top;
      if (node.isConnected) node.focus({preventScroll:true});
      origin.current = null;
    }
  },[detail]);
  function open(event: MouseEvent<HTMLAnchorElement>, scene: CommunitySummary) {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    const node = event.currentTarget;
    const scroller = node.closest<HTMLElement>(".mobile-home__body");
    origin.current = {node,scroller,top:scroller?.scrollTop || 0};
    setDetail(scene);
  }
  const [tab, setTab] = useState(["news", "chats"].includes(params.get("tab") || "") ? params.get("tab")! : "explore");
  const [search, setSearch] = useState(params.get("q") || "");
  const [category, setCategory] = useState("");
  const [limit, setLimit] = useState(10);
  const follow = useMutation({
    mutationFn: (scene: CommunitySummary) =>
      apiRequest("PUT", "/api/communities/" + encodeURIComponent(scene.slug) + "/follow", { following: !scene.viewerFollowing }),
    onSuccess: async (_, scene) => {
      await Promise.all([cache.invalidateQueries({ queryKey: ["/api/communities"] }),
        cache.invalidateQueries({ queryKey: ["/api/hub/feed"] }),
        cache.invalidateQueries({ queryKey: ["/api/hub/feed/head"] }),
        cache.invalidateQueries({ queryKey: ["/api/communities/" + encodeURIComponent(scene.slug)] })]);
    },
  });
  const term = search.trim().toLowerCase();
  const scenes = (communities.data ?? []).filter(scene => {
    if (scene.visibility === "private" && !(user && scene.viewerRole)) return false;
    if (tab === "explore" && category && scene.sceneCategory !== category) return false;
    if (tab === "chats" && (!scene.chat || scene.chat.mode === "off")) return false;
    if (tab === "news" && !(user && scene.viewerRole && scene.viewerFollowing)) return false;
    return [scene.name, scene.neighborhood, scene.description, scene.sceneCategory].join(" ").toLowerCase().includes(term);
  }).sort((a, b) => Number(b.viewerFollowing) - Number(a.viewerFollowing));
  const gated = !user && tab !== "explore";
  return <>
    {detail && <div className="bdis-detail" onKeyDown={event => {
      if (event.key === "Escape" && !event.defaultPrevented && !auth && event.target === event.currentTarget.ownerDocument.activeElement &&
          !(event.target as HTMLElement).closest("form, [role=dialog],select")) {
        event.stopPropagation(); setDetail(null);
      }
    }}>
      <div className="bdis-tools"><button type="button" ref={back} onClick={() => setDetail(null)}><ArrowLeft size={17}/> Back to scenes</button></div>
      <DiscoverSceneDetails scene={detail} signIn={() => setAuth(true)} onFollow={scene => follow.mutate(scene)} saving={follow.isPending} />
      {follow.isError && follow.variables.id === detail.id && <p role="alert">Couldn’t update this follow.</p>}
    </div>}
    <div className="bdis-scene-browse" hidden={!!detail}>
    <Tabs label="Scenez" items={[["explore","Explore"],["chats","Chats"],["news","News"]]} value={tab}
      select={next => {setTab(next);setLimit(10);setSearch("");}} />
    {tab === "explore" ? <div className="bdis-tools">
      <h2>Find your scene</h2>
      <Link href={builderHref("scenez")} aria-label="Create a community">Create <ArrowUpRight size={17} /></Link>
    </div> : <h2>{tab === "chats" ? "Club rooms" : "Scene updates"}</h2>}
    {gated ? <>
      <p>{tab === "chats" ? "Sign in to see your group chats in Inbox." : "Sign in to read posts from scenes you follow."}</p>
      <button className="bdis-more" type="button" onClick={() => setAuth(true)}>Sign in</button>
    </> : <>
      <SearchBox label="Search scenes" value={search} onChange={value => {setSearch(value); setLimit(10);}} />
      {tab === "explore" && <select aria-label="Scene type" value={category}
        onChange={event => { setCategory(event.target.value); setLimit(10); }}>
        <option value="">All scenes</option>
        {sceneTypes.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>}
      {communities.isPending && <p role="status">Loading scenes…</p>}
      {communities.isError && <Retry retry={() => void communities.refetch()}>Couldn’t load scenes.</Retry>}
      {communities.isSuccess && !scenes.length && <p role="status">{term || (tab === "explore" && category) ? "No scenes match those filters." :
        tab === "news" ? "Join a scene and follow its feed to see updates here." :
        tab === "chats" ? "No rooms available. Explore a scene to check its membership options." : "No scenes listed yet."}</p>}
      {scenes.slice(0,limit).map((scene,index) => {
        const href = "/z/" + encodeURIComponent(scene.slug);
        const model = sceneModel(scene);
        const joinedChat = tab === "chats" && scene.chat?.joined;
        const firstInSection = index === 0 || scene.viewerFollowing !== scenes[index - 1].viewerFollowing;
        return <div className="bdis-group" key={scene.id}>
          {firstInSection && tab === "explore" && <h3>{scene.viewerFollowing ? "Your scenes" : "Directory of scenes"}</h3>}
          <article className="bdis-scene">
          <Link href={href} className="bdis-summary" onClick={event => open(event,scene)}>
            {tab === "explore" && <Art src={model.logo || model.customArt} />}
            <small>{model.kind}{scene.viewerFollowing ? " · Following" : ""}</small>
            <strong>{scene.name}</strong>
            {tab === "explore" && <p>{scene.description}</p>}
            <span>{scene.neighborhood && scene.neighborhood + " · "}{scene.memberCount} {scene.memberCount === 1 ? "member" : "members"}</span>
          </Link>
          {user && scene.viewerRole ? <CardHeartButton active={scene.viewerFollowing} disabled={follow.isPending}
            aria-label={(scene.viewerFollowing ? "Unfollow " : "Follow ") + scene.name} onClick={() => follow.mutate(scene)} /> :
            <Link href={href} onClick={event => open(event,scene)} className="bdis-arrow" aria-label={"How to join " + scene.name}><ArrowUpRight size={22}/></Link>}
          {follow.isError && follow.variables.id === scene.id && <Retry retry={() => follow.mutate(scene)}>Couldn’t update this follow.</Retry>}
          {tab === "news" && <SceneNews scene={scene} />}
          {joinedChat ? <button type="button" className="bdis-action" onClick={event => openSheet({
            view: "chats", account: "personal", group: { kind: "COMMUNITY", id: scene.slug, title: scene.name }
          }, event.currentTarget)}><MessageCircle size={17} /> Open in Inbox{scene.chat?.unreadCount ? " · " + scene.chat.unreadCount : ""}</button> :
            <Link className="bdis-action" href={href} onClick={event => open(event,scene)}>{tab === "chats" && scene.chat?.canJoin ? "View chat options" : membership(scene)} <ArrowUpRight size={16} /></Link>}
        </article></div>;
      })}
      {scenes.length > limit && <button className="bdis-more" type="button" onClick={() => setLimit(n => n + 10)}>More scenes</button>}
      {tab === "explore" && <>
        <details className="bdis-join"><summary>How to join a scene</summary>
          <p>Open a scene to see its rules. Some groups let you join right away. Others review requests or require an invitation.</p>
        </details>
      </>}
    </>}
    </div>
    {auth && <AuthModal onClose={() => setAuth(false)} />}
  </>;
}
