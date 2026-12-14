import { useRef } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { worlds } from "./WorldSlider2";
import "./MobileWorldDock.css";

type Props = {
  index: number;
  discovery?: boolean;
  choose: (index: number) => void;
  openWorld: (index: number) => void;
};

// The bottom control is a quiet, thumb-reachable remote for the one live wheel.
export function MobileWorldDock({ index, discovery, choose, openWorld }: Props) {
  const picker = useRef<HTMLDialogElement>(null);
  const before = (index + worlds.length - 1) % worlds.length;
  const after = (index + 1) % worlds.length;
  const name = (i: number) => discovery && worlds[i][0] === "boardz" ? "Glitz" : worlds[i][1];
  return (
    <>
      <nav className="mobile-world-dock" aria-label="Worlds" data-world-control>
        <button type="button" onClick={() => choose(before)} aria-label={"Previous world, " + name(before)}>
          <ChevronLeft size={18} aria-hidden />{name(before)}
        </button>
        <button type="button" aria-haspopup="dialog" aria-label={name(index) + ", all worlds"}
          onClick={() => picker.current?.showModal()}>
          {name(index)}
          <span aria-hidden>{worlds.map(([id], i) => <i key={id} data-current={i === index || undefined} />)}</span>
        </button>
        <button type="button" onClick={() => choose(after)} aria-label={"Next world, " + name(after)}>
          {name(after)}<ChevronRight size={18} aria-hidden />
        </button>
      </nav>
      <dialog className="world-picker" ref={picker} aria-label="All worlds"
        onClick={e => { if (e.target === e.currentTarget) picker.current?.close(); }}>
        <div>
          <h2>All worlds</h2>
          <button type="button" aria-label="Close world picker" onClick={() => picker.current?.close()}><X size={20} /></button>
          {worlds.map(([id], i) => (
            <button key={id} type="button" aria-current={index === i ? "true" : undefined}
              onClick={() => { picker.current?.close(); openWorld(i); }}>
              {name(i)}
            </button>
          ))}
        </div>
      </dialog>
    </>
  );
}

export default MobileWorldDock;
