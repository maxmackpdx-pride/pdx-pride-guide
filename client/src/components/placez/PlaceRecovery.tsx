import {useEffect,useRef} from "react";
import {createPortal} from "react-dom";
import {MapPin} from "lucide-react";

export function PlaceRecovery({name,summary,loading,retry,back}:{
  name:string;summary:string;loading:boolean;retry?:()=>void;back:()=>void;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return createPortal(<dialog ref={dialog} className="pzr-layer" data-placez={loading?"PL4":"PL5"}
    aria-labelledby="opening-venue" onCancel={event=>{event.preventDefault();back();}}>
    <div className="pzr-sheet pzr-recover">
      <p className="pzr-d-kick">Placez / {summary ? "Dinner" : "Discover"}</p>
      <h2 id="opening-venue" className="pzr-d-name">{loading?"Opening "+name:retry?"Couldn’t load "+name:"Place no longer listed"}</h2>
      <p role={loading?"status":"alert"}>{loading?"Loading the venue and its hours.":retry
        ?"Your map and filters are still here. Try opening this venue again.":"Choose another place from the directory."}</p>
      {summary && <p className="pzr-fact"><MapPin aria-hidden size={16}/>{summary}</p>}
      {!loading && retry && <button className="pzr-route" type="button" onClick={retry}>Try again</button>}
      <button className="pzr-btn" type="button" onClick={back}>Back to results</button>
    </div>
  </dialog>,document.body);
}
