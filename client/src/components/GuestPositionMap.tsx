import {useEffect,useRef,useState} from "react";
import {maplibre} from "@/lib/maplibre";
import {cartoDarkVectorStyleUrl,cartoTransformRequest} from "@/lib/mapTiles";
import type {LivePoint} from "./GatheringLocation";
import "maplibre-gl/dist/maplibre-gl.css";

export default function GuestPositionMap({points}:{points:LivePoint[]}){
  const node=useRef<HTMLDivElement>(null);
  const map=useRef<maplibre.Map|null>(null);
  const [unavailable,setUnavailable]=useState(false);
  const first=useRef(true);
  useEffect(()=>{
    if(!node.current)return;
    try{
      const view=new maplibre.Map({container:node.current,style:cartoDarkVectorStyleUrl(),
        transformRequest:cartoTransformRequest,interactive:true,dragRotate:false});
      map.current=view;
      first.current=true;
      return ()=>{view.remove();map.current=null};
    }catch{setUnavailable(true)}
  },[]);
  useEffect(()=>{
    const view=map.current;
    if(!view)return;
    const bounds=new maplibre.LngLatBounds();
    const markers=points.map(p=>{
      bounds.extend([p.lng,p.lat]);
      const marker=document.createElement("span");
      marker.className="trip-dot";
      marker.setAttribute("aria-label",p.name);
      marker.textContent=p.name[0]?.toUpperCase()??"";
      return new maplibre.Marker({element:marker}).setLngLat([p.lng,p.lat]).addTo(view);
    });
    if(first.current) view.fitBounds(bounds,{padding:32,maxZoom:14,duration:0});
    first.current=false;
    return ()=>markers.forEach(m=>m.remove());
  },[points]);
  return unavailable?<p>Map unavailable on this device.</p>:<div role="region" aria-label="Shared locations" ref={node} className="trip-map"/>;
}
