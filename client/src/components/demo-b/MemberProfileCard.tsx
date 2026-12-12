import { lazy, Suspense, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { eventPath } from "@shared/eventSlug";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { profileQueries } from "@/components/profile/profileQueries";
import MemberCard from "@/components/profile/MemberCard";
import type { MemberProfileData } from "@/pages/profile/types";
import type { AuthUser } from "@/context/AuthContext";

const ProfileEditDrawer = lazy(()=>import("@/components/profile/ProfileEditDrawer"));

// Production card owns the public-event filter, block/report, sharing, private
// VIP roster and the adult opt-in flow. The only peer entry point is a DM, so
// Message returns to that same thread rather than starting a second one.
export default function MemberProfileCard({username,viewer,close}:{
  username:string;viewer:AuthUser;close:()=>void;
}) {
  const [editing,setEditing] = useState(false);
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
  return <>
    <MemberCard profile={data} viewerId={viewer.id} owner={owner}
      onLogin={close} onEdit={()=>setEditing(true)} onMessage={close}
      onFollow={()=>follow.mutate()} pending={follow.isPending}
      openEvent={id=>{
        const events = [...(data.activity?.hostedEvents || []),...(data.activity?.hostedEventsPast || [])];
        const event = events.find(e=>e.id===id);
        if (event) {close();navigate(eventPath(id,event.title));}
      }}/>
    {owner && editing && <Suspense fallback={<p role="status">Opening editor…</p>}>
      <ProfileEditDrawer open={editing} onOpenChange={setEditing} ownerUserId={viewer.id}/>
    </Suspense>}
  </>;
}
