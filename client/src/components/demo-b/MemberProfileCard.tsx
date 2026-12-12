import { builderHref } from "./builders";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { CalendarDays } from "lucide-react";
import type { PeopleFollowingPayload } from "@shared/peopleHub";
import { placePath } from "@shared/placeSlug";
import { eventPath } from "@shared/eventSlug";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { profileQueries } from "@/components/profile/profileQueries";
import MemberCard from "@/components/profile/MemberCard";
import type { MemberProfileData } from "@/pages/profile/types";
import type { AuthUser } from "@/context/AuthContext";

// A public Top 8 can include both places and people. Limit people to
// current contacts returned for the viewer. A name alone is not a grant.
function Favorites({data,viewer}:{data:MemberProfileData;viewer:number}) {
  const favorites = data.top8?.slice(0,8) || [];
  const following = useQuery<PeopleFollowingPayload>({
    queryKey:["/api/users/me/people/following",viewer],
    queryFn:()=>apiRequest("GET","/api/users/me/people/following").then(r=>r.json()),
    enabled:favorites.some(item=>item.kind==="user"), staleTime:0, retry:false,
  });
  const contacts = following.isSuccess && following.isFetchedAfterMount ? following.data.people : [];
  const visible = favorites.filter(item=>item.kind==="place" ||
    contacts.some(p=>p.id===item.id && p.isFollowing && p.username===item.username));
  if (!visible.length) return null;
  return <details><summary>Top 8</summary>
    {visible.map(item=>item.kind==="user" ?
      <Link key={"u"+item.id} href={"/u/"+encodeURIComponent(item.username)}>@{item.username}</Link> :
      <Link key={"p"+item.id} href={placePath(item.id,item.name)}>{item.name}</Link>)}
  </details>;
}

// Production card owns the public-event filter, block/report, sharing, private
// VIP roster and the adult opt-in flow. The only peer entry point is a DM, so
// Message returns to that same thread rather than starting a second one.
export default function MemberProfileCard({username,viewer,close}:{
  username:string;viewer:AuthUser;close:()=>void;
}) {
  const [,navigate] = useLocation();
  const cache = useQueryClient();
  const {toast} = useToast();
  const key = profileQueries.projection(username,viewer.id);
  const path = "/api/users/"+encodeURIComponent(username);
  const profile = useQuery<MemberProfileData>({
    queryKey:key, queryFn:async()=> (await apiRequest("GET",path)).json(),
    staleTime:0, refetchOnMount:"always", retry:false,
  });
  const data = profile.data;
  const follow = useMutation({
    mutationFn:()=>apiRequest(data?.isFollowing?"DELETE":"POST",path+"/follow"),
    onSuccess:async()=>{
      await Promise.all([key,["/api/hub/feed"],["/api/hub/feed/head"]].map(queryKey=>cache.invalidateQueries({queryKey})));
    },
    onError:error=>toast({title:parseApiError(error,"Could not update follow"),variant:"destructive"}),
  });
  if (profile.isError) return <p role="alert">Profile unavailable. <button type="button" onClick={()=>void profile.refetch()}>Retry</button></p>;
  if (!data || !profile.isFetchedAfterMount) return <p role="status">Loading profile…</p>;
  const owner = !!data.isOwner && viewer.username.toLowerCase()===data.username.toLowerCase();
  const blocked = !!data.blockStatus?.interactionBlocked;
  const name = !blocked && data.displayName?.trim();
  // HUB rows are already restricted to live, public updates by getPublicProfile.
  // Never reconstruct them from other posts, private RSVPs or Mizzed replies.
  const posts = blocked ? [] : data.boardPosts?.filter(post=>post.contentType==="HUB") || [];
  const publicEvents = data.activity?.hostedEvents?.some(event=>event.publicListing===1);
  return <div className="bp-layout" data-owner={owner || undefined} data-named={!!name || undefined}>
    <MemberCard profile={data} viewerId={viewer.id} owner={owner}
      onLogin={close} onEdit={()=>{close();navigate(builderHref("profile"));}} onMessage={close}
      onFollow={()=>follow.mutate()} pending={follow.isPending}
      openEvent={id=>{
        const events = [...(data.activity?.hostedEvents || []),...(data.activity?.hostedEventsPast || [])];
        const event = events.find(e=>e.id===id);
        if (event) {
          close();
          navigate(id<0 ? "/u/"+encodeURIComponent(data.username)+"?view=full" : eventPath(id,event.title));
        }
      }}/>
    {name && <strong className="bp-name">{name}</strong>}
    {!blocked && (data.bio || data.pronouns || data.talents?.length) ? <div className="bp-about">
      {data.pronouns && <small>{data.pronouns}</small>}
      {data.bio && <p>{data.bio}</p>}
      {!!data.talents?.length && <small>{data.talents.join(" · ")}</small>}
    </div> : null}
    {owner && <Link className="bp-schedule" href="/schedule"><CalendarDays size={17} aria-hidden/>My schedule</Link>}
    {!blocked && <section className="bp-updates" aria-label="Public activity">
      {!publicEvents && <p>No upcoming public events.</p>}
      {!!data.top8?.length && <Favorites data={data} viewer={viewer.id}/>}
      {!!posts.length && <details><summary>Public posts</summary>
        {posts.map(post=><p key={post.id}>{post.text}</p>)}
      </details>}
    </section>}
  </div>;
}
