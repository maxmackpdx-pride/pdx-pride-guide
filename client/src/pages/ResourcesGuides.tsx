import { useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, BriefcaseBusiness, ChevronRight, Clipboard, HeartHandshake, House, Phone, ShoppingBasket, Users } from "lucide-react";
import type { ResourceOrg } from "@/lib/resourcesData";
import type { ResourceCardRow as Row } from "./Resources";
import "./ResourcesGuides.css";

// The directory owns names, phone numbers, service areas and eligibility.
// These guides reference those records rather than storing snapshots.
type Topic = "home" | "health" | "people" | "work" | "food";
type Route = [id: string, title: string, keywords: RegExp, topic: Topic, ask: string, ...links: [string, ...string[]][]];
const routes: Route[] = [
  ['rent','I’m behind on rent',/\b(rent|landlord|evict\w*|deposit|housing benefits|hrsn|housing help)\b/, 'home',
   'I need help staying in my home. What is open for applications in my ZIP code, and what deadlines or documents should I know about?',
   ['eviction-housing-crisis-support','Emergency rent assistance','Eviction Defense Project','Older adults & disability: Safety Net'],['oregon-health-plan-ohp','Housing benefits'],['share-vancouver','Housing & shelter access'],['211info','Housing & shelter']],
  ['bill','My utility bill is overdue',/\b(pge|bills?|power|electric\w*|heating|lights?|water|shut ?off|utilities|utility|disconnect\w*|gas bill|pacific power|nw natural)\b/, 'work',
   'My bill is past due. Can we talk about payment options, bill discounts and any disconnection date?',
   ['energy-utility-assistance','Portland General Electric (PGE)','Pacific Power','NW Natural','Multnomah County energy assistance','Older adults & disability: utility support','Weatherization & longer-term savings'],['211info','Water discounts & assistance','Electric assistance','Natural gas assistance']],
  ['grocery','I need groceries',/\b(hungry|hunger|food|pantr\w*|grocer\w*|eat|meals?|snap|ebt|produce|nutrition benefits)\b/, 'food',
   'I need food near my ZIP code. When is the next pickup, do I need an appointment, and can someone else pick up for me?',
   ['food-banks-pantries'],['sunshine-division'],['oregon-health-plan-ohp','Nutrition benefits'],['beaverton-resource-center','Care to Share food pantry connections'],['211info','Food']],
  ['bed','I need a place tonight',/\b(sleep|unsheltered|homeless\w*|shelter\w*|place tonight|place to stay|nowhere to go|couch surfing|live in my car)\b/, 'home',
   'I need somewhere to stay tonight. Which places are taking people now? How do I get in, and what should I do if they are full?',
   ['eviction-housing-crisis-support','Shelter tonight & housing access','Coordinated Access'],['share-vancouver','Housing & shelter access'],['211info','Housing & shelter']],
  ['weather','I need help heating or cooling my home',/\b(hot|heat|cold|cooling|fan|heater|air conditioner|weatherization|warm)\b/, 'home',
   'I need help with the temperature in my home. Is there a place I can go today? Can someone help with equipment or home improvements?',
   ['211info','Heating & cooling resources'],['energy-utility-assistance','Weatherization & longer-term savings']],
  ['phone','I need cheaper phone or internet service',/\b(internet|wi-?fi|phone|broadband|data plan)\b/, 'work',
   'Which phone or internet discounts can I apply for in my ZIP code? What will I pay each month?',
   ['211info','Internet & phone service']],
  ['furniture','I’m moving in with no furniture',/\b(mattress|furniture|couch|moving in|household goods|appliances?)\b/, 'home',
   'I need furniture for my home. Can I apply directly or do I need a referral? Are there delivery options?',
   ['211info','Furniture & household goods','Basic needs']],
  ['benefits','I need help with coverage',/\b(ohp|uninsured|insurance|coverage|health plan|medicaid|enrollment|cco)\b/, 'health',
   'Can someone help me apply or check which plan I have? How do I find out which benefits I can request?',
   ['oregon-health-plan-ohp','Free enrollment help','Already enrolled? Member support'],['211info','Health care']],
  ['travel','I can’t get to an appointment',/\b(bus|ride|transport\w*|transit|travel|get to an appointment)\b/, 'health',
   'I need a ride to an appointment. What options serve my area? How early should I book, and is there a fee?',
   ['211info','Transportation']],
  ['family','I need child care',/\b(child ?care|day ?care|babysit\w*|parenting)\b/, 'people',
   'I’m looking for child care. Who has openings for my child’s age and my schedule? How can I check costs?',
   ['211info','Child care & parenting']],
  ['tax','I need help filing taxes',/\b(tax\w*|itin|w-?2|filing)\b/, 'work',
   'I need help filing my taxes. How do I check eligibility, make an appointment and find out what to bring?',
   ['cash-oregon'],['211info','Financial wellness']],
  ['study','I need help paying for school',/\b(scholar\w*|tuition|college|education|school)\b/, 'people',
   'Are applications open? What are the eligibility rules and when do I need to apply?',
   ['pride-foundation'],['211info','Education']],
  ['jobs','I need work',/\b(jobs?|employment|unemployed|work|laid off|hiring)\b/, 'work',
   'I’m looking for work. Are there openings, job search programs or training options near me?',
   ['211info','Employment'],['homeplate-youth-services','Housing, education & employment connections']],
  ['friends','I want to meet people',/\b(lonely|alone|friends|meet people|community|new in town|social group)\b/, 'people',
   'I’m new here. What’s a good first event or group to try? Do I need to sign up or pay before I go?',
   ['queer-social-club'],['q-center'],['pflag-vancouver'],['211info','Community-specific resources']],
  ['art','I need space or funding for my art',/\b(creative|art|artist\w*|studio|art grants?|arts|grants?|sewing|printmaking)\b/, 'people',
   'Which opportunities fit my project? Are there fees, deadlines or a way to see the space first?',
   ['portland-queer-arts-foundation'],['foundation-for-contemporary-arts'],['independent-publishing-resource-center'],['sincere-studio']]
];
const icons = { home: House, health: HeartHandshake, people: Users, work: BriefcaseBusiness, food: ShoppingBasket };
const categoryGuides: Record<string, string[]> = {
  health: ["benefits", "travel"], safety: ["rent", "bed", "weather", "furniture"],
  money: ["bill", "phone", "tax", "jobs", "rent"], arts: ["art", "study"],
  food: ["grocery"], family: ["family", "travel", "bill"], community: ["friends", "art"],
  youth: ["study", "jobs", "bed"], legal: ["rent", "tax"],
};

export function resourceId(org: ResourceOrg) {
  return org.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function servesRegion(org: ResourceOrg, area: string) {
  if (area === "ALL" || /\bnational\b|^U\.S\.|Pacific Northwest/i.test(org.scope)) return true;
  // The Food Finder covers both states, even though the featured pantries are in Portland.
  if (resourceId(org) === "food-banks-pantries") return true;
  const vancouver = /Vancouver|Southwest Washington|Clark County/i.test(org.scope);
  return area === "VAN" ? vancouver : !vancouver || /\bOregon\b/i.test(org.scope);
}

export function matchesService(org: ResourceOrg, query: string, basic: string) {
  if (!query || basic.toLowerCase().includes(query)) return true;
  const programs = org.programs || [];
  const locations = org.locations || [];
  if (/^[0-9()+ .-]+$/.test(query)) {
    const digits = query.replace(/\D/g, "");
    if (digits.length >= 3 && [org.phone, org.alt, ...programs.map(p => p.phone), ...locations.map(l => l.phone)]
      .some(tel => tel?.startsWith("tel:") && tel.replace(/\D/g, "").includes(digits))) return true;
  }
  const text = [basic, org.howToStart, org.hours, ...programs.flatMap(p => [p.name, p.desc, p.scope, p.addr, p.hours]),
    ...locations.flatMap(l => [l.name, l.address, l.hours])].filter(Boolean).join(" ").toLowerCase();
  return query.split(/\s+/).every(word => text.includes(word));
}

type Tool = { row: Row; program?: ResourceOrg };
export function guideOptions(rows: Row[], categories: string[], query: string, fallback: boolean) {
  const directory = new Map(rows.map(row => [resourceId(row.org), row]));
  const available = routes.flatMap(([id, title, keywords, topic, ask, ...links]) => {
    if (!query && categories.length && !categories.some(c => categoryGuides[c]?.includes(id))) return [];
    const tools: Tool[] = [];
    for (const [provider, ...names] of links) {
      const row = directory.get(provider);
      if (!row) continue;
      if (!names.length) tools.push({ row });
      for (const name of names) {
        const program = row.org.programs?.find(p => p.name === name);
        if (program) tools.push({ row, program });
      }
    }
    return tools.length ? [{ id, title, topic, ask, keywords, tools }] : [];
  });
  const matches = query ? available.filter(guide => guide.keywords.test(query)) : available;
  return matches.length || !fallback ? matches : available;
}

function Question({ text }: { text: string }) {
  const [message, setMessage] = useState("");
  const quote = useRef<HTMLParagraphElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Copied");
    } catch {
      if (quote.current) window.getSelection()?.selectAllChildren(quote.current);
      setMessage("Select the text to copy it.");
    }
  };
  return <div className="ng-question">
    <div><strong>What to ask</strong><button type="button" onClick={copy}><Clipboard size={16} />Copy</button></div>
    <p ref={quote}>{text}</p><small role="status">{message}</small>
  </div>;
}

type GuidesProps = {
  rows: Row[]; categories: string[]; search: string; fallback: boolean; expand: boolean;
  onOpen: (row: Row) => void;
};
export function ResourceGuides({ rows, categories, search, fallback, expand, onOpen }: GuidesProps) {
  const [chosen, choose] = useState("");
  const [expanded, setExpanded] = useState(expand);
  const root = useRef<HTMLElement>(null);
  const previous = useRef("");
  const query = search.trim().toLowerCase();
  const options = guideOptions(rows, categories, query, fallback);
  const guide = options.find(item => item.id === chosen);
  useLayoutEffect(() => {
    if (!previous.current) return;
    const target = root.current?.querySelector<HTMLButtonElement>(chosen ? ".ng-back" : '[data-guide="' + previous.current + '"]');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: chosen ? "start" : "nearest" });
  }, [chosen]);
  if (!options.length) return null;
  const visible = expanded ? options : options.slice(0, 3);
  const words = query.split(/[^a-z0-9]+/).filter(word => word.length > 2);
  const score = ({ row, program }: Tool) => {
    const title = [row.org.name, program?.name].join(" ").toLowerCase();
    return words.filter(word => title.includes(word)).length;
  };

  return <section ref={root} className="needz-guides" aria-label="Step-by-step resource guides">
    {!guide ? <>
      <div className="ng-heading">
        <h2>{query ? "Guides to try" : "What’s happening?"}</h2>
        {options.length > 3 && <button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
          {expanded ? "Show fewer" : "More situations"}
        </button>}
      </div>
      <div className="ng-menu">
        {visible.map(item => {
          const Icon = icons[item.topic];
          return <button type="button" key={item.id} data-guide={item.id}
            onClick={() => { previous.current = item.id; choose(item.id); }}>
            <Icon size={19} aria-hidden /><span>{item.title}</span><ChevronRight size={16} aria-hidden />
          </button>;
        })}
      </div>
    </> : <>
      <button type="button" className="ng-back" onClick={() => choose("")}><ArrowLeft size={16} />Back to guides</button>
      <h2>{guide.title}</h2>
      <div className="ng-plan">
        <div>
          {guide.tools.slice().sort((a, b) => score(b) - score(a)).map(({ row, program }, index) => {
            const service = program || row.org;
            return <details key={row.org.name + service.name} open={index === 0}>
              <summary><small>{program ? row.org.name : row.org.scope}</small><strong>{service.name}</strong></summary>
              <p>{service.howToStart || service.desc}</p>
              {program && <small>{program.scope}</small>}
              <div className="ng-actions">
                {service.phone && <a href={service.phone}><Phone size={15} />Call</a>}
                {service.url && <a href={service.url} target="_blank" rel="noopener noreferrer">{service.cta || "Visit website"}<ArrowUpRight size={16} /></a>}
                <button type="button" onClick={() => onOpen(row)}>Provider details</button>
              </div>
            </details>;
          })}
        </div>
        <div>
          <Question text={guide.ask} key={guide.id} />
          <p>Confirm availability before you go. If they can’t help, ask who else to contact and when to try again.</p>
        </div>
      </div>
    </>}
  </section>;
}
