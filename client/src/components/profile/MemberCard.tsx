import VipOptions, { useVipList } from "@/components/afterz/VipOptions";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, MapPin, MessageCircle, Plus, Star } from "lucide-react";
import ZLineIcon from "@/components/ZLineIcon";
import { Link } from "wouter";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { copyTextToClipboard } from "@/lib/copyText";
import { coverCropToImgStyle } from "@/lib/coverCrop";
import { useToast } from "@/hooks/use-toast";
import { fmtEventWhen, parseSocialLinks, socialCardsFor } from "@/pages/profile/helpers";
import type { MemberProfileData, ProfileEvent } from "@/pages/profile/types";
import UserAvatar from "@/components/UserAvatar";
import BlockMemberButton from "./BlockMemberButton";
import ReportAccount from "./ReportAccount";
import SendProfile from "./SendProfile";
import ShareZayDark from "./ShareZayDark";
import "./member-card.css";

type Props = {
  profile: MemberProfileData;
  viewerId?: number;
  owner: boolean;
  pending: boolean;
  onLogin: () => void;
  onMessage: () => void;
  onEdit: () => void;
  onFollow: () => void;
  openEvent: (id: number) => void;
};

function VipToggle({viewer, target}: {viewer: number; target: number}) {
  const cache = useQueryClient();
  const {toast} = useToast();
  const key = ["/api/afterz/vip", viewer];
  const roster = useVipList(viewer);
  const member = roster.data?.members.find(person => person.id === target);
  const active = !!member;
  const toggle = useMutation({
    mutationFn: () => apiRequest(active ? "DELETE" : "PUT", "/api/afterz/vip/"+target, {}),
    onSuccess: async () => {
      toast({title: active ? "Removed from Afterz VIP" : "Saved to your Afterz VIP list"});
      await cache.invalidateQueries({queryKey:key});
    },
    onError: error => toast({title: parseApiError(error, "Couldn’t update Afterz VIP"),variant:"destructive"}),
  });
  if (roster.isError) return <button className="mc-action az-vip-toggle" type="button" onClick={()=>void roster.refetch()}>Retry Afterz VIP</button>;
  return <><button className="mc-action az-vip-toggle" type="button" aria-pressed={active} disabled={!roster.data || toggle.isPending}
    onClick={()=>toggle.mutate()}><Star size={17} fill={active?"currentColor":"none"}/>{active?"Remove from Afterz VIP":"Add to Afterz VIP"}</button>
    {member && <VipOptions account={viewer} member={member}/>}</>;
}

function Hosted({events,openEvent}: {events:ProfileEvent[];openEvent:Props["openEvent"]}) {
  return <ul className="mc-events">{events.map(e=><li key={e.id}>
    <button type="button" onClick={()=>openEvent(e.id)}>
      {e.posterImageUrl ? <img src={e.posterImageUrl} loading="lazy" alt=""/> : <CalendarDays size={24} aria-hidden/>}
      <strong>{e.title}</strong>
      <span>{[fmtEventWhen(e.dateStart),e.venueName].filter(Boolean).join(" · ")}</span>
    </button>
  </li>)}</ul>;
}

export default function MemberCard({profile:p,viewerId,owner,pending,onLogin,onMessage,onEdit,onFollow,openEvent}:Props) {
  const {toast} = useToast();
  const blocked = !!p.blockStatus?.interactionBlocked;
  const path = "/u/"+encodeURIComponent(p.username);
  const url = window.location.origin+path;
  const socials = socialCardsFor(parseSocialLinks(p.socialLinks));
  // The owner's full profile can include private host assignments. The card
  // only shows public listings and the curated historical poster archive.
  const published = (e:ProfileEvent) => e.publicListing===1 || (e.id<0 && e.publicListing==null);
  const current = p.activity?.hostedEvents?.filter(published) || [];
  const past = p.activity?.hostedEventsPast?.filter(published) || [];
  const external = async () => {
    if (navigator.share) {
      try {await navigator.share({title:"@"+p.username+" on Zaylist",url});return;}
      catch (err) {if (err instanceof Error && err.name==="AbortError") return;}
    }
    toast({title:await copyTextToClipboard(url)?"Public profile link copied":"Couldn’t copy the profile link"});
  };
  return <article className="mc" aria-labelledby="mc-handle">
    <div className="mc-cover" aria-hidden>
      {p.coverImageUrl && <img src={p.coverImageUrl} alt="" style={coverCropToImgStyle(p.coverCrop)}/>}
    </div>
    <div className="mc-body">
      <UserAvatar className="mc-face" size={128} photoUrl={p.photoUrl} displayName={p.displayName}
        username={p.username} avatarChoice={p.avatarChoice} shimmer={false}/>
      <h1 id="mc-handle">@{p.username}</h1>
      {!blocked && !!p.identityAnswers?.length && <div className="mc-town">{p.identityAnswers.join(" · ")}</div>}
      {p.location && <div className="mc-town"><MapPin aria-hidden size={15}/>{p.location}</div>}
      {socials.length>0 && <nav className="mc-social" aria-label="Social links">{socials.map(({platform,href})=>
        <a key={platform.key} href={href} target="_blank" rel="noopener noreferrer">{platform.label}</a>)}</nav>}
      {owner ? <div className="mc-main"><button type="button" onClick={onEdit}>Edit profile</button></div> :
        blocked ? <p>Contact unavailable</p> :
        <div className="mc-main">
          <button type="button" onClick={viewerId?onMessage:onLogin}><MessageCircle aria-hidden size={17}/>Message</button>
          <button type="button" aria-pressed={!!p.isFollowing} disabled={pending} onClick={viewerId?onFollow:onLogin}>
            {p.isFollowing ? <Check size={18}/> : <Plus size={18}/>}{p.isFollowing?"Following":"Follow"}
          </button>
        </div>}
      {!blocked && <div className="mc-tools">
        {viewerId && p.id && !owner && <VipToggle viewer={viewerId} target={p.id}/>}
        {viewerId && p.id && <ShareZayDark recipientId={p.id} username={p.username}/>}
        {viewerId && <SendProfile username={p.username} url={url}/>}
        <button className="mc-action" type="button" onClick={external}><ZLineIcon name="share" size={20}/>Share off-platform</button>
      </div>}
      {current.length>0 && <section className="mc-hosting"><h2>Hosting</h2><Hosted events={current} openEvent={openEvent}/></section>}
      {past.length>0 && <details className="mc-history"><summary>Past public events · {past.length}</summary>
        <Hosted events={past} openEvent={openEvent}/></details>}
      <footer>
        <Link href={path+"?view=full"}>More about {p.displayName || "@"+p.username}</Link>
        {viewerId && !owner && !p.viewerIsAdmin && <details><summary>Safety</summary>
          <ReportAccount username={p.username}/><BlockMemberButton username={p.username} blocked={!!p.blockStatus?.blockedByViewer}/>
        </details>}
      </footer>
    </div>
  </article>;
}
