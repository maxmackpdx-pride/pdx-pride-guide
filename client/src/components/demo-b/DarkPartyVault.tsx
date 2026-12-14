import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { LockKeyhole } from "lucide-react";
import { darkMediaBytes, darkMediaLimit, darkMediaMinutes, type PartyPhoto } from "@shared/zaydarkParties";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { privateRead } from "@/components/afterz/AfterzInvitations";

async function preparePhoto(file: File) {
  if (!file.type.startsWith("image/") || file.size>15*1024*1024) throw Error("Choose a photo up to 15 MB.");
  const image=new Image();
  const url=URL.createObjectURL(file);
  try {
    image.src=url;
    await image.decode();
    // Strip metadata locally and limit payload for the JSON API.
    const canvas=document.createElement("canvas");
    for (const edge of [768,512,320]) {
      const scale=Math.min(1,edge/Math.max(image.naturalWidth,image.naturalHeight));
      canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
      canvas.getContext("2d")!.drawImage(image,0,0,canvas.width,canvas.height);
      const data=canvas.toDataURL("image/jpeg",0.78).split(",")[1];
      if (data && data.length<=darkMediaBytes*4/3) return data;
    }
    throw Error("Choose a smaller photo.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Photo({photo,url,remove,disabled}:{photo:PartyPhoto;url:string;remove:()=>void;disabled:boolean}) {
  const [expired,setExpired]=useState(()=>Date.now()>=photo.expiresAt);
  useEffect(()=>{
    const timer=window.setTimeout(()=>setExpired(true),Math.max(0,photo.expiresAt-Date.now()));
    return ()=>window.clearTimeout(timer);
  },[photo.expiresAt]);
  if (expired) return null;
  return <figure>
    <img src={url+"/"+photo.key} alt="Shared party photo" referrerPolicy="no-referrer"/>
    <figcaption>Expires {new Date(photo.expiresAt).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})}</figcaption>
    {photo.mine && <button type="button" className="bn-btn" onClick={remove} disabled={disabled}>Remove photo</button>}
  </figure>;
}

export default function DarkPartyVault({roomUrl,account}:{roomUrl:string;account:number}) {
  const [open,setOpen]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const url=roomUrl+"/vault";
  const photos=useQuery<PartyPhoto[]>({
    queryKey:[url,account],queryFn:({signal})=>privateRead(url,signal),
    refetchInterval:10_000, retry:false, gcTime:0, staleTime:0, enabled:open,
  });
  const act=useMutation({
    mutationFn: async (data:{file:File;minutes:number}|{remove:string})=>{
      if ("remove" in data) return apiRequest("POST",url+"/"+data.remove+"/remove",{});
      return apiRequest("POST",url,{image:await preparePhoto(data.file),minutes:data.minutes});
    },
    onSuccess: async (_,data)=>{
      if ("file" in data && input.current) input.current.value="";
      await photos.refetch();
    },
  });
  return <details className="dn-vault" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary><LockKeyhole size={17} aria-hidden/> Private photo vault</summary>
    {open && <>
      <p>Only hosts and approved guests can see these photos. Share with consent. People can still take screenshots.</p>
      {photos.isError ? <button className="bn-btn" type="button" onClick={()=>void photos.refetch()}>Retry photos</button> :
        photos.isPending ? <p role="status">Opening vault…</p> : <>
          {photos.data.map(photo=><Photo photo={photo} key={photo.key} url={url} disabled={act.isPending}
            remove={()=>act.mutate({remove:photo.key})}/>)}
          {photos.data.length<darkMediaLimit ? <form onSubmit={e=>{
            e.preventDefault();
            const file=input.current?.files?.[0];
            if (file && !act.isPending) act.mutate({file,minutes:Number(new FormData(e.currentTarget).get("minutes"))});
          }}>
            <label>Choose photo<input type="file" accept="image/*" ref={input} disabled={act.isPending} required/></label>
            <label>Remove after<select name="minutes" defaultValue={15}>
              {darkMediaMinutes.map(n=><option key={n} value={n}>{n} minutes</option>)}
            </select></label>
            <small>Photos also disappear when you leave or the party ends.</small>
            <button className="bn-btn" type="submit" disabled={act.isPending}>Share photo</button>
          </form> : <p>Vault full. Try again when a photo expires.</p>}
        </>}
      {act.isError && <p role="alert">{parseApiError(act.error,"Couldn’t update the vault.")}</p>}
    </>}
  </details>;
}
