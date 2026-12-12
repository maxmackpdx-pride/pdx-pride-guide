import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { CarFront, ChevronLeft, ChevronRight, House, Users } from "lucide-react";
import { worlds } from "./WorldSlider2";
import "./WorldTour.css";

const tour = {
  hub: ["Your night in one place", "See what’s next. Keep gifted covers, comps and everything you heart in your Deck.", "--neon-cyan", House],
  placez: ["Find your spot", "Explore local bars, cafés and businesses. Follow your favorites and see what they’re hosting.", "--room-placez", "our-placez.svg"],
  afterz: ["Keep the night going", "Host a private gathering, share invites and manage your guest list.", "--yellow", "afterz.svg"],
  outzide: ["Head outdoors", "Pick a destination, check conditions and coordinate a ride with others heading out.", "--room-outz", "outz.svg"],
  zaydark: ["Meet after dark", "Join City Chat or go Live. Connect when you both like each other.", "--room-zaydark", "zaydark.svg"],
  mizzed: ["Cross paths again", "Post a missed connection or look for a familiar story from last night.", "--room-mizzed", "mizzed-connection-mobile.webp"],
  ridez: ["Share a ride", "Offer a lift or find one for now or later. Work out the details in your inbox.", "--neon-orange", CarFront],
  houz: ["Find the right fit", "Browse rooms, list an opening or meet people looking to start a household.", "--room-hauz", "my-houz.svg"],
  needz: ["Find support nearby", "Browse local resources by need and get help figuring out what to ask for.", "--green-acid", "needz-mobile.webp"],
  gigz: ["Put your skills to work", "Find local gigs, post a talent card or hire someone for your next event.", "--room-gigz-ink", "gigz-mobile.webp"],
  boardz: ["See what’s up for grabs", "Browse community posts, give things away and save finds for later.", "--neon-cyan", "our-boardz-mobile.webp"],
  scenez: ["Find your people", "Explore groups, request to join and keep up with community chats and updates.", "--neon-cyan", Users],
  eventz: ["Make plans", "Browse the flyer wall, check the forecast and add events to your schedule.", "--room-eventz", "eventz.png"],
} as const;

type Props = { index: number; select: (index: number) => void; join: () => void };

export default function WorldTour({ index, select, join }: Props) {
  const rail = useRef<HTMLDivElement>(null);
  const [key, name] = worlds[index];
  useLayoutEffect(() => {
    const node = rail.current!;
    const sync = () => { node.scrollLeft = node.clientWidth * index; };
    sync();
    const resize = new ResizeObserver(sync);
    resize.observe(node);
    return () => resize.disconnect();
  }, [index]);

  return <section className="world-tour" aria-label="Explore worlds" aria-roledescription="carousel"
    style={{ "--tour-color": "var(" + tour[key][2] + ", var(--neon-cyan))" } as CSSProperties}>
    <div className="world-tour__nav">
      <button type="button" aria-label="Previous world" onClick={() => select((index + worlds.length - 1) % worlds.length)}><ChevronLeft /></button>
      <span aria-live="polite">{name} <small>{index + 1} / {worlds.length}</small></span>
      <button type="button" aria-label="Next world" onClick={() => select((index + 1) % worlds.length)}><ChevronRight /></button>
    </div>
    <div className="world-tour__rail" ref={rail}
      onScroll={event => {
        const node = event.currentTarget;
        const offset = node.scrollLeft / node.clientWidth;
        const next = Math.round(offset);
        if (Math.abs(offset - next) < .005 && next !== index && worlds[next]) select(next);
      }}>
      {worlds.map(([id, title], i) => {
        const [headline, description, , Mark] = tour[id];
        return <article key={id} aria-label={title} aria-hidden={index !== i}>
          {typeof Mark === "string" ? <img loading="lazy" src={"/brand/family/" + Mark} alt="" /> : <Mark aria-hidden="true" />}
          <h2>{headline}</h2>
          <p>{description}</p>
        </article>;
      })}
    </div>
    <button type="button" className="world-tour__join" onClick={join}>Sign up for Zaylist</button>
  </section>;
}
