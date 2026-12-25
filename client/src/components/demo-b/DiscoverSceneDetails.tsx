import { meetingNotice } from "../scenez/meetingTime";
import { MeetupDetails, MeetupEditor } from "../scenez/SceneMeetup";
import { shortWhen, sceneLink, selectMeeting } from "../scenez/meetingLinks";
import { useLocation } from "wouter";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { Link } from "wouter";
import type { CommunityDetail, CommunitySummary } from "@shared/community";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import CommunityPageInvitation from "@/components/CommunityPageInvitation";
import CommunityChatControls from "@/components/CommunityChatControls";
import { sceneModel } from "@/components/scenez/sceneModel";
import type { Business } from "@/pages/Directory";
import { visiblePlace } from "@/components/placez/discoveryListing";
import { Art, Retry } from "./DiscoverCommon";

type Props = {
  meetup:string|null;date:string|null;editMeetup:boolean;selectedPost?: number; scene: CommunitySummary; signIn: () => void; onFollow: (scene: CommunitySummary) => void; saving: boolean;
};

export default function DiscoverSceneDetails({ meetup,date,editMeetup,selectedPost, scene, signIn, onFollow, saving }: Props) {
  "use memo";
  const { user } = useAuth();
  const cache = useQueryClient();
  const [,navigate]=useLocation();
  const board=()=>navigate("/b?drawer=scenez&tab=board",{replace:true});
  const club=()=>navigate(sceneLink(scene.slug),{replace:true});
  const [limit,setLimit] = useState(4);
  const href = "/z/" + encodeURIComponent(scene.slug);
  const path = "/api/communities/" + encodeURIComponent(scene.slug);
  const queryKey = [path, user?.id];
  const detail = useQuery<CommunityDetail>({
    queryKey, staleTime:0,refetchOnMount:"always",gcTime:0, queryFn:() => apiRequest("GET",path).then(response => response.json()), retry:false,
  });
  // A migrated scene can reference its own former "group" listing.
  // Only expose real public venues here, never a link back to this scene.
  const placeId = detail.data?.sourcePlaceId;
  const place = useQuery<Business | null>({
    queryKey: ["/api/directory",placeId,user?.id], enabled: !!placeId, staleTime:30_000, retry:false,
    queryFn: () => apiRequest("GET","/api/directory/"+placeId).then(response => response.json()),
  });
  const join = useMutation({
    mutationFn: async () => (await apiRequest("POST",path + "/join",{})).json() as Promise<CommunityDetail>,
    onSuccess: result => {
      cache.setQueryData(queryKey,result);
      for (const key of ["/api/communities", "/api/chats/mine", "/api/card-notifications","/api/hub/feed","/api/hub/feed/head"]) {
        void cache.invalidateQueries({queryKey:[key]});
      }
    },
    retry:false, gcTime:0,
  });
  const group = detail.data;
  if (detail.isError) return <Retry retry={() => void detail.refetch()}>This scene couldn’t load.</Retry>;
  if (!group || !detail.isFetchedAfterMount) return <p role="status">Opening {scene.name}…</p>;
  if (group.visibility === "private" && !(user && group.viewerRole)) return <p role="alert">Private scene.</p>;
  const model = sceneModel(group);
  const selected = group.posts.find(post => post.id === selectedPost);
  const upcoming = group.events.upcoming;
  const notice = upcoming.map(meetingNotice).find(Boolean);
  const pending = group.viewerMembershipStatus === "pending";
  const blocked = group.viewerMembershipStatus === "removed" || group.viewerMembershipStatus === "rejected";
  if(meetup!==null){
    const meeting=selectMeeting(upcoming,meetup,date);
    if(!meeting)return <><p role="status">This meetup is unavailable.</p><button className="bdis-more" onClick={club}>Back to club</button></>;
    const canEdit=!!(user && group.canManage && meeting.canUpdateMeetup);
    if(editMeetup){
      if(!canEdit)return <><p role="alert">You can’t edit this meetup.</p><button className="bdis-more" type="button" onClick={club}>Back to club</button></>;
      return <MeetupEditor scene={group} meeting={meeting} onBack={club} onPosted={board}/>;
    }
    return <MeetupDetails scene={group} meeting={meeting} onBoard={board}
      onEdit={canEdit?()=>navigate(sceneLink(scene.slug,meeting,true),{state:{fromDrawer:true}}):undefined}/>;
  }
  return <article className="bdis-scene-detail" data-scenez="U104">
    <div>
      <small>{model.kind}{group.canManage?" / Organizer":group.viewerRole?" / Member":""}</small>
      <h2>{group.name}</h2>
      {group.neighborhood && <p>{group.neighborhood}</p>}
    </div>
    <Art src={model.logo || model.customArt} />
    {!!selectedPost && <section className="bdis-board" aria-label="Selected post">
      {selected ? <><h3>{selected.title || "Scene post"}</h3><p>{selected.body}</p></> :
        <p role="status">That post is no longer on this board.</p>}
    </section>}
    <p>{group.description}</p>
    {!!upcoming.length && <section className="bdis-board sc-upcoming">
      <h3>Upcoming meetups</h3>
      {upcoming.map(event => <div key={event.id+event.dateStart}>
        <Link className="sc-meet-link" href={sceneLink(group.slug,event)} state={{fromDrawer:true}}>
          <strong>{event.title}</strong><time>{shortWhen(event.dateStart)}</time>
          <p>{meetingNotice(event)?.meetingPoint || event.venueName}</p>
        </Link>
        {user && group.canManage && event.canUpdateMeetup && <Link className="sc-edit"
          href={sceneLink(group.slug,event,true)} state={{fromDrawer:true}}>Update the meetup</Link>}
      </div>)}
      <Link href="/b?drawer=scenez&tab=board" state={{fromDrawer:true}} className="sc-meet-link">
        <strong>Club updates</strong><p>{notice?.authorName ?
          notice.authorName+" posted the meeting point.":"Open the board"}</p>
      </Link>
    </section>}
    {!!group.rules.length && <details open={!group.viewerRole}>
      <summary>Group rules</summary>
      <ol>{group.rules.map((rule,i) => <li key={i}>{rule}</li>)}</ol>
    </details>}
    {user && group.viewerRole ? <>
      <p role="status">{group.canManage ? "You manage this scene." : "You’re a member."}</p>
      <button type="button" disabled={saving} aria-pressed={group.viewerFollowing} onClick={() => onFollow(group)}>
        {group.viewerFollowing ? "Unfollow updates" : "Follow updates"}
      </button>
    </> : pending ? <p role="status">Request pending. This group reviews new members.</p> :
      blocked ? <p>Contact a group moderator about your membership.</p> :
      group.membershipPolicy === "invite" ? <p>Membership is by invitation.</p> :
      <button type="button" className="bdis-primary" disabled={join.isPending}
        onClick={() => user ? join.mutate() : signIn()}>
        {join.isPending ? "Sending…" : group.membershipPolicy === "request" ? "Request to join" : "Join scene"}
      </button>}
    {join.isError && <p role="alert">{parseApiError(join.error,"Join request failed. Please try again.")}</p>}
    {user && (group.chat?.joined || group.chat?.canJoin || group.viewerRole === "owner") &&
      <CommunityChatControls community={group} />}
    {group.posts.length > (selected ? 1 : 0) && <section className="bdis-board">
      <h3>On the board</h3>
      {group.posts.filter(post => post.id !== selectedPost).slice(0,limit).map(post => <div key={post.id}>
        <strong>{post.title}</strong><p>{post.body}</p>
      </div>)}
      {group.posts.length > limit + (selected ? 1 : 0) && <button type="button" onClick={() => setLimit(n => n + 4)}>More posts</button>}
    </section>}
    {place.data && place.data.id === placeId && visiblePlace(place.data) && <Link className="bdis-more" href={`/directory/${group.sourcePlaceId}`} state={{fromDrawer:true}}>
      View linked place
    </Link>}
    <Link href={href} state={{fromDrawer:true}} className="bdis-more">
      {group.canManage ? "Open moderator desk and posts" : group.viewerRole ? "Post or reply in this scene" : "Full scene page"}
      <ArrowUpRight size={16} />
    </Link>
    <CommunityPageInvitation community={group} />
  </article>;
}
