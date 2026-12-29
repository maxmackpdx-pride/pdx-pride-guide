import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { useAuth } from "@/context/AuthContext";
import AvatarChoiceIcon from "@/components/AvatarChoiceIcon";
import { ZAYDARK_GLYPHS, zayDarkAvatarAppearance, type ZayDarkAvatarSettings as Settings } from "@shared/zaydarkAvatar";
import "./zaydark-avatar.css";

const endpoint = "/api/maps/v1/zaydark/avatar";
type Response = { settings:Settings; configured:boolean; hostingParty:boolean; appearance:ReturnType<typeof zayDarkAvatarAppearance> };

/** Own-person preview only. The public map must resolve separate visibility
 * permission before it can use any account's photo or glyph. */
export function ZayDarkAvatar({ avatar, photoUrl }: {
  avatar: ReturnType<typeof zayDarkAvatarAppearance>; photoUrl?:string | null;
}) {
  const [failed, setFailed] = useState<string|null>(null);
  const src=avatar.mode==="profile" && photoUrl && failed!==photoUrl ? photoUrl : null;
  return <span className="zdmap-avatar" data-ring={avatar.ring} role="img"
    aria-label={avatar.intent==="host"?"Can host, red ring":"Looking to travel, cyan ring"}>
    {src ? <img src={src} alt="" onError={()=>setFailed(src)}/> : <AvatarChoiceIcon id={avatar.glyph}/>}
  </span>;
}

export default function ZayDarkAvatarSettings({ account }: {account:number}) {
  const {user}=useAuth();
  const [open,setOpen]=useState(false);
  const [draft,setDraft]=useState<Settings|null>(null);
  const [saved,setSaved]=useState(false);
  const query=useQuery<Response>({
    enabled:open,
    queryKey:[endpoint,account],
    queryFn:()=>apiRequest("GET",endpoint).then(r=>r.json()),
    gcTime:0, staleTime:0, retry:false,
  });
  const current=draft??query.data?.settings;
  const mutation=useMutation({
    mutationFn:(settings:Settings)=>apiRequest("PUT",endpoint,{account,settings}).then(r=>r.json() as Promise<Response>),
    onSuccess:async(data)=>{setDraft(data.settings);setSaved(true);await query.refetch()},
  });
  function change(settings:Settings){setDraft(settings);setSaved(false);mutation.reset();}
  function close(){setOpen(false);setDraft(null);setSaved(false);mutation.reset()}
  const appearance=current ? zayDarkAvatarAppearance(current,
    query.data?.hostingParty===true) : null;
  return <section className="zdmap-settings" aria-label="ZayDark map avatar">
    <button type="button" className="zd-button" aria-expanded={open}
      onClick={()=>open?close():setOpen(true)}>{open?"Close map avatar":"Map avatar"}</button>
    {open&&<div className="zdmap-settings__panel">
      {query.isPending?<p role="status">Loading avatar settings…</p>:query.isError?
        <button className="zd-button" onClick={()=>void query.refetch()} type="button">Retry avatar settings</button>:
        current&&appearance&&<>
          <ZayDarkAvatar avatar={appearance} photoUrl={user?.id===account?user.photoUrl:null}/>
          <p>These settings do not turn on location sharing.</p>
          <fieldset disabled={mutation.isPending}><legend>Avatar</legend>
            <label><input type="radio" name={"zdavatar-mode-"+account} checked={current.mode==="anonymous"}
              onChange={()=>change({...current,mode:"anonymous"})}/> Anonymous icon</label>
            <label><input type="radio" name={"zdavatar-mode-"+account} checked={current.mode==="profile"}
              onChange={()=>change({...current,mode:"profile"})}/> Black-and-white profile photo</label>
          </fieldset>
          <fieldset disabled={mutation.isPending}><legend>Anonymous icon</legend>
            <div className="zdmap-settings__glyphs">
              {ZAYDARK_GLYPHS.map(g=><button key={g.id} type="button" aria-label={g.label}
                aria-pressed={current.glyph===g.id} onClick={()=>change({...current,glyph:g.id})}>
                <AvatarChoiceIcon id={g.id}/></button>)}
            </div>
          </fieldset>
          <fieldset disabled={mutation.isPending}><legend>Availability</legend>
            <label><input type="radio" name={"zdavatar-intent-"+account} checked={current.intent==="travel"}
              onChange={()=>change({...current,intent:"travel"})}/> <span className="zdmap-dot" data-ring="cyan"/> Looking to travel</label>
            <label><input type="radio" name={"zdavatar-intent-"+account} checked={current.intent==="host"}
              onChange={()=>change({...current,intent:"host"})}/> <span className="zdmap-dot" data-ring="red"/> Can host</label>
            <small>An active party you host also uses red.</small>
          </fieldset>
          <button type="button" className="zd-button zd-primary" disabled={mutation.isPending}
            onClick={()=>mutation.mutate(current)}>Save avatar</button>
          {saved&&<p role="status">Avatar preferences saved.</p>}
          {mutation.isError&&<p role="alert">{parseApiError(mutation.error,"Couldn’t save avatar.")}</p>}
        </>}
    </div>}
  </section>;
}
