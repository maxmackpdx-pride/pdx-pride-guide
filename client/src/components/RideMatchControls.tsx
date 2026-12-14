import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {DISCOVERY_NUDGE} from "@shared/discoveryIdentity";
import {apiRequest} from "@/lib/queryClient";
import {useAuth} from "@/context/AuthContext";
import {GatheringLocation} from "./GatheringLocation";

type Choice="circle"|"shared"|"all";
type Options={enabled?:boolean;preference?:Choice};
export function RideMatchControls({intent}:{intent:"need"|"offer"}){
  const {user}=useAuth();
  const client=useQueryClient();
  const driver=intent==="offer";
  const url=driver?"/api/users/me/ride-audience":"/api/ridez/preference";
  const key=[url,user?.id];
  const current=useQuery<Options>({queryKey:key,queryFn:async()=>(await apiRequest("GET",url)).json(),enabled:!!user, gcTime:0});
  const save=useMutation({
    mutationFn:async (settings:Options)=>(await apiRequest("PUT",url,{account:user?.id,...settings})).json() as Promise<Options>,
    onSuccess:async value=>{
      client.setQueryData(key,value);
      await client.invalidateQueries({predicate:q=>typeof q.queryKey[0]==="string"&&/ride-waypoints|ride-requests|ridez\/needs|\/planning/.test(q.queryKey[0])});
    },
  });
  if(!user)return null;
  if(current.isError)return <button type="button" onClick={()=>current.refetch()}>Retry ride preferences</button>;
  if(!current.data)return null;
  const limit=current.data.preference==="circle"||current.data.preference==="shared";
  return <section className="rz-match" aria-label="Ride preferences">
    {driver?<><label><input type="checkbox" checked={!!current.data.enabled} disabled={save.isPending}
      onChange={e=>save.mutate({enabled:e.target.checked})}/>I’m a woman, trans or nonbinary and want to match riders looking for that option</label>
      <p>Optional. Matching can suggest this to riders even if your profile answers are hidden.</p></>:
    <><label><input type="checkbox" disabled={save.isPending} checked={limit}
      onChange={e=>save.mutate({preference:e.target.checked?"circle":"all"})}/>Match me with women, trans or nonbinary drivers</label>
      {limit&&<><p>Only drivers who opted in. {DISCOVERY_NUDGE}</p>
      <label><input type="checkbox" disabled={save.isPending} checked={current.data.preference==="shared"}
        onChange={e=>save.mutate({preference:e.target.checked?"shared":"circle"})}/>Comfortable with other genders if you and the driver share more than 4 friends?</label>
      <p>You can choose a shared friend for your safety check. Existing seats stay confirmed.</p></>}</>}
    {save.isError&&<p role="alert">Couldn’t save that choice. Try again.</p>}
  </section>;
}

export function PickupLocation({id,driver}:{id:number;driver?:string}){
  const {user}=useAuth();
  const username=driver||user?.username;
  if(!username)return null;
  return <GatheringLocation kind="pickup" viewer="guest" roomId={id+":"+username}/>;
}

export type DriverResponse = "coming" | "arrived" | null;

// Both Eventz and nearby pickups use the logged-in driver's response. Sending
// the reply never reads the device position. Location has its own consent.
export function DriverPickup({id,response,rider}:{id:number;response:DriverResponse;rider?:string}) {
  const client=useQueryClient();
  const reply=useMutation({
    mutationFn:(action:"coming"|"withdraw"|"arrived")=>apiRequest(
      action==="withdraw"?"DELETE":"POST",
      "/api/ridez/needs/"+id+"/coming"+(action==="arrived"?"/arrived":""),{}
    ),
    onSettled:()=>client.invalidateQueries({predicate:q=>typeof q.queryKey[0]==="string"&&
      (q.queryKey[0].startsWith("/api/ridez/needs") || q.queryKey[0].endsWith("/planning"))}),
  });
  if(response==="arrived")return <p role="status">Arrival sent</p>;
  return <div className="driver-pickup">
    {response==="coming"?<>
      <PickupLocation id={id}/>
      <button type="button" disabled={reply.isPending} onClick={()=>reply.mutate("arrived")}>I’m here</button>
      <button type="button" disabled={reply.isPending} onClick={()=>reply.mutate("withdraw")}>Withdraw</button>
    </>:<button type="button" disabled={reply.isPending} onClick={()=>reply.mutate("coming")}>
      {rider?"Tell @"+rider+" I’m coming":"I'M COMING"}
    </button>}
    {reply.isError&&<p role="alert">Couldn’t update this pickup. Check the request and try again.</p>}
  </div>;
}
