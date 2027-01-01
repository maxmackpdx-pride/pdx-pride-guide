import { useState } from "react";
import { confirmSheet } from "@/components/ConfirmSheet";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Camera, Check, ChevronDown, Globe, Image, Link2, LockKeyhole, Palette } from "lucide-react";
import { Link } from "wouter";
import { roomPath } from "@shared/discoveryRooms";
import { AVATAR_EMOJI_OPTIONS } from "@shared/avatarRings";
import { formatUsernameChangeDate, normalizeUsername, usernameChangeEligibility } from "@shared/username";
import type { PeopleFollowingPayload } from "@shared/peopleHub";
import { type AuthUser, useAuth } from "@/context/AuthContext";
import AuthModal from "@/components/AuthModal";
import AvatarChoiceIcon from "@/components/AvatarChoiceIcon";
import AvatarEditor from "@/components/AvatarEditor";
import CoverEditor from "@/components/CoverEditor";
import UserAvatar from "@/components/UserAvatar";
import ShareZayDark from "@/components/profile/ShareZayDark";
import { profileQueries } from "@/components/profile/profileQueries";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { coverCropToImgStyle } from "@/lib/coverCrop";
import { SOCIAL_PLATFORMS, parseSocialLinks } from "@/pages/profile/helpers";
import type { MemberProfileData } from "@/pages/profile/types";
import { builderHref, useBuilderClose } from "./builders";
import DiscoveryIdentityEditor from "@/components/profile/DiscoveryIdentityEditor";
import "./ProfileBuilder.css";

type Props = { onClose: () => void };
type Mode = "public" | "artist" | "private";

function SignIn() {
  const [login, setLogin] = useState<"login" | "register" | null>(null);
  return <div className="pbuild">
    <h2>Make it yours</h2>
    <p>Sign in to edit your profile, photos and public links.</p>
    <button type="button" className="pbuild-primary" onClick={()=>setLogin("login")}>Sign in</button>
    <button type="button" className="pbuild-link" onClick={()=>setLogin("register")}>Create an account</button>
    {login && <AuthModal defaultTab={login} onClose={()=>setLogin(null)}/>}
  </div>;
}

// Every ZayDark card belongs to a specific invitation. ShareZayDark performs
// the 18+ check, recipient confirmation, save and revocation. No private
// profile fields enter this form, its query cache or the public account.
function PrivateCards({user, editName, dirty}: {user:AuthUser; editName:()=>void; dirty:boolean}) {
  const [recipient,setRecipient] = useState("");
  const named = !!user.displayName?.trim();
  const following = useQuery<PeopleFollowingPayload>({
    queryKey:["/api/users/me/people/following",user.id],
    queryFn:()=>apiRequest("GET","/api/users/me/people/following").then(r=>r.json()),
    enabled:named, staleTime:0, retry:false,
  });
  const people = !following.isError && following.isFetchedAfterMount
    ? following.data?.people.filter(p=>p.id!==user.id && p.isFollowing) || [] : [];
  const peer = people.find(p=>String(p.id)===recipient);
  return <section className="pbuild-private" aria-label="ZayDark private profile">
    <div className="pbuild-hero">
      <LockKeyhole size={32} aria-hidden/>
      <h2>Your ZayDark profile</h2>
      <p>Choose who gets an invitation. They see your Zaylist username first. Your private name, interests and bio stay hidden until they accept.</p>
    </div>
    {!named ? <>
      <p>Save a public display name first. Your private name can be different.</p>
      <button type="button" className="pbuild-primary" onClick={editName}>Set display name</button>
    </> : <>
      <div className="pbuild-panel">
        <h3>Private invitation · 18+</h3>
        {following.isError ?
          <button type="button" className="pbuild-link" onClick={()=>void following.refetch()}>Reload people you follow</button> :
          following.isPending ? <p role="status">Loading people you follow…</p> :
          !people.length ? <p>Open a member’s profile to share a card, or follow them to select them here.</p> :
          <label>People you follow
            <select value={peer ? recipient : ""} disabled={following.isFetching} onChange={e=>setRecipient(e.target.value)}>
              <option value="">Choose a member</option>
              {people.map(p=><option key={p.id} value={p.id}>@{p.username}</option>)}
            </select>
          </label>}
        {peer && <ShareZayDark key={peer.id} recipientId={peer.id} username={peer.username}/>}
      </div>
      <div className="pbuild-panel">
        <h3>Manage access</h3>
        <p>Review incoming invitations or revoke a card you’ve shared.</p>
        <ShareZayDark recipientId={user.id} username={user.username}/>
      </div>
      {!dirty && <Link className="pbuild-link" href={roomPath("zaydark")}>Open ZayDark <ArrowUpRight size={18} aria-hidden/></Link>}
    </>}
  </section>;
}

function initialDraft(user:AuthUser, data:MemberProfileData) {
  return {
    username:user.username, displayName:data.displayName ?? user.displayName ?? "",
    location:data.location || "", pronouns:data.pronouns ?? user.pronouns ?? "", bio:data.bio ?? user.bio ?? "",
    avatarChoice:user.avatarChoice, socialLinks:parseSocialLinks(data.socialLinks),
    talents:(data.talents || []).join("\n"),
  };
}

function Editor({user,data,onClose}:Props & {user:AuthUser; data:MemberProfileData}) {
  const {refreshUser} = useAuth();
  const cache = useQueryClient();
  const [mode, setMode] = useState<Mode>("public");
  const [saved,setSaved] = useState(()=>initialDraft(user,data));
  const [draft,setDraft] = useState(saved);
  const [photoDraft,setPhotoDraft] = useState(false);
  const [coverDraft,setCoverDraft] = useState(false);
  const artist = mode==="artist";
  const changed = JSON.stringify(draft)!==JSON.stringify(saved);
  const [identityDirty, setIdentityDirty] = useState(false);
  const dirty = changed || photoDraft || coverDraft || identityDirty;
  const eligibility = usernameChangeEligibility(user.usernameChangedAt);
  const refreshMedia = () => {
    void refreshUser();
    void cache.invalidateQueries({queryKey:profileQueries.all});
  };
  // Submit just the changed public fields in one request. In particular,
  // avoid rewriting profile links when only a photo or a bio has changed.
  const save = useMutation({
    mutationFn:async()=>{
      const username = draft.username.trim();
      if (username!==saved.username && normalizeUsername(username)!==username)
        throw Error("Use 3 to 32 letters, numbers or underscores for your username.");
      const session:AuthUser|null = await (await apiRequest("GET","/api/auth/session",undefined,{"Cache-Control":"no-cache"})).json();
      if (session?.id!==user.id || session.username!==saved.username)
        throw Error("Your account changed. Reopen the profile editor.");
      const next = {...draft, username, displayName:draft.displayName.trim(), location:draft.location.trim(),
        bio:draft.bio.trim(), pronouns:draft.pronouns.trim()};
      const patch:Partial<Omit<typeof next,"talents">> & {talents?:string[]} = {};
      if (next.talents!==saved.talents) {
        const items=next.talents.split("\n").map(entry=>entry.trim()).filter(Boolean);
        if (items.length>12 || items.some(t=>t.length>40 || /[<>]/.test(t)))
          throw Error("List up to 12 skills, each up to 40 characters, without angle brackets.");
        patch.talents=items;
        next.talents=items.join("\n");
      }
      for (const key of ["username","displayName","location","bio","pronouns"] as const) {
        if (next[key]!==saved[key]) patch[key]=next[key];
      }
      if (next.avatarChoice!==saved.avatarChoice) patch.avatarChoice=next.avatarChoice;
      if (JSON.stringify(next.socialLinks)!==JSON.stringify(saved.socialLinks)) {
        next.socialLinks=Object.fromEntries(Object.entries(next.socialLinks)
          .map(([k,v])=>[k,v.trim()]).filter(([,v])=>v));
        patch.socialLinks=next.socialLinks;
      }
      if (Object.keys(patch).length) await apiRequest("PUT","/api/users/me",patch);
      await refreshUser();
      return next;
    },
    onSuccess:next=>{setSaved(next);setDraft(next);},
    gcTime:0, retry:false,
  });
  useBuilderClose(()=>{
    if (save.isPending) return;
    if (!dirty) { onClose(); return; }
    void confirmSheet({ kicker: "PROFILE · EDIT", title: "Discard your unsaved profile changes?", confirmLabel: "Discard", cancelLabel: "Keep editing", destructive: true }).then(ok => { if (ok) onClose(); });
  });
  const change = (next:Partial<typeof draft>)=>{
    save.reset();
    setDraft(d=>({...d,...next}));
  };

  return <div className="pbuild" data-mode={mode}>
    <nav aria-label="Profile type">
      <button type="button" aria-pressed={mode==="public"} onClick={()=>setMode("public")}><Globe/>Public</button>
      <button type="button" aria-pressed={artist} onClick={()=>setMode("artist")}><Palette/>Artist</button>
      <button type="button" aria-pressed={mode==="private"} onClick={()=>setMode("private")}><LockKeyhole/>ZayDark</button>
    </nav>
    <DiscoveryIdentityEditor account={user.id} onDirty={setIdentityDirty}/>
    {mode==="private" && <PrivateCards user={user} dirty={dirty} editName={()=>setMode("public")}/>}
    <div hidden={mode==="private"}>
      <div className="pbuild-banner">
        {user.coverImageUrl && <img alt="" src={user.coverImageUrl} style={coverCropToImgStyle(user.coverCrop)}/>}
      </div>
      <div className="pbuild-identity">
        <UserAvatar username={user.username} displayName={draft.displayName} avatarChoice={draft.avatarChoice}
          avatarRing={user.avatarRing} photoUrl={user.photoUrl} size={80} shimmer={false}/>
        <div><strong>{draft.displayName || "@"+draft.username}</strong>
          <span>{draft.displayName && "@"+draft.username}{draft.displayName && draft.location && " · "}{draft.location}</span>
        </div>
      </div>
      <h2>{artist ? "Meet the artist" : "Public profile"}</h2>
      <p>{artist ? "Artitz uses your public Zaylist profile. Edits appear in both places." :
        "Choose how people see you on Zaylist."}</p>
      <form onSubmit={event=>{event.preventDefault();if (changed && !save.isPending) save.mutate();}}>
        <fieldset disabled={save.isPending}>
          <label>{artist ? "Artist name" : "Display name"}
            <input value={draft.displayName} maxLength={40} onChange={e=>change({displayName:e.target.value})}/>
          </label>
          <label>{artist ? "Artist bio" : "Bio"}<small>{draft.bio.length}/160</small>
            <textarea value={draft.bio} rows={3} maxLength={160} onChange={e=>change({bio:e.target.value})}
              placeholder={artist ? "What do you make?" : "A bit about you"}/>
          </label>
          {!artist && <label>Pronouns (optional)
            <input maxLength={40} value={draft.pronouns} onChange={e=>change({pronouns:e.target.value})}/>
          </label>}
          {artist && <label>Art forms and skills
            <textarea rows={2} value={draft.talents} onChange={e=>change({talents:e.target.value})}
              placeholder="Screen printing"/>
            <span>One per line. Up to 12, with 40 characters each.</span>
          </label>}
          <label>Based in<input value={draft.location} maxLength={80} onChange={e=>change({location:e.target.value})}/></label>
          <label>Username
            <input value={draft.username} maxLength={32} minLength={3} required readOnly={!eligibility.canChange}
              autoComplete="username" autoCapitalize="none" spellCheck={false}
              onChange={e=>change({username:e.target.value.replace(/^@/,"").toLowerCase()})}/>
            <span>{eligibility.canChange ? "Your login and profile link. You can change this once every six months." :
              "You can change this again on "+formatUsernameChangeDate(eligibility.nextChangeAt)+"."}</span>
          </label>
          <details>
            <summary><Link2/>Public links<ChevronDown/></summary>
            <div className="pbuild-social">
              {SOCIAL_PLATFORMS.map(({key,label})=>
                <label key={key}>{key==="bookingEmail" ? "Booking email" : label}
                  <input value={draft.socialLinks[key] || ""} maxLength={120} placeholder={key==="website" ? "https://" : key==="bookingEmail" ? "Email address" : "Handle or URL"}
                    onChange={e=>change({socialLinks:{...draft.socialLinks,[key]:e.target.value}})}/>
                </label>)}
            </div>
          </details>
          <details>
            <summary><Image/>Avatar<ChevronDown/></summary>
            <div className="pbuild-avatars">
              {AVATAR_EMOJI_OPTIONS.map(a=><button type="button" key={a.id} aria-pressed={draft.avatarChoice===a.id}
                aria-label={a.label} onClick={()=>change({avatarChoice:a.id})}>
                {a.img ? <img src={a.img} alt="" loading="lazy"/> :
                  <span style={{background:a.bg}}><AvatarChoiceIcon id={a.id}/></span>}
              </button>)}
            </div>
          </details>
          <div className="pbuild-submit">
            {save.isError && <p role="alert">{parseApiError(save.error,"Could not save your profile.")}</p>}
            <button className="pbuild-primary" type="submit" disabled={!changed || save.isPending}>
              {save.isPending ? "Saving…" : save.isSuccess ? <><Check size={18}/>Profile saved</> : "Save public profile"}
            </button>
          </div>
        </fieldset>
      </form>
      <details>
        <summary><Camera/>Photo, ring &amp; cover<ChevronDown/></summary>
        <p>Keep public photos safe for work. Save your photo and cover separately here.</p>
        <div onChangeCapture={()=>setPhotoDraft(true)} onClickCapture={e=>{
          const target = e.target as HTMLElement;
          if (target.closest(".avatar-editor__ring-btn")) setPhotoDraft(true);
          if (target.closest(".avatar-editor__text-btn")) setPhotoDraft(false);
        }}>
          <AvatarEditor photoUrl={user.photoUrl} avatarRing={user.avatarRing} avatarCrop={user.avatarCrop}
            displayName={draft.displayName} username={user.username} avatarChoice={draft.avatarChoice}
            onSaved={()=>{setPhotoDraft(false);refreshMedia();}}/>
        </div>
        <div onChangeCapture={()=>setCoverDraft(true)}>
          <h3>Cover image</h3>
          <CoverEditor coverImageUrl={user.coverImageUrl} coverCrop={user.coverCrop}
            onSaved={()=>{setCoverDraft(false);refreshMedia();}}/>
        </div>
      </details>
      {artist && !dirty && <Link className="pbuild-primary" href={builderHref("artitz")}>List your art<ArrowUpRight size={18}/></Link>}
      {!dirty && <Link className="pbuild-link" href={"/u/"+encodeURIComponent(user.username)+"?view=full"}>View full profile<ArrowUpRight size={18}/></Link>}
    </div>
  </div>;
}

function Owner({user,onClose}:Props & {user:AuthUser}) {
  const profile = useQuery<MemberProfileData>({
    queryKey:profileQueries.projection(user.username,user.id),
    queryFn:()=>apiRequest("GET","/api/users/"+encodeURIComponent(user.username)).then(r=>r.json()),
    staleTime:0, refetchOnMount:"always", retry:false, refetchOnWindowFocus:false,
  });
  const data = profile.data;
  if (profile.isError) return <div className="pbuild" role="alert">
    <p>Couldn’t open your profile.</p>
    <button type="button" className="pbuild-primary" onClick={()=>void profile.refetch()}>Retry</button>
  </div>;
  if (!data || !profile.isFetchedAfterMount) return <p className="b-builder__wait" role="status">Loading your profile…</p>;
  if (!data.isOwner || (data.id!=null && data.id!==user.id) || data.username.toLowerCase()!==user.username.toLowerCase())
    return <p className="b-builder__wait" role="alert">Reopen your profile with the account that owns it.</p>;
  return <Editor data={data} user={user} onClose={onClose}/>;
}

export default function ProfileBuilder({onClose}:Props) {
  const {user,loading} = useAuth();
  if (loading) return <p className="b-builder__wait" role="status">Checking your account…</p>;
  if (!user) return <SignIn/>;
  return <Owner key={user.id} user={user} onClose={onClose}/>;
}
