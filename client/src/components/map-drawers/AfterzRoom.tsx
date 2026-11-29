import {useLocation,useSearch} from 'wouter';
import NightDrawer from '@/components/afterz/NightDrawer';
import {DrawerBoard} from './DrawerBoard';
import {MapDrawerShell} from './MapDrawerShell';
import {MAP_DRAWER_ROOMS} from './config';

export default function AfterzRoom(){
  const [,navigate]=useLocation();
  const id=new URLSearchParams(useSearch()).get('gathering');
  const select=(next:string|null)=>{
    const url=new URL(window.location.href);
    if(next)url.searchParams.set('gathering',next);
    else url.searchParams.delete('gathering');
    navigate(url.pathname+url.search+url.hash,{replace:true});
  };
  return <MapDrawerShell room={MAP_DRAWER_ROOMS.afterz} sub={null} onCloseSub={()=>{}} pages={[
    {id:'room',label:'AFTERZ',node:<NightDrawer showWordmark={false} roomId={id} onRoomChange={select}/>},
    {id:'board',label:'BOARD',node:<DrawerBoard posts={[]} emptyText="No Afterz board posts are available."/>},
  ]}/>;
}
