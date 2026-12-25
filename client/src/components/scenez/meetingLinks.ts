import type { CommunityEvent } from "@shared/community";
import { pacificCalendarDate, parsePacificDateTime } from "@shared/missedConnections";
const when=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
export const shortWhen=(start:string)=>{
  const parsed=parsePacificDateTime(start);
  return parsed===null?"Check event time":when.format(parsed).replace(":00 "," ");
};
export function sceneLink(slug:string,meeting?:Pick<CommunityEvent,"id"|"dateStart">,edit=false) {
  const params=new URLSearchParams({drawer:"scenez",community:slug});
  if(meeting){
    params.set("meetup",String(meeting.id));
    params.set("date",pacificCalendarDate(meeting.dateStart)??"");
    if(edit)params.set("editMeetup","1");
  }
  return "/b?"+params;
}
export function activeMeetup(meeting:CommunityEvent,now:number){
  const start=parsePacificDateTime(meeting.dateStart), end=parsePacificDateTime(meeting.dateEnd);
  return start!==null && end!==null && start<=now && now<end;
}
export function selectMeeting(events:CommunityEvent[],id:string|null,date:string|null){
  if(!id||!/^\d+$/.test(id))return;
  const matching=events.filter(event=>String(event.id)===id && (date===null||date===pacificCalendarDate(event.dateStart)));
  if(matching.length===1)return matching[0];
}
