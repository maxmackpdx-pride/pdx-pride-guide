import {lazy, Suspense} from 'react';
import {CardDetails} from '@/components/cards/CardAPI';
import {OpenCardMeta} from '@/components/cards/react19Card';
import {closeOpenCard} from '@/components/cards/react19CardModel';
import type {TodayLocation} from './TodayLocationCard';

const DestinationCard=lazy(()=>import('@/pages/OutzidePlacesPage').then(m=>({default:m.DestinationCardById})));

export default function OutzCardModal({location,onClose,documentMeta=true}:{
  location:TodayLocation; onClose:()=>void; documentMeta?:boolean; onRequireAuth?:()=>void;
}) {
  const placeId=location.key.replace(/^outz:/,'');
  return <CardDetails key={location.key} onClose={onClose}>
    {documentMeta&&<OpenCardMeta title={location.name} description={location.detail}/>}
    <Suspense fallback={<p role="status">Opening destination…</p>}>
      <DestinationCard placeId={placeId} initial="Conditions" onClose={()=>closeOpenCard(onClose)}/>
    </Suspense>
  </CardDetails>;
}
