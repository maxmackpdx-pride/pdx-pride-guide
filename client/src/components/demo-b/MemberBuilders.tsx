import { useState } from "react";
import { Link } from "wouter";
import { Briefcase, CalendarPlus, Car, ChevronDown, Gift, HeartHandshake, House, KeyRound,
  MapPin, Mountain, Palette, Pencil, Plus, Sparkles, Tag, Users } from "lucide-react";
import { roomPath } from "@shared/discoveryRooms";
import { builderHref } from "./builders";

// These are member submissions. Staff actions stay in the permissioned Work
// and Admin panels. Each form owns its eligibility, moderation and upload flow.
const actions = [
  ["eventz","Submit an event",CalendarPlus,builderHref("eventz")],
  ["placez","Add a place",MapPin,builderHref("placez")],
  ["gigz","Post a gig",Briefcase,builderHref("gigz","hiring")],
  ["gigz","Offer my skills",Sparkles,builderHref("gigz","available")],
  ["giftz","Give something",Gift,builderHref("giftz","giving")],
  ["sellz","Sell something",Tag,builderHref("sellz")],
  ["artitz","Post my art",Palette,builderHref("artitz")],
  ["housing","Post housing",KeyRound,builderHref("housing")],
  ["mizzed","Post a Mizzed",Sparkles,builderHref("mizzed")],
  ["scenez","Start a community",Users,builderHref("scenez")],
  ["outzide","Plan an outing",Mountain,builderHref("outzide")],
  ["needz","Suggest a resource",HeartHandshake,builderHref("needz")],
  ["afterz","Host an Afterz",House,roomPath("afterz")],
  ["ridez","Find or offer a ride",Car,roomPath("ridez")],
] as const;

export default function MemberBuilders() {
  const [open, setOpen] = useState(false);
  return <section className="hb-build" aria-label="Builders">
    <div className="hb-build-bar">
      <button type="button" aria-expanded={open} aria-controls="hb-build-options" onClick={()=>setOpen(!open)}>
        <Plus size={18} aria-hidden/>Builders<ChevronDown size={16} aria-hidden/>
      </button>
      <Link href={builderHref("profile")}><Pencil size={16} aria-hidden/>Edit profile</Link>
    </div>
    <div className="hb-build-options" id="hb-build-options" hidden={!open}>
      {actions.map(([world,label,Icon,href])=>
        <Link key={href} href={href} data-world={world} state={world==="eventz" ? {builderFromBrowse:true} : undefined}>
          <Icon size={20} aria-hidden/>
          <span>{label}</span>
        </Link>)}
    </div>
  </section>;
}
