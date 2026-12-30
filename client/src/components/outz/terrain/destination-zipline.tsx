import {useRef,useState} from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import {LanyardTeam} from '@/components/ui/lanyard-team';
import {CARD_SIZES} from '@/components/cards/cardLayout';
import {OutzClosed} from '@/components/outz/native/NativeOutzideFace';
import {useDestinationCards} from '@/pages/OutzidePlacesPage';
import {useAuth} from '@/context/AuthContext';
import AuthModal from '@/components/AuthModal';
import type {Entity} from './catalog';
import './destination-zipline.css';

export function DestinationZipline({places,title,onOpen,paused}:{places:Entity[];title:string;onOpen:(id:string)=>void;paused:boolean}){
  const cards=useDestinationCards();
  const {user}=useAuth();
  const [auth,setAuth]=useState(false);
  const records=new Map(cards.places.map(p=>[p.id,p]));
  const host=useRef<HTMLDivElement>(null);
  const members=places.map(place=>({id:place.id,name:place.name,role:place.category,accent:place.accent}));
  const shift=(direction:number)=>{
    const rail=host.current?.querySelector<HTMLElement>('[role=list]');
    rail?.scrollBy({left:direction*(CARD_SIZES.small.width+18),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  };
  return <div ref={host} className="outz-zipline">
    {cards.buddySheet}
    <LanyardTeam members={members} cardSize={CARD_SIZES.small} event="Outzide" breeze={false} paused={paused}
      railLabel={title+' destination zip line'} renderCard={(_,index)=>{
        const place=places[index];
        const record=records.get(place.id);
        if(!record)return <button onClick={()=>onOpen(place.id)}>{place.name}</button>;
        return <OutzClosed size="small" entry={cards.entry(record)} followed={cards.following.has(place.id)}
          onOpen={()=>onOpen(place.id)} onFollow={()=>user?cards.toggleFollow(place.id):setAuth(true)}/>;
      }}/>
    {auth&&<AuthModal onClose={()=>setAuth(false)}/>}
    {places.length>1&&<div className="outz-zip-controls"><button aria-label="Previous destination on zip line" onClick={()=>shift(-1)}><ChevronLeft size={18}/></button><button aria-label="Next destination on zip line" onClick={()=>shift(1)}><ChevronRight size={18}/></button></div>}
  </div>;
}
