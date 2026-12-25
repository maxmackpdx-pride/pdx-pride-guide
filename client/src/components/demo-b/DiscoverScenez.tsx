import { useEffect, useRef, useState } from "react";
import { activeMeetup, sceneLink, shortWhen } from "../scenez/meetingLinks";
import type { CommunityMeetup } from "@shared/community";
import "../scenez/ScenezV9.css";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowUpRight, MessageCircle } from "lucide-react";
import { Link, useLocation } from "wouter";
import type { CommunitySummary, CommunityDetail } from "@shared/community";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import { builderHref } from "./builders";
import AuthModal from "@/components/AuthModal";
import { CardHeartButton } from "@/components/CardHeartButton";
import { sceneModel, sceneTypes } from "@/components/scenez/sceneModel";
import { apiRequest } from "@/lib/queryClient";
import { closeDrawerDestination } from "@/lib/drawerRoutes";
import DiscoverSceneDetails from "./DiscoverSceneDetails";
import MemberGroups from "./MemberGroups";
import { Art, Retry, SearchBox, Tabs, useCommunities, type RoomProps } from "./DiscoverCommon";

function membership(c: CommunitySummary) {
  if (c.viewerRole) return "Open scene";
  if (c.viewerMembershipStatus === "pending") return "Request pending";
  if (c.membershipPolicy === "invite") return "By invitation";
  return c.membershipPolicy === "request" ? "Request to join" : "Join scene";
}

// Feature real groups across the three scene types. Never promote a private
// or discoverable group, and make a search reach the full directory.
function featuredScenes(scenes: CommunitySummary[]) {
  const ranked = scenes.filter(scene => scene.visibility === "public")
    .sort((a, b) => b.memberCount - a.memberCount || a.name.localeCompare(b.name));
  const picks = new Set<CommunitySummary>();
  for (const [key] of sceneTypes) {
    const match = ranked.find(scene => scene.sceneCategory === key);
    if (match) picks.add(match);
  }
  return [...new Set([...picks, ...ranked])].slice(0, 6);
}

type BoardItem = { meetup?: CommunityMeetup | null; id: number; title: string; body: string; slug: string; name: string };

function SceneBoard({ term, destination, limit, more }: {
  term: string; destination: (slug: string) => string; limit: number; more: () => void;
}) {
  const { user } = useAuth();
  const path = "/api/scenez/board/posts";
  const result = useQuery<BoardItem[]>({
    queryKey: [path, user?.id],
    queryFn: () => apiRequest("GET", path).then(response => response.json()),
    retry: false, gcTime: 0,
  });
  if (result.isPending) return <p role="status">Loading club updates…</p>;
  if (result.isError) return <Retry retry={() => void result.refetch()}>Couldn’t load the scene board.</Retry>;
  const posts = result.data.filter(p => [p.name, p.title, p.body, p.meetup?.meetingPoint, p.meetup?.arrivalCue, p.meetup?.authorName].join(" ").toLowerCase().includes(term));
  if (!posts.length) return <p role="status">{term ? "No posts match your search." : "No posts yet. Open a scene in Directory to join the conversation."}</p>;
  return <>
    <h2>Club updates</h2>
    {posts.slice(0, limit).map(post =>
      <article key={post.id} className="bdis-scene">
        <Link className="bdis-summary" href={post.meetup ? sceneLink(post.slug,{id:post.meetup.eventId,dateStart:post.meetup.dateStart}) : destination(post.slug) + "&scenePost=" + post.id} state={{fromDrawer:true}}>
          <small>{post.name}</small>
          {post.meetup ? <>
            <strong>{post.title}</strong>
            <p>Update from {post.meetup.authorName}</p>
            <p>{shortWhen(post.meetup.dateStart)} · {post.meetup.meetingPoint}</p>
            <p>{post.meetup.arrivalCue}</p>
            <span className="sc-view">View meetup</span>
          </> : <>{post.title && <strong>{post.title}</strong>}<p>{post.body}</p></>}
          {!post.meetup && <span>Read in {post.name}</span>}
        </Link>
      </article>)}
    {posts.length > limit && <button className="bdis-more" type="button" onClick={more}>More posts</button>}
  </>;
}

// Only request followed posts on demand. Leave posting and moderation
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
  if (result.isError) return <Retry retry={() => void result.refetch()}>Clubs unavailable. Your place is saved.</Retry>;
  if (!result.data) return <p role="status">Loading club news…</p>;
  if (!result.data.viewerFollowing || !result.data.posts.length) return <><p>No news yet.</p><Link className="bdis-more" href="/b?drawer=scenez&tab=directory" state={{fromDrawer:true}}>Discover</Link></>;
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
  const [path, navigate] = useLocation();
  const slug = params.get("community");
  const meetup=params.get("meetup");
  const date=params.get("date");
  const editMeetup=params.get("editMeetup")==="1";
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    const timer=window.setInterval(()=>setNow(Date.now()),30000);
    return ()=>window.clearInterval(timer);
  },[]);
  // Resolve the selection against this viewer’s list, independent of search
  // or pagination. DrawerHistory keeps the original browse surface mounted.
  const visible = (communities.data ?? []).filter(scene => scene.visibility !== "private" || (user && scene.viewerRole));
  const detail = slug && visible.find(scene => scene.slug === slug);
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => { back.current?.focus({preventScroll:true}); }, [slug]);
  function destination(next?: string) {
    const target = new URLSearchParams(params);
    if (next) target.set("community", next);
    else { target.delete("community"); target.delete("scenePost"); target.delete("meetup"); target.delete("editMeetup"); target.delete("date"); }
    return path + (target.size ? "?" + target : "");
  }
  const close = () => closeDrawerDestination(navigate, slug && meetup ? sceneLink(slug) : destination());
  const requested = params.get("tab");
  const tab = requested === "explore" ? "directory" :
    requested && ["directory", "board", "news", "chats"].includes(requested) ? requested : "featured";
  const board = tab === "board" || tab === "news" || tab === "chats";
  function choose(next: string) {
    const query = new URLSearchParams(params);
    query.set("tab", next);
    query.delete("q");
    navigate(path + "?" + query, { replace: true });
    setLimit(10);
    setSearch("");
  }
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
  const featured = tab === "featured" && !term;
  const scenes = (featured ? featuredScenes(visible) : visible).filter(scene => {
    if (tab === "directory" && category && scene.sceneCategory !== category) return false;
    if (tab === "chats" && (!scene.chat || scene.chat.mode === "off")) return false;
    if (tab === "news" && !(user && scene.viewerRole && scene.viewerFollowing)) return false;
    return [scene.name, scene.neighborhood, scene.description, scene.sceneCategory].join(" ").toLowerCase().includes(term);
  }).sort((a, b) => featured ? 0 : Number(b.viewerFollowing) - Number(a.viewerFollowing));
  const gated = !user && (tab === "chats" || tab === "news");
  return <>
    {slug ? <div className="bdis-detail" onKeyDown={event => {
      if (event.key === "Escape" && !event.defaultPrevented && !auth && event.target === event.currentTarget.ownerDocument.activeElement &&
          !(event.target as HTMLElement).closest("form, [role=dialog],select")) {
        event.stopPropagation(); close();
      }
    }}>
      <div className="bdis-tools"><button type="button" ref={back} onClick={close}><ArrowLeft size={17}/> {meetup ? "Back" : "Back to scenes"}</button></div>
      {detail ? <DiscoverSceneDetails scene={detail} key={detail.slug+":"+meetup+":"+date+":"+editMeetup} meetup={meetup} date={date} editMeetup={editMeetup} selectedPost={Number(params.get("scenePost"))} signIn={() => setAuth(true)} onFollow={scene => follow.mutate(scene)} saving={follow.isPending} />
        : communities.isPending ? <p role="status">Opening scene…</p>
        : communities.isError ? <Retry retry={() => void communities.refetch()}>Couldn’t load this scene.</Retry>
        : <p role="alert">This scene is unavailable.</p>}
      {detail && follow.isError && follow.variables.id === detail.id && <p role="alert">Couldn’t update this follow.</p>}
    </div> : <div className="bdis-scene-browse" data-scenez={board?"U107":tab==="directory"?"U106":"U41"} data-scene-tab={tab}>
    <Tabs label="Scenez" items={[["featured","Featured"],["directory","Directory"],["board","Board"]]}
      value={board ? "board" : tab} select={choose} />
    {board ? <div className="bdis-food-types" role="group" aria-label="Scene board">
      <button type="button" aria-pressed={tab === "board"} onClick={() => choose("board")}>Posts</button>
      <button type="button" aria-pressed={tab === "news"} onClick={() => choose("news")}>Following</button>
      <button type="button" aria-pressed={tab === "chats"} onClick={() => choose("chats")}><MessageCircle size={16} /> Club chats</button>
    </div> : <div className="bdis-tools">
      <h2>{term ? "Search results" : featured ? "Featured scenes" : "Directory"}</h2>
      <Link href={builderHref("scenez")} aria-label="Create a community">Create <ArrowUpRight size={17} /></Link>
    </div>}
    {gated ? <>
      <p>{tab === "chats" ? "Sign in to see your group chats in Inbox." : "Sign in to read posts from scenes you follow."}</p>
      <button className="bdis-more" type="button" onClick={() => setAuth(true)}>Sign in</button>
    </> : <>
      <SearchBox label={tab === "board" ? "Search scene posts" : tab === "chats" ? "Search chats" : "Search scenes"} value={search} onChange={value => {setSearch(value); setLimit(10);}} />
      {tab === "chats" && user && <>
        <MemberGroups key={user.id} world="scenez" term={term}/>
        <h3>Club chats</h3>
      </>}
      {tab === "board" ? <SceneBoard term={term} destination={destination} limit={limit} more={() => setLimit(n => n + 10)} /> : <>
      {tab === "directory" && <select aria-label="Scene type" value={category}
        onChange={event => { setCategory(event.target.value); setLimit(10); }}>
        <option value="">All scenes</option>
        {sceneTypes.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>}
      {communities.isPending && <p role="status">{tab==="news"?"Loading club news…":"Loading scenes…"}</p>}
      {communities.isError && <Retry retry={() => void communities.refetch()}>{tab==="news"?"Clubs unavailable. Your place is saved.":"Couldn’t load scenes."}</Retry>}
      {communities.isSuccess && !scenes.length && <p role="status">{term || (tab === "directory" && category) ? "No scenes match those filters." :
        tab === "news" ? <>No news yet. Discover clubs to follow.<button type="button" className="bdis-more" onClick={()=>choose("directory")}>Discover</button></> :
        tab === "chats" ? "No club chats available. Explore a scene to check its membership options." : "No scenes listed yet."}</p>}
      {scenes.slice(0,limit).map((scene,index) => {
        const href = destination(scene.slug);
        const model = sceneModel(scene);
        const event=scene.nextEvent;
        const live=event && activeMeetup(event,now);
        const arrival=event && !board && sceneLink(scene.slug,event);
        const joinedChat = tab === "chats" && scene.chat?.joined;
        const firstInSection = index === 0 || scene.viewerFollowing !== scenes[index - 1].viewerFollowing;
        return <div className="bdis-group" key={scene.id}>
          {firstInSection && !board && !featured && <h3>{scene.viewerFollowing ? "Your scenes" : "Directory of scenes"}</h3>}
          <article className="bdis-scene" data-layout={featured?"feature":board?"board":"directory"}>
          <Link href={live && arrival ? arrival : href} className="bdis-summary" state={{fromDrawer:true}}>
            {!board && <Art src={model.logo || model.customArt} />}
            <small>{model.kind}{scene.viewerFollowing ? " · Following" : ""}</small>
            <strong>{scene.name}</strong>
            {event && !board ? <p>{live?"In progress":event.title} · {shortWhen(event.dateStart)}</p> :
              !board && <p>{featured?scene.description:scene.neighborhood}</p>}
            {featured && <span className="sc-view">{live?"Find the group":"Open scene"}</span>}
          </Link>
          {user && scene.viewerRole ? <CardHeartButton active={scene.viewerFollowing} disabled={follow.isPending}
            aria-label={(scene.viewerFollowing ? "Unfollow " : "Follow ") + scene.name} onClick={() => follow.mutate(scene)} /> :
            <Link href={href} state={{fromDrawer:true}} className="bdis-arrow" aria-label={"How to join " + scene.name}><ArrowUpRight size={22}/></Link>}
          {follow.isError && follow.variables.id === scene.id && <Retry retry={() => follow.mutate(scene)}>Couldn’t update this follow.</Retry>}
          {live && !board && <Link className="sc-about" href={href} state={{fromDrawer:true}}>About the club</Link>}
          {tab === "news" && <SceneNews scene={scene} />}
          {board && (joinedChat ? <button type="button" className="bdis-action" onClick={event => openSheet({
            view: "chats", account: "personal", group: { kind: "COMMUNITY", id: scene.slug, title: scene.name }
          }, event.currentTarget)}><MessageCircle size={17} /> Open in Inbox{scene.chat?.unreadCount ? " · " + scene.chat.unreadCount : ""}</button> :
            <Link className="bdis-action" href={href} state={{fromDrawer:true}}>{tab === "chats" && scene.chat?.canJoin ? "View chat options" : membership(scene)} <ArrowUpRight size={16} /></Link>)}
        </article></div>;
      })}
      {scenes.length > limit && <button className="bdis-more" type="button" onClick={() => setLimit(n => n + 10)}>More scenes</button>}
      {tab === "directory" && <>
        <details className="bdis-join"><summary>How to join a scene</summary>
          <p>Open a scene to see its rules. Some groups let you join right away. Others review requests or require an invitation.</p>
        </details>
      </>}
      {featured && communities.isSuccess && scenes.length > 0 && <button className="bdis-more" type="button" onClick={() => choose("directory")}>See all scenes</button>}
      </>}
    </>}
    </div>}
    {auth && <AuthModal onClose={() => setAuth(false)} />}
  </>;
}
