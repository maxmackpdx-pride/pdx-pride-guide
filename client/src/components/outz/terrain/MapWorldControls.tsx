import {type ReactNode} from 'react';
import {Settings} from 'lucide-react';
import release from '@shared/mapReleaseLock.json';

/** Outzide map tools. Tucker, Dec 21 2026: no map switcher row and no map
 * search on any map, Outzide included. The drawer switches worlds, so the
 * toolbar carries only the activity key (keyRow) and the settings gear. */
export function MapWorldControls({children,keyRow}:{children:ReactNode;keyRow?:ReactNode}){
  return <>
    {release.styles.map(file=><link key={file} rel="stylesheet" href={release.base+file}/>)}
    <div className="outz-map-toolbar">
      {keyRow}
      <button className="outz-map-gear" type="button" popoverTarget="outz-map-settings" aria-label="Map settings"><Settings size={21}/></button>
    </div>
    <section id="outz-map-settings" popover="auto" aria-label="Map settings">{children}</section>
  </>;
}
