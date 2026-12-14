import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import {
  ArrowUpRight, BriefcaseBusiness, CalendarDays, CarFront, ChevronLeft, ChevronRight,
  Clock3, Coffee, DoorOpen, HandHeart, Heart, House, KeyRound, Lightbulb, Link2,
  MapPin, Martini, MessageCircle, Mountain, Search, ShieldCheck,
  ShoppingBag, ShoppingBasket, Sofa, Sun, Ticket, UserRound, UserRoundCheck,
  Users, Utensils, Waves, type LucideIcon,
} from "lucide-react";
import { Link } from "wouter";
import { worldHref, worlds } from "./WorldSlider2";
import "./WorldTour.css";

type World = typeof worlds[number][0];
type Feature = [icon: LucideIcon, label: string, href?: string];
type Slide = {
  art: string;
  accent: string;
  headline: string;
  intro: string;
  features: Feature[];
  benefit: string;
};

// These are the twelve owner-supplied rev4 headers. Hub uses the home wordmark.
// World IDs and their order stay in sync with the dock, including Glitz on Boardz.
const tour: Record<World, Slide> = {
  hub: {
    art: "zaylist", accent: "--neon-cyan",
    headline: "Your plans. Your people. Your pass.",
    intro: "You’re at the door. The screenshot is 300 photos back. Your pass is in Hub.",
    features: [
      [CalendarDays, "See what’s next on your schedule"],
      [Ticket, "Pull up your pass at the door"],
      [Heart, "Find everything you saved in your Deck"],
    ],
    benefit: "One account connects all your worlds.",
  },
  placez: {
    art: "placez", accent: "--room-placez",
    headline: "Pick the first stop.",
    intro: "Local businesses for us or by us. Coffee before a date. Dinner before the orgy.",
    features: [
      [Coffee, "Meet for coffee", "/directory?type=cafe"],
      [Utensils, "Pick a dinner spot", "/directory?type=restaurant"],
      [Martini, "Find a bar or club", "/directory?type=bar"],
    ],
    benefit: "Follow your favorite spots and see what’s on.",
  },
  afterz: {
    art: "afterz", accent: "--yellow",
    headline: "The night has a second act.",
    intro: "Start an Afterz, set the house rules and decide who gets through the door.",
    features: [
      [Link2, "Text a private invite link"],
      [UserRoundCheck, "Review each guest request"],
      [Users, "Keep track of who’s coming"],
    ],
    benefit: "Sign up to host your own Afterz.",
  },
  outzide: {
    art: "outzide", accent: "--room-outz",
    headline: "The group chat needs a trailhead.",
    intro: "Pick a trail, a beach or a hot spring. Check conditions and see who wants to go.",
    features: [
      [Mountain, "Pick a hiking trail", "/directory?type=outzide&sub=trail"],
      [Waves, "Find a beach", "/directory?type=outzide&sub=beach"],
      [Sun, "Explore hot springs", "/directory?type=outzide&sub=spring"],
    ],
    benefit: "Save the spots you want to come back to.",
  },
  zaydark: {
    art: "zaydark", accent: "--room-zaydark",
    headline: "Still up? Same.",
    intro: "Say hi in City Chat. If you’re looking to meet, go Live when you feel like being found.",
    features: [
      [MessageCircle, "Join the citywide conversation"],
      [UserRound, "Swipe through live profiles"],
      [Heart, "Connect when the feeling’s mutual"],
    ],
    benefit: "Create your own ZayDark profile.",
  },
  mizzed: {
    art: "mizzed", accent: "--room-mizzed",
    headline: "That look across the room.",
    intro: "Post a Mizzed. Give them the place, the night, and what made you look twice.",
    features: [
      [MapPin, "Describe where you crossed paths"],
      [ShieldCheck, "Post without sharing your name"],
      [MessageCircle, "Keep the replies private"],
    ],
    benefit: "Sign up to post your missed connection.",
  },
  ridez: {
    art: "ridez", accent: "--neon-orange",
    headline: "Same direction? Good start.",
    intro: "Ask for a ride to the show or offer the empty seat on your way to the coast.",
    features: [
      [CarFront, "Ask for a ride or offer a seat"],
      [Clock3, "Leave now or plan ahead"],
      [MessageCircle, "Agree on pickup in your inbox"],
    ],
    benefit: "Sign up to arrange a ride.",
  },
  houz: {
    art: "our-hauz", accent: "--room-hauz",
    headline: "Everyone loves a clean sink.",
    intro: "Find a room, fill one or start a household. Ask about the dishes before the deposit.",
    features: [
      [KeyRound, "Browse available rooms", "/boardz?board=housing&intent=offering"],
      [UserRound, "Meet people looking for a room", "/boardz?board=housing&intent=looking"],
      [House, "Find a group starting a household", "/boardz?board=housing&intent=forming"],
    ],
    benefit: "Post your budget and what feels like home.",
  },
  needz: {
    art: "needz", accent: "--green-acid",
    headline: "Food, rent, bills. Start here.",
    intro: "Find local help, who to call and what to ask for.",
    features: [
      [ShoppingBasket, "I need groceries", "/needz?q=groceries"],
      [House, "I’m behind on rent", "/needz?q=rent"],
      [Lightbulb, "My utility bill is overdue", "/needz?q=utilities"],
    ],
    benefit: "Join to save resources. Anyone can browse.",
  },
  gigz: {
    art: "gigz", accent: "--room-gigz-ink",
    headline: "Friday needs a DJ.",
    intro: "Find someone for the booth or find the next gig to put on your calendar.",
    features: [
      [BriefcaseBusiness, "See who’s hiring", "/boardz?board=gigz&intent=hiring"],
      [Users, "Find talent for your event", "/boardz?board=gigz&intent=available"],
      [Search, "Browse all gigs", "/boardz?board=gigz"],
    ],
    benefit: "Make a talent profile so people can find and book you.",
  },
  boardz: {
    art: "glitz", accent: "--yellow",
    headline: "Somebody wants that lamp.",
    intro: "Give away a good thing, buy secondhand or find art from someone in town.",
    features: [
      [HandHeart, "Find free stuff on Giftz", "/boardz?board=giftz&intent=giving"],
      [ShoppingBag, "Shop secondhand on Sellz", "/boardz?board=sellz"],
      [Sofa, "See what people need", "/boardz?board=giftz&intent=iso"],
    ],
    benefit: "Save a find or list something of your own.",
  },
  scenez: {
    art: "scenez", accent: "--neon-cyan",
    headline: "Your people have a group chat.",
    intro: "Find a club, a cause, or a very specific reason to leave the house.",
    features: [
      [Users, "Explore local groups"],
      [DoorOpen, "See how to join"],
      [MessageCircle, "Keep up with group chats and updates"],
    ],
    benefit: "Follow the groups you want to hear from.",
  },
  eventz: {
    art: "eventz", accent: "--room-eventz",
    headline: "Doors at nine. Plans at eight fifty.",
    intro: "See who’s playing, what it costs, and when doors open. Send the flyer to the group chat.",
    features: [
      [CalendarDays, "Browse the lineup by date", "/?drawer=eventz"],
      [Ticket, "Flip through the Flyer Wall", "/flyer-wall"],
      [MessageCircle, "Find a missed connection", "/boardz?board=mizzed"],
    ],
    benefit: "Save events to build your own schedule.",
  },
};

const introSlide: Slide = {
  art: "zaylist", accent: "--neon-cyan",
  headline: "Portland, in person.",
  intro: "You’re not looking for content. You want a flyer, a friend, a gig, or someone to invite over at 3 a.m.",
  features: [
    [Clock3, "Find the door time, the cover, and who’s playing."],
    [Heart, "They took down our flyers. Zaylist is our fuck you back."],
    [MessageCircle, "Got a party? Get it on Zaylist."],
  ],
  benefit: "",
};

type Props = { discovery?: boolean; index: number; showHubLogo: boolean; select: (index: number) => void; join: () => void };

function tourHref(href: string, discovery?: boolean) {
  // The default Gigz room opens Talent. The board URL includes hiring posts too.
  return href === "/boardz?board=gigz" && discovery ? "/b?drawer=gigz&board=gigz" : worldHref(href, discovery);
}

export default function WorldTour({ discovery, index, showHubLogo, select, join }: Props) {
  const rail = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{x:number;y:number} | null>(null);
  const cueUsed = useRef(false);
  const [showNextHint,setShowNextHint] = useState(false);
  const [key, originalName] = worlds[index];
  const name = discovery && key === "boardz" ? "Glitz" : originalName;
  const slideFor = (id: World) => discovery && id === "hub" ? introSlide : tour[id];
  const slide = slideFor(key);
  const accent = discovery && key === "boardz" ? "--b-rose-gold" : slide.accent;
  useLayoutEffect(() => {
    const node = rail.current!;
    const sync = () => { node.scrollLeft = node.clientWidth * index; };
    sync();
    const resize = new ResizeObserver(sync);
    resize.observe(node);
    return () => resize.disconnect();
  }, [index]);

  return <section className="world-tour" aria-label="Explore worlds" aria-roledescription="carousel"
    data-compact-hub={key === "hub" && !showHubLogo || undefined}
    style={{ "--tour-color": "var(" + accent + ", var(--neon-cyan))" } as CSSProperties}>
    <div className="world-tour__nav">
      <button type="button" aria-label="Previous world" onClick={() => select((index + worlds.length - 1) % worlds.length)}><ChevronLeft /></button>
      <button type="button" aria-label="Next world" data-ui-cue={showNextHint ? "world" : undefined} onClick={() => {setShowNextHint(false); select((index + 1) % worlds.length);}}><ChevronRight /></button>
    </div>
    <div className="world-tour__rail" ref={rail}
      onTouchStart={event=>{
        const touch=event.touches[0];
        touchStart.current=event.touches.length===1 && touch ? {x:touch.clientX,y:touch.clientY} : null;
      }}
      onTouchCancel={()=>{touchStart.current=null;}}
      onTouchEnd={event=>{
        const start=touchStart.current, touch=event.changedTouches[0];
        touchStart.current=null;
        if (!start || !touch || cueUsed.current) return;
        const dx=Math.abs(touch.clientX-start.x), dy=Math.abs(touch.clientY-start.y);
        if (dx<40 || dx<=dy*1.2) return;
        cueUsed.current=true;
        setShowNextHint(true);
      }}
      onScroll={event => {
        const node = event.currentTarget;
        if (!node.clientWidth) return;
        const offset = node.scrollLeft / node.clientWidth;
        const next = Math.round(offset);
        if (!worlds[next] || next === index || Math.abs(offset - next) >= .005) return;
        // Native snap stops at every slide. A jump between opposite ends
        // is a stale edge bounce after the wheel already wrapped the tour.
        if (discovery && Math.abs(next - index) === worlds.length - 1) {
          node.scrollLeft = node.clientWidth * index;
          return;
        }
        select(next);
      }}>
      {worlds.map(([id, title], i) => {
        const { art, headline, intro, features } = slideFor(id);
        const actions: Feature[] = discovery && id === "scenez" ? [
          [Users, "Explore local groups", "/b?drawer=scenez"],
          [DoorOpen, "Read community news", "/b?drawer=scenez&tab=news"],
          [MessageCircle, "Find a group chat", "/b?drawer=scenez&tab=chats"],
        ] : features;
        return <article key={id} aria-label={discovery && id === "boardz" ? "Glitz" : title} aria-hidden={index !== i} inert={index !== i}>
          {(id !== "hub" || showHubLogo) && <img className="world-tour__art" alt={id === "hub" ? "Zaylist" : id === "boardz" ? "Glitz Market" : id === "houz" ? "Our Haüz" : title}
            src={id === "hub" ? "/brand/family/zaylist-primary.svg" : "/brand/tour/rev4/" + art + ".webp"}
            draggable={false} loading={i === index ? "eager" : "lazy"} />}
          <div className="world-tour__copy">
            <h2>{headline}</h2>
            <p>{intro}</p>
            <ul>
              {actions.map(([Icon, text, href]) => <li key={text}>
                {href ? <Link href={tourHref(href, discovery)} state={href === "/flyer-wall" ? {flyerFromZaylist: true} : {fromDrawer: true}}><Icon aria-hidden />{text}<ArrowUpRight aria-hidden /></Link>
                  : <span><Icon aria-hidden />{text}</span>}
              </li>)}
            </ul>
          </div>
        </article>;
      })}
    </div>
    <div className="world-tour__foot">
      <button type="button" className="world-tour__join" onClick={join}>Sign up for Zaylist<ArrowUpRight aria-hidden /></button>
      {slide.benefit && <p>{slide.benefit}</p>}
      <div className="world-tour__position" aria-live="polite" aria-atomic="true">
        <span className="sr-only">{name}, {index + 1} of {worlds.length}</span>
        {worlds.map(([id], i) => <i key={id} aria-hidden data-current={index === i || undefined} />)}
      </div>
    </div>
  </section>;
}
