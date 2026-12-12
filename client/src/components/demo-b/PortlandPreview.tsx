import { useEffect, useRef, type PointerEvent } from "react";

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
  type Point = { x: number; y: number };
  const fingers = useRef(new Map<number, Point>());
  const activeView = useRef(view);
  useEffect(() => { activeView.current = view; }, [view]);
  useEffect(() => {
    const reset = () => fingers.current.clear();
    window.addEventListener("blur", reset);
    window.addEventListener("pagehide", reset);
    return () => { window.removeEventListener("blur", reset); window.removeEventListener("pagehide", reset); };
  }, []);
  const {zoom, x, y} = view;
  const w = width / zoom, h = height / zoom;
  function point(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    return {x:e.clientX - box.left - box.width / 2, y:e.clientY - box.top - box.height / 2};
  }
  function start(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0 || fingers.current.size >= 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, point(e));
  }
  function lift(e: PointerEvent<SVGSVGElement>) { fingers.current.delete(e.pointerId); }
  function pan(e: PointerEvent<SVGSVGElement>) {
    const from = fingers.current.get(e.pointerId);
    if (!from) return;
    const to = point(e);
    const other = [...fingers.current.values()].find(p => p !== from);
    fingers.current.set(e.pointerId,to);
    const current = activeView.current;
    const unit = Math.min(width / e.currentTarget.clientWidth, height / e.currentTarget.clientHeight);
    const span = (p: Point) => other ? Math.max(8, Math.hypot(p.x-other.x,p.y-other.y)) : 1;
    const next = Math.max(1, Math.min(5, current.zoom * span(to) / span(from)));
    // Preserve the geographic point under the pinch midpoint, including
    // when one finger lifts and the gesture becomes a pan again.
    const shift = (axis: "x" | "y") => {
      const mid = (p: Point) => other ? (p[axis] + other[axis]) / 2 : p[axis];
      return unit * (mid(from) / current.zoom - mid(to) / next);
    };
    activeView.current = frame({zoom:next,x:current.x + shift("x"),y:current.y + shift("y")});
    move(activeView.current);
  }
  return <>
    <svg className="b-city" role="img" aria-label="Central Portland map preview" tabIndex={0}
      viewBox={[x - w / 2, y - h / 2, w, h].join(" ")} preserveAspectRatio="xMidYMid slice"
      onPointerDown={start} onPointerMove={pan} onPointerUp={lift}
      onPointerCancel={lift} onLostPointerCapture={lift}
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
