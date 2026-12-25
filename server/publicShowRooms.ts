import type Database from "better-sqlite3";
import type { Business, Event } from "@shared/schema";
import { canSharePublicEvent } from "@shared/publicEventVisibility";
import { isEventLocationWithheld } from "./venueCoordinates";

type Assignment={id:number;business:number;room:string};
// A submitted room can be corrected later by the current, verified owner.
// Never join a private, moved, closed, or ambiguous location by title alone.
export function publicShowRooms(db:Database.Database,business:(id:number)=>Business|undefined,
  matches:(show:Event,place:Business)=>boolean) {
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE name='venue_show_rooms' AND type='table'").get())
    return (show:Event)=>show;
  const assignments=new Map<number,Assignment[]>();
  for(const row of db.prepare(`SELECT a.event_id AS id, a.business_id AS business, r.name AS room
    FROM venue_show_rooms a JOIN venue_rooms r ON r.business_id=a.business_id AND r.id=a.room_id`).all() as Assignment[]){
    const list=assignments.get(row.id)??[];
    list.push(row);
    assignments.set(row.id,list);
  }
  return (show:Event)=>{
    if(isEventLocationWithheld(show)) return show.roomName?{...show,roomName:null}:show;
    if(!canSharePublicEvent(show)) return show;
    const valid=assignments.get(show.id)?.filter(a=>{
      const b=business(a.business);
      return b && b.active && b.status==="OPEN" && b.ownerId && matches(show,b);
    });
    return valid?.length===1 ? {...show,roomName:valid[0].room}:show;
  };
}
