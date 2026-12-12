import { useRef, type PointerEvent } from "react";

// The unwarped OSM / OpenMapTiles crop used by portland-metro-globe.tsx.
// Restore the original Mercator aspect ratio before projecting public pins.
const north = 45.588, south = 45.475, west = -122.704, east = -122.555;
const mercator = (lat: number) => Math.asinh(Math.tan(lat * Math.PI / 180));
const height = 1000;
const width = (east - west) * Math.PI / 180 / (mercator(north) - mercator(south)) * height;
function project(lat: number, lng: number) {
  return [(lng - west) * width / (east - west),
    (mercator(north) - mercator(lat)) * height / (mercator(north) - mercator(south))];
}
const [x, y] = project(45.521, -122.655);
export const initialCity = { x, y, zoom: 1.4 };
type View = typeof initialCity;
export function frame(view: View) {
  const zoom = Math.max(1, Math.min(5, view.zoom));
  const bound = (center: number, size: number) => Math.max(size / zoom / 2, Math.min(size - size / zoom / 2, center));
  return {zoom, x: bound(view.x, width), y: bound(view.y, height)};
}
const districts = [
  {name: "Pearl", lat: 45.531, lng: -122.684},
  {name: "Downtown", lat: 45.516, lng: -122.68},
  {name: "Buckman", lat: 45.517, lng: -122.651},
  {name: "Mt. Tabor", lat: 45.512, lng: -122.594},
  {name: "Alberta", lat: 45.559, lng: -122.644},
  {name: "Sellwood", lat: 45.477, lng: -122.65},
];

type Props = {
  view: View;
  move: (next: View) => void;
  points: {lat:number; lng:number; name:string}[];
};

export default function PortlandPreview({view, move, points}: Props) {
  const drag = useRef<{id:number; left:number; top:number; ratio:number; start:View} | null>(null);
  const {zoom, x, y} = view;
  const w = width / zoom, h = height / zoom;
  function start(e: PointerEvent<SVGSVGElement>) {
    if (!e.isPrimary || e.button !== 0) return;
    const element = e.currentTarget;
    element.setPointerCapture(e.pointerId);
    drag.current = {id:e.pointerId, left:e.clientX, top:e.clientY,
      ratio: Math.min(w / element.clientWidth, h / element.clientHeight), start:view};
  }
  return <>
    <svg className="b-city" role="img" aria-label="Central Portland map preview" tabIndex={0}
      viewBox={[x - w / 2, y - h / 2, w, h].join(" ")} preserveAspectRatio="xMidYMid slice"
      onPointerDown={start} onLostPointerCapture={() => { drag.current = null; }}
      onPointerMove={e => {
        const d = drag.current;
        if (!d || e.pointerId !== d.id) return;
        move(frame({zoom, x:d.start.x - (e.clientX - d.left) * d.ratio, y:d.start.y - (e.clientY - d.top) * d.ratio}));
      }}
      onKeyDown={e => {
        const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
        const dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
        if (!dx && !dy) return;
        e.preventDefault();
        move(frame({zoom, x:x + dx * w / 8, y:y + dy * h / 8}));
      }}>
      <image width={width} height={height} preserveAspectRatio="none" href="/home-globe/portland-city-beam-density.png" />
      {districts.map(d => {
        const [cx,cy] = project(d.lat,d.lng);
        return <text key={d.name} x={cx} y={cy} fontSize={22 / zoom} textAnchor="middle">{d.name}</text>;
      })}
      {points.map(({lat, lng, name}, i) => {
        if (!(lat >= south && lat <= north && lng >= west && lng <= east)) return null;
        const [cx, cy] = project(lat, lng);
        return <circle key={name + i} cx={cx} cy={cy} r={6 / zoom} strokeWidth={2 / zoom}><title>{name}</title></circle>;
      })}
    </svg>
    <span className="b-city__title">Portland · 2D</span>
    <small className="b-city__credit">© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a></small>
  </>;
}
