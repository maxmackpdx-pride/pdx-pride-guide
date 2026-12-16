import {useRef, type CSSProperties, type ReactNode} from 'react';
import {Settings} from 'lucide-react';
import {MAPS_NAV} from '@/lib/siteNav';
import {WORLDS} from '@/components/MobileWorldFan';
import release from '@shared/mapReleaseLock.json';
import {retainPublicMapCamera} from '@/components/demo-b/fullMap';

const modes=['mapz','outzide','afterz','boardz','zaydark'].map(mode=>{
  const world=WORLDS.find(item=>item.mode===mode)!;
  return {...world, href:MAPS_NAV.find(item=>new URL(item.href, "https://www.zaylist.com").searchParams.get("mode") === mode)!.href};
});

/** Use the published map switcher's controls, styles and canonical room URLs. */
export function MapWorldControls({children,showWorldSwitcher=true}:{children:ReactNode;showWorldSwitcher?:boolean}){
  const controls=useRef<HTMLDivElement>(null);
  return <>
    {release.styles.map(file=><link key={file} rel="stylesheet" href={release.base+file}/>)}
    <div className="outz-map-toolbar">
      {showWorldSwitcher && <div ref={controls} className="mode-selector mode-switcher" data-mode-switcher role="radiogroup" aria-label="Map modes">
        {modes.map(({mode,label,Icon,accent,href},i)=><button key={mode} type="button" role="radio" aria-label={label}
          title={label} aria-checked={mode==='outzide'} tabIndex={mode==='outzide'?0:-1}
          className={mode==='outzide'?'active':''} data-mode={mode} style={{'--tab-color':accent} as CSSProperties}
          onClick={()=>{if(mode!=='outzide')window.location.assign(retainPublicMapCamera(href));}}
          onKeyDown={e=>{
            const k=e.key;const next=k==='Home'?0:k==='End'?4:['ArrowLeft','ArrowUp'].includes(k)?(i+4)%5:['ArrowRight','ArrowDown'].includes(k)?(i+1)%5:-1;
            if(next<0)return;
            e.preventDefault();controls.current?.querySelectorAll('button')[next]?.click();
          }}><Icon size={19} strokeWidth={2.1} aria-hidden="true"/><span className="mode-switcher-label">{label}</span></button>)}
      </div>}
      <button className="outz-map-gear" type="button" popoverTarget="outz-map-settings" aria-label="Map settings"><Settings size={21}/></button>
    </div>
    <section id="outz-map-settings" popover="auto" aria-label="Map settings">{children}</section>
  </>;
}
