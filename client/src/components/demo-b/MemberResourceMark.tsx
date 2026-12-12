import { RESOURCE_MAP_ENTRIES } from "@/lib/resourceMap";

// Keep the provider catalog out of the initial Hub chunk. Use the current
// organization artwork rather than an outdated image from an old save.
export default function MemberResourceMark({name,broken}:{name:string;broken:()=>void}) {
  const org = RESOURCE_MAP_ENTRIES.find(entry=>entry.org.name===name)?.org
    ?? RESOURCE_MAP_ENTRIES.find(entry=>entry.org.aliases?.includes(name))?.org;
  return org?.logo ? <img src={org.logo} data-surface={org.logoSurface} alt="" loading="lazy" referrerPolicy="no-referrer" onError={broken}/> : null;
}
