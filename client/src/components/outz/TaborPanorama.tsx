import { useRef, useState, type KeyboardEvent } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import type { OutzDestination } from "@shared/outz";
import { OutzHero, type OutzEntry } from "./native/NativeOutzideFace";
import "./TaborPanorama.css";

// V9 U85 / XTRAIL and OT1 describe this walk only. One park illustration
// spans the walk. These are ordered stops, not new pins or access directions.
const stops = [
  { name: "Reservoir 6", detail: "West basins" },
  { name: "Reservoir 5", detail: "Oval basin" },
  { name: "Reservoir 1", detail: "South basin" },
];

type Props = {
  entry: OutzEntry;
  reading?: OutzDestination;
  onTrip: (trigger: HTMLButtonElement) => void;
};

export default function TaborPanorama({ entry, reading, onTrip }: Props) {
  const [selected, select] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const buttons = useRef<HTMLDivElement>(null);
  const conditions = [reading?.forecast, reading?.airTempF != null && Math.round(reading.airTempF) + "°F"]
    .filter(Boolean)
    .join(" / ");

  function go(index: number) {
    if (index < 0 || index >= stops.length) return;
    select(index);
    setExpanded(false);
  }

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const index =
      event.key === "ArrowRight"
        ? selected + 1
        : event.key === "ArrowLeft"
          ? selected - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? stops.length - 1
              : -1;
    if (index < 0 || index >= stops.length) return;
    event.preventDefault();
    go(index);
    buttons.current?.querySelectorAll("button")[index]?.focus({ preventScroll: true });
  }

  return (
    <header className="tabor-walk">
      <div className="tabor-meta">
        <span>3 stops</span>
        {conditions && <span>{conditions}</span>}
      </div>
      <h1>{entry.name}</h1>
      <div
        className="tabor-view"
        data-stop={selected}
        onTouchStart={(event) => {
          const point = event.touches[0];
          start.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
        }}
        onTouchCancel={() => {
          start.current = null;
        }}
        onTouchEnd={(event) => {
          if (!start.current) return;
          const dx = event.changedTouches[0].clientX - start.current.x;
          const dy = event.changedTouches[0].clientY - start.current.y;
          start.current = null;
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) go(selected + (dx < 0 ? 1 : -1));
        }}
      >
        <OutzHero entry={entry} wide />
        <div className="tabor-frames" ref={buttons} role="group" aria-label="Walk stops" onKeyDown={move}>
          {stops.map((stop, i) => (
            <button
              key={stop.name}
              type="button"
              aria-label={`Stop ${i + 1} of 3, ${stop.name}, ${stop.detail}`}
              aria-current={selected === i ? "step" : undefined}
              aria-expanded={selected === i ? expanded : undefined}
              onClick={() => (selected === i ? setExpanded(!expanded) : go(i))}
            >
              <span className="tabor-number">{i + 1}</span>
              {selected === i ? (
                <span>
                  <strong>{stop.name}</strong>
                  <span>{stop.detail}</span>
                </span>
              ) : i < selected ? (
                <ChevronLeft aria-hidden />
              ) : (
                <ChevronRight aria-hidden />
              )}
            </button>
          ))}
        </div>
      </div>
      <div className="tabor-labels" role="group" aria-label="Choose a stop" onKeyDown={move}>
        {stops.map((stop, i) => (
          <button key={stop.name} type="button" onClick={() => go(i)} aria-pressed={selected === i}>
            {stop.name}
          </button>
        ))}
      </div>
      {expanded && (
        <div className="tabor-sequence">
          <ol>
            {stops.map((stop, i) => (
              <li key={stop.name} aria-current={selected === i ? "step" : undefined}>
                {stop.name}, {stop.detail.toLowerCase()}
              </li>
            ))}
          </ol>
          <button
            type="button"
            onClick={() => {
              setExpanded(false);
              buttons.current?.querySelectorAll("button")[selected]?.focus();
            }}
          >
            Back to the three stops
          </button>
        </div>
      )}
      <button type="button" className="tabor-trip" onClick={(event) => onTrip(event.currentTarget)}>
        <CalendarDays aria-hidden size={20} /> Your trip
      </button>
      <p className="tabor-credit">
        {entry.kind} · {entry.location}
      </p>
    </header>
  );
}
