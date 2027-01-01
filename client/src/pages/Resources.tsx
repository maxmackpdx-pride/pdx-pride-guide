import { BeforeCalling } from "@/components/resources/FoodPickup";
import RoomDiscoveryCard from '@/components/discovery/RoomDiscoveryCard';
import { NeedzDiscoveryIntro } from '@/components/discovery/RoomDiscoveryIntro';
import { useIncidentalMap } from "@/hooks/useIncidentalMap";
import "@/components/cards/CategoryCardAPI.css";
import { CardDetails, rememberCardOrigin, type CardSize } from "@/components/cards/CardAPI";
import { OpenCardMeta, PausedCard } from "@/components/cards/react19Card";
import { closeOpenCard } from "@/components/cards/react19CardModel";
import { readBrowseCategories } from "@/lib/browseCategoryState";
import { resourceMapHref } from '@/lib/resourceMap';
import { useQuery } from "@tanstack/react-query";
import { CRISIS_LINES, isCrisisQuery, rankForCrisis } from "@/lib/crisisSearch";
import type { CommunitySummary } from "@shared/community";
import {resourceDetailSelection, type EmbeddedResourceDetail} from "@/lib/resourceDetailSelection";
import { mergeCommunityResources } from "@/lib/communityResources";
import OregonUrgentHelp from "@/components/resources/OregonUrgentHelp";
import PlacesPageSwitch from "@/components/places/PlacesPageSwitch";
import { ServiceNameMark } from "@/components/ServiceNameMark";
import { serviceArtwork } from "@shared/serviceIdentity";
import { BrowseHeader, BrowseControls, BrowseLane, type BrowseView } from "@/components/discovery/EventzBrowse";
import { mapBrowseHref } from "@/lib/mapBrowseHref";
import BrowseStatus from "@/components/BrowseStatus";
import "@/components/discovery/DiscoveryFlow.css";
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useReducedMotion } from "motion/react";
import { useTheme } from "@/context/ThemeContext";
import * as Dialog from "@radix-ui/react-dialog";
import {ArrowUpRight,ChevronDown,ShieldAlert,Map,Phone,X} from "lucide-react";
import { ShareIcon } from "@/components/icons/ShareIcon";
import { usePageSeo } from "@/hooks/usePageSeo";
import { RESOURCE_CATEGORIES, type ResourceOrg } from "@/lib/resourcesData";
import { FOOD_PANTRIES, FOOD_RESOURCE } from "@/lib/foodPantries";
import { placeGoogleMapsUrl } from "@/lib/placeLinks";
import { Badge } from "@/components/ds/Badge";
import BoardShareButton from "@/components/BoardShareButton";
import BoardFollowButton from "@/components/BoardFollowButton";
import { resourceLogoLayout } from "@/components/resources/resourceLogoLayout";
import { PlaceCard } from "@/components/ds/PlaceCard";
import { ResourceCardMotif } from "@/components/resources/ResourceCardMotif";
import { NeedzHeartbeatBackdrop } from "@/components/resources/NeedzHeartbeatBackdrop";
import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow/latin-700.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-600.css";
import "./Resources.css";
import { matchesService, ResourceGuides, resourceId, servesRegion } from "./ResourcesGuides";
import "@/components/discovery/EventzDetail.css";
import "@/components/discovery/OpenCardContinuity.css";
import HeartButton from "@/components/HeartButton";
import { LoadMore, useProgressiveList } from "@/hooks/useProgressiveList";

const CommunityWorkspace = lazy(() => import("./Community"));
const ResourceDirectoryMap = lazy(() => import("@/components/DirectoryMap"));

const CATEGORIES = RESOURCE_CATEGORIES;
const LABELS = [
  "Health & care",
  "Safety & basic needs",
  "Food & groceries",
  "Rights & advocacy",
  "Youth support",
  "Find Your People",
  "Family & elders",
  "Work & money",
  "Arts & spaces",
  "Mental health & peer support",
  "Harm reduction",
];
const ROWS = CATEGORIES.flatMap((category) =>
  (category.id === "food"
    ? [...category.orgs, FOOD_RESOURCE]
    : category.orgs
  ).map((org) => ({ org, category })),
);
export type ResourceCardRow = (typeof ROWS)[number] & { community?: CommunitySummary; communityOnly?: boolean; sectionCategory?: (typeof RESOURCE_CATEGORIES)[number] };
type Row = ResourceCardRow;

// Older links use the provider name or alias. Map cards pass their selection directly.
function selectResource(rows: Row[], search: string, embedded?: EmbeddedResourceDetail) {
  const selection = resourceDetailSelection(rows, search, embedded);
  if (selection.row || embedded) return selection;
  const params = new URLSearchParams(search);
  const id = params.get("resource");
  if (!id || params.get("community")) return selection;
  const provider = ROWS.find(row => resourceId(row.org) === id);
  return provider ? { ...selection, row: provider } : selection;
}

function ProviderShare({ row }: { row: Row }) {
  const { org, community } = row;
  const share = (window as any).ZayShare;
  if (community || !share?.open) {
    return <BoardShareButton title={org.name} path={resourceMapHref(org.name, community?.slug)} />;
  }
  return <button type="button" className="board-share-button pdx-glass-rebind" aria-label={`Share ${org.name}`}
    onClick={() => share.open({
      world: "needz", id: resourceId(org), title: org.name, detail: org.sub || org.scope,
      image: serviceArtwork(org, org.logo, true) || "/brand/family/needz-mobile.webp",
    })}>
    <ShareIcon size={17} aria-hidden />
  </button>;
}

function categoriesFor(row: Row) {
  return CATEGORIES.filter((category) =>
    category.id === row.category.id || row.org.categoryIds?.includes(category.id),
  );
}
function tagsFor(row: Row) {
  const section = row.sectionCategory ?? row.category;
  const categoryTags = [section, ...categoriesFor(row).filter((tag) => tag.id !== section.id)];
  const specialtyTags = row.org.transSpecialist
    ? [{ id: "trans-friends", name: "TRANS FRIENDS", color: "var(--res-trans-blue)" }]
    : [];
  return [...categoryTags, ...specialtyTags, ...(row.org.serviceTags || []).map((name) => ({ id: `service-${section.id}-${name}`, name, color: section.color }))];
}

const HOTLINES = [
  {
    name: "988",
    description: "Suicide & Crisis Lifeline · call or text",
    tel: "988",
  },
  { name: "Call to Safety", description: "503-235-5333", tel: "5032355333" },
  {
    name: "The Trevor Project",
    description: "866-488-7386",
    tel: "18664887386",
  },
  { name: "Trans Lifeline", description: "877-565-8860", tel: "18775658860" },
];

function Mark({ org, allowArtwork = true, iconOnly = false }: { org: ResourceOrg; allowArtwork?: boolean; iconOnly?: boolean }) {
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const artwork = allowArtwork ? serviceArtwork(org, org.logo) : null;
  return artwork && failedLogo !== artwork ? (
    <img
      className={`rg-logo${org.logoSurface === "light" ? " rg-logo--light" : ""}`}
      src={artwork}
      onError={() => setFailedLogo(artwork)}
      alt={`${org.name} logo`}
      loading="lazy"
    />
  ) : (
    <ServiceNameMark source={org} iconOnly={iconOnly} />
  );
}

function SupportNumber({ name, number, tel }: { name: string; number: string; tel: string }) {
  return (
    <a className="pdx-glass-rebind pdxBtn rg-safety-crisis" href={`tel:${tel}`}>
      <Phone size={18} aria-hidden="true" />
      <span>{name}<strong>{number}</strong></span>
      <ArrowUpRight size={18} aria-hidden="true" />
    </a>
  );
}

function ResourcePhone({ org, href, label }: { org: ResourceOrg; href?: string; label?: string }) {
  const phone = href || org.phone;
  if (!phone) return null;
  const caption = label || org.phoneLabel || "";
  const matched = caption.match(/(?:\+?1[- .]?)?\(?\d{3}\)?[- .]\d{3}[- .]\d{4}(?:\s*(?:ext\.?|x)\s*\d+)?/i);
  const digits = phone.replace(/^tel:/, "").replace(/\D/g, "");
  const national = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  const number = matched?.[0] || (national.length === 10 ? `${national.slice(0, 3)}-${national.slice(3, 6)}-${national.slice(6)}` : phone.replace(/^tel:/, ""));
  const before = matched ? caption.slice(0, matched.index).replace(/[:\s·–-]+$/, "") : caption;
  const after = matched ? caption.slice((matched.index || 0) + matched[0].length).replace(/^[\s·–-]+/, "") : "";
  return <div className="rg-phone-block">
    <SupportNumber name={before || `Call ${org.name}`} number={number} tel={phone.replace(/^tel:/, "")} />
    {after && <p className="rg-phone-note">{after}</p>}
  </div>;
}

function SafetyNotice({ openCard = false, emergencyActionsShown = false }: { openCard?: boolean; emergencyActionsShown?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  return (
    <aside className={openCard ? "rg-safety-prompt rg-safety-open" : "pdxPlace pdx-glass-rebind rg-safety-prompt rg-safety-summary"} style={{ "--c": "var(--neon-red)", "--_c": "var(--neon-red)" } as CSSProperties} aria-label="Urgent safety help">
      <div className={openCard ? "rg-safety-open-body" : "pdxPlace__body pdx-glass-card pdx-glass-rebind"}>
        {!openCard && <div className="pdxPlace__sheen pdx-glass-sheen--specular" aria-hidden="true" />}
        {!openCard && <div className="pdx-refract-seam rg-card-top-rule" aria-hidden="true" />}
        {!openCard && <ResourceCardMotif glass name="Immediate danger safety support" category="safety" />}
        {!openCard && <div className="rg-card-vignette" aria-hidden="true" />}
        <div className="rg-safety-content">
      {!emergencyActionsShown && <><div className="rg-safety-heading">
        {openCard && <ShieldAlert size={28} aria-hidden="true" />}
        <div>
          {openCard ? <span className="pdxPlace__cat pdx-glass-rebind"><Badge color="var(--neon-orange)" size="sm">Immediate safety</Badge></span> : <span className="rg-safety-kicker"><ShieldAlert size={24} aria-hidden="true" />Immediate safety</span>}
          <h3>{openCard ? "ARE YOU SAFE?" : "In immediate danger?"}</h3>
        </div>
        {!openCard && <div className="rg-safety-motif" aria-hidden="true">
          <svg viewBox="0 0 180 180" className="rg-safety-draft" fill="none">
            <circle cx="90" cy="90" r="68" />
            <circle cx="90" cy="90" r="58" strokeDasharray="3 7" />
            <path d="M8 90h28m108 0h28M90 8v28m0 108v28M28 40V24h16m92 0h16v16M28 140v16h16m92 0h16v-16M18 168h144M18 162v12m144-12v12" />
          </svg>
          <ShieldAlert className="rg-safety-motif-mark" strokeWidth={1.25} />
        </div>}
      </div>
      <p className="rg-safety-lead">If you or someone else is in danger right now, call 911 if you can do so safely.</p>
      <a className="pdx-glass-rebind pdxBtn pdxBtn--solid rg-safety-emergency" href="tel:911"><Phone size={18} aria-hidden="true" /> Call 911</a></>}
      {openCard && <>{!emergencyActionsShown && <a className="pdx-glass-rebind pdxBtn rd-emergency-text" href="sms:911">Text 911 if you can’t call <ArrowUpRight size={18} /></a>}<p className="rd-safety-text-guide">Call if you can. If speaking is unsafe or impossible, text 911 with your exact location and a short description of the emergency. Send it only to 911, not a group, and follow the dispatcher’s instructions. Washington has statewide text-to-911; Oregon availability varies. If you receive a message that texting is unavailable, call if you can do so safely. Texts can be delayed or fail to arrive.</p><div className="rg-safety-law-links"><a href="https://www.oregon.gov/OEM/911/Pages/Text-to-9-1-1.aspx" target="_blank" rel="noopener noreferrer">Oregon text-to-911 guidance <ArrowUpRight size={16} strokeWidth={2.2} aria-hidden="true" className="zl-inline-icon" /></a><a href="https://m.mil.wa.gov/texting911" target="_blank" rel="noopener noreferrer">Washington text-to-911 guidance <ArrowUpRight size={16} strokeWidth={2.2} aria-hidden="true" className="zl-inline-icon" /></a></div></>}
      {!openCard && <button type="button" className="rg-safety-expand" aria-expanded={expanded} aria-controls={detailsId} onClick={() => setExpanded(!expanded)}>
        <span className="rg-safety-expand-copy">
          <strong>{expanded ? "Hide safety & support options" : "Show safety & support options"}</strong>
          <small>Domestic violence guidance · confidential support · Call to Safety</small>
        </span>
        <span className="rg-safety-expand-indicator" aria-hidden="true">{expanded ? "−" : "+"}</span>
      </button>}
      <div id={detailsId} hidden={!openCard && !expanded}>
      {openCard && <OregonUrgentHelp />}
      <details className="rg-safety-law">
        <summary>Domestic violence in Oregon. What counts?</summary>
        <div>
          <p><strong>Roommate abuse counts, too.</strong> Call to Safety explicitly includes roommates in its domestic violence guidance. Abuse can include threats, emotional abuse, financial control, isolation, physical harm, or sexual violence. You can reach out for safety planning, emotional support, and referrals.</p>
          <p><strong>Getting help and qualifying for a court order are different.</strong> You do not need a restraining order to contact Call to Safety. Specific services and legal protections have their own eligibility rules.</p>
          <p><strong>What Oregon law says:</strong> ORS 135.230 defines domestic violence as abuse between family or household members. Its definition of abuse includes:</p>
          <ul>
            <li>Hurting someone physically, or trying to.</li>
            <li>Making someone fear serious physical harm that is about to happen.</li>
            <li>Sexual abuse.</li>
          </ul>
          <p>The law includes requirements about intent or recklessness and the relationship between the people involved. The full rules are linked below.</p>
          <p><strong>Restraining orders:</strong> A FAPA order has specific family or intimate-relationship requirements; being roommates alone does not automatically qualify. Other protective orders or housing protections may apply. An advocate or legal aid provider can help you work out which options fit.</p>
          <p>You deserve support if someone is hurting, controlling, or threatening you. Don’t rule yourself out because they are “just a roommate.”</p>
          <div className="rg-safety-law-links">
            <a href="https://calltosafety.org/resources/quick-facts/" target="_blank" rel="noopener noreferrer">Call to Safety: domestic violence includes roommates <ArrowUpRight size={16} strokeWidth={2.2} aria-hidden="true" className="zl-inline-icon" /></a>
            <a href="https://calltosafety.org/services/crisis-line/" target="_blank" rel="noopener noreferrer">Support, safety planning & referrals <ArrowUpRight size={16} strokeWidth={2.2} aria-hidden="true" className="zl-inline-icon" /></a>
            <a href="https://oregonlawhelp.org/topics/housing/rental-housing/housing-protections-victims-domestic-violence-and-certain-other-crimes" target="_blank" rel="noopener noreferrer">Oregon housing protections for survivors <ArrowUpRight size={16} strokeWidth={2.2} aria-hidden="true" className="zl-inline-icon" /></a>
            <a href="https://oregonlawhelp.org/topics/safety/restraining-orders-oregon/oregons-five-restraining-orders/family-abuse-restraining-order-fapa" target="_blank" rel="noopener noreferrer">Who can get a family-abuse restraining order? <ArrowUpRight size={16} strokeWidth={2.2} aria-hidden="true" className="zl-inline-icon" /></a>
            <a href="https://www.oregonlegislature.gov/bills_laws/ors/ors135.html" target="_blank" rel="noopener noreferrer">Read ORS 135.230 <ArrowUpRight size={16} strokeWidth={2.2} aria-hidden="true" className="zl-inline-icon" /></a>
            <a href="https://www.oregonlegislature.gov/bills_laws/ors/ors107.html" target="_blank" rel="noopener noreferrer">Read ORS 107.705 <ArrowUpRight size={16} strokeWidth={2.2} aria-hidden="true" className="zl-inline-icon" /></a>
            <a href="https://www.courts.oregon.gov/programs/family/domestic-violence/Pages/restraining.aspx" target="_blank" rel="noopener noreferrer">Oregon Courts: restraining orders <ArrowUpRight size={16} strokeWidth={2.2} aria-hidden="true" className="zl-inline-icon" /></a>
          </div>
          <small>General legal information, not individual legal advice. Sources checked September 30, 2026.</small>
        </div>
      </details>
      <div className="rg-safety-support">
        <h4>You don’t have to figure this out alone.</h4>
        <p>For abuse by a partner, family member, roommate, or caregiver, talk with a Call to Safety advocate. Support is free, confidential, and available 24/7. You don’t need to know the legal label to call.</p>
        {!openCard && <SupportNumber name="Call to Safety · Local" number="503-235-5333" tel="+15032355333" />}
        <a className="rg-safety-source" href="https://calltosafety.org/services/" target="_blank" rel="noopener noreferrer">Support options & service details <ArrowUpRight size={13} /></a>
      </div>
      </div>

        </div>
      </div>
    </aside>
  );
}

/** Pinned above results when the search reads as a crisis: reach a person first, browse second. */
function CrisisPin() {
  return (
    <section className="needz-crisis-pin" aria-label="Crisis lines" role="region">
      <h2>If you need someone right now</h2>
      <p>Free and confidential. Call 911 if you are in immediate danger.</p>
      <ul>
        {CRISIS_LINES.map(line => (
          <li key={line.tel}>
            <div><strong>{line.name}</strong><span>{line.note}</span></div>
            <div className="needz-crisis-actions">
              <a className="rg-talk-call" href={`tel:${line.tel}`}><Phone size={16} aria-hidden="true" /> {line.number}</a>
              {line.text && <a className="rg-talk-text" href={line.text.href}>{line.text.label}</a>}
              <a className="rg-safety-source" href={line.source} target="_blank" rel="noopener noreferrer">Official site <ArrowUpRight size={13} aria-hidden="true" /></a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const TALK_GROUPS = [
  { title: "Crisis & safety support", lines: [
    { name: "Suicide & Crisis Lifeline", number: "988", tel: "988", note: "Call or text for emotional distress or a mental health crisis.", hours: "24/7", source: "https://988lifeline.org/" },
    { name: "The Trevor Project", number: "866-488-7386", tel: "18664887386", note: "Crisis counselors for LGBTQ+ young people. Text START to 678678 or use online chat.", hours: "24/7", source: "https://www.thetrevorproject.org/get-help/" },
    { name: "Call to Safety", number: "503-235-5333", tel: "15032355333", note: "Portland local line for domestic and sexual violence support, including abuse by roommates. Safety planning and referrals.", hours: "24/7 · Free and confidential", source: "https://calltosafety.org/services/crisis-line/" },
  ] },
  { title: "Queer people to talk to", lines: [
    { name: "Trans Lifeline", number: "877-565-8860", tel: "18775658860", note: "Trans peer support for trans and questioning people. You don’t have to be in crisis.", hours: "Mon to Fri 10am to 6pm PT · Check site for closures", source: "https://translifeline.org/hotline/" },
    { name: "LGBT National Hotline", number: "888-843-4564", tel: "18888434564", note: "LGBTQ+ peer support, identity, relationships, and coming out.", hours: "Mon to Fri 11am to 8pm · Sat 9am to 2pm PT", source: "https://lgbthotline.org/national-hotline/" },
    { name: "LGBT National Youth Talkline", number: "800-246-7743", tel: "18002467743", note: "Peer support for young people navigating identity, family, school, and relationships.", hours: "Mon to Fri 11am to 8pm · Sat 9am to 2pm PT", source: "https://lgbthotline.org/youth-talkline/" },
    { name: "LGBT National Senior Hotline", number: "888-234-7243", tel: "18882347243", note: "Support around LGBTQ+ aging, relationships, family, and elder abuse.", hours: "Mon to Fri 11am to 8pm · Sat 9am to 2pm PT", source: "https://lgbthotline.org/senior-hotline/" },
  ] },
  { title: "OHP & local services", lines: [
    { name: "OHP member support", number: "800-273-0557", tel: "18002730557", note: "Oregon Health Plan member questions, concerns, and complaints. For plan-specific care, contact your CCO.", hours: "TTY 711 · See official site for availability", source: "https://www.oregon.gov/oha/OHP/Pages/Contact-Us.aspx" },
    { name: "Apply for OHP", number: "800-699-9075", tel: "18006999075", note: "Help applying for Oregon Health Plan coverage.", hours: "Mon to Fri 7am to 6pm PT · TTY 711", source: "https://www.oregon.gov/oha/OHP/Pages/Contact-Us.aspx" },
    { name: "211info · Oregon", number: "211", tel: "211", note: "Find housing, food, health care and other services in Oregon.", hours: "Check official site for current hours", source: "https://www.211info.org/" },
  ] },
];

function talkLineStatus(name: string, hours: string, now: Date) {
  if (hours.startsWith("24/7")) return { label: "Open now", open: true };
  const schedule = name === "Trans Lifeline"
    ? { weekdays: [1, 2, 3, 4, 5], start: 10, end: 18, saturday: null }
    : name.startsWith("LGBT National")
      ? { weekdays: [1, 2, 3, 4, 5], start: 11, end: 20, saturday: { start: 9, end: 14 } }
      : name === "Apply for OHP"
        ? { weekdays: [1, 2, 3, 4, 5], start: 7, end: 18, saturday: null }
        : null;
  if (!schedule) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23",
  }).formatToParts(now);
  const value = (type: string) => parts.find(part => part.type === type)?.value || "";
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const day = dayNames.indexOf(value("weekday"));
  const time = Number(value("hour")) + Number(value("minute")) / 60;
  const today = day === 6 ? schedule.saturday : schedule.weekdays.includes(day) ? schedule : null;
  if (today && time >= today.start && time < today.end) return { label: "Open now", open: true };
  for (let offset = 0; offset < 7; offset += 1) {
    const nextDay = (day + offset) % 7;
    const next = nextDay === 6 ? schedule.saturday : schedule.weekdays.includes(nextDay) ? schedule : null;
    if (!next || (offset === 0 && time >= next.start)) continue;
    const hour = next.start > 12 ? `${next.start - 12}pm` : `${next.start}am`;
    return { label: `Opens ${offset === 0 ? "" : offset === 1 ? "tomorrow " : `${dayNames[nextDay]} `}${hour}`, open: false };
  }
  return null;
}

function TalkOptions() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className="rg-support rg-support-open rg-talk-options">
      {TALK_GROUPS.map((group) => (
        <section className="rg-talk-group" key={group.title} aria-label={group.title}>
          <h3>{group.title}</h3>
          <div className="rg-support-numbers">
            {group.lines.map((line) => {
              const status = talkLineStatus(line.name, line.hours, now);
              return (
              <div className="rg-talk-option" id={`talk-${line.tel}`} tabIndex={-1} key={line.tel}>
                <div className="rg-talk-option-main">
                  <div className="rg-talk-option-copy">
                    {status && <span className="rg-talk-status" data-open={status.open}>{status.label}</span>}
                    <h4>{line.name === "Suicide & Crisis Lifeline" ? "988 Suicide & Crisis Lifeline" : line.name}</h4>
                    <p>{line.note}</p>
                    <small>{line.number} · {line.hours}</small>
                  </div>
                  <div className="rg-talk-option-actions">
                    {(line.tel === "988" || line.name === "The Trevor Project") && <a className="rg-talk-text" href={line.tel === "988" ? "sms:988" : "sms:678678?body=START"}>Text</a>}
                    <a className="rg-talk-call" href={`tel:${line.tel}`}><Phone size={16} aria-hidden="true" /> Call</a>
                  </div>
                </div>
                <a className="rg-safety-source" href={line.source} target="_blank" rel="noopener noreferrer">Official service details <ArrowUpRight size={13} aria-hidden="true" /></a>
              </div>
            ); })}
          </div>
        </section>
      ))}
      <small>Numbers and service pages checked September 30, 2026. Status follows listed Pacific hours; check providers for closures.</small>
    </div>
  );
}

function Support({ showSafety = true, openCard = false }: { showSafety?: boolean; openCard?: boolean }) {
  return (
    <div className={openCard ? "rg-support rg-support-open" : "rg-support"}>
      {showSafety && <SafetyNotice openCard={openCard} />}
      {!openCard && <div className="rg-talk">
        <span className="rg-eyebrow">Find local services</span>
        <h3>Start with 211.</h3>
        <p>
          A connection to housing, food, health care, and other services in
          Oregon through <a href="https://www.211info.org/">211info</a> and in Vancouver through <a href="https://wa211.org/">Washington 211</a>.
        </p>
        <a className="pdx-glass-rebind pdxBtn pdxBtn--solid" href="tel:211">
          Call 211 <ArrowUpRight size={16} />
        </a>
      </div>}
      {!openCard && <div className="rg-support-numbers">
        {HOTLINES.filter((h) => !showSafety || h.name !== "Call to Safety").map((h) => (
          <SupportNumber
            key={h.tel}
            name={h.tel === "988" ? "Suicide & Crisis Lifeline" : h.name}
            number={h.tel === "988" ? "988" : h.description}
            tel={h.tel}
          />
        ))}
      </div>}
    </div>
  );
}

// Reuse the same provider data, hours and actions without mounting the browse page.
export function NeedzSupportOptions({ door }: { door: "talk" | "urgent" }) {
  return door === "talk" ? <TalkOptions /> :
    <div className="rg-support rg-support-open"><SafetyNotice openCard emergencyActionsShown /></div>;
}

// A contact check is narrower than a review of the service page. Keep its date separate.
function ProviderFacts({ org }: { org: ResourceOrg }) {
  const source = org.sourceUrl || org.url;
  const contact = org.contactSourceUrl;
  return <section className="nz-provider-facts" aria-label="Service information">
    <span className="rg-eyebrow">Directory description</span>
    <Dialog.Description>{org.desc}</Dialog.Description>
    {source ? <a className="rg-source-check" href={source} target="_blank" rel="noopener noreferrer">
      {source === org.url && org.cta ? org.cta : "Read source"} <ArrowUpRight size={16} aria-hidden />
    </a> : <p>Source unknown</p>}
    <p>Last checked · {org.sourceChecked || "Unknown"}</p>
    <span className="rg-eyebrow">Hours</span>
    <p>{org.hours || "Unknown"}</p>
    <p>Availability unconfirmed. Check with the provider before visiting.</p>
    {contact && contact !== source && contact !== org.url &&
      <a className="rg-source-check" href={contact} target="_blank" rel="noopener noreferrer">
        Contact source <ArrowUpRight size={16} aria-hidden />
      </a>}
    {org.contactChecked && (contact !== source || org.contactChecked !== org.sourceChecked) &&
      <p>Contact details checked · {org.contactChecked}</p>}
  </section>;
}

function FoodPantryList() {
  return (
    <div className="rg-food-list">
      <p className="rg-food-note">
        Hours checked September 30, 2026 · Portland time. Check the provider’s
        site for closures before visiting.
      </p>
      {FOOD_PANTRIES.map((pantry) => (
        <details key={pantry.name}>
          <summary>
            <strong>{pantry.name}</strong>
            <span>{pantry.hours}</span>
          </summary>
          <div className="rg-food-visit">
            <p>{pantry.address}</p>
            <p>{pantry.note}</p>
            <a href={pantry.url} target="_blank" rel="noopener noreferrer">
              Visit official site <ArrowUpRight size={14} />
            </a>
          </div>
        </details>
      ))}
    </div>
  );
}

function ResourceLocationMap({ org, color, initiallyOpen = false }: { org: ResourceOrg; color: string; initiallyOpen?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  const incidentalMap = useIncidentalMap(open, org.name);
  const locations = org.locations || (org.addr ? [{ name: org.name, address: org.addr, lat: org.lat, lng: org.lng }] : []);
  if (!locations.length) return null;
  const pins = locations.flatMap((location, i) => location.lat != null && location.lng != null ? [{
    id: i + 1, name: location.name, type: "nonprofit", address: location.address,
    neighborhood: null, lat: location.lat, lng: location.lng,
  }] : []);
  return <section className="rg-resource-map" style={{ "--resource-accent": color } as CSSProperties} aria-label={`Locations for ${org.name}`} onClick={(event) => event.stopPropagation()}>
    <button className="pdx-glass-rebind pdxBtn rg-map-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide map & directions" : "Map & directions"}</button>
    {open && <>
      {pins.length > 0 && <div ref={incidentalMap.ref} className="rg-resource-map-canvas" data-vaul-no-drag>
        {incidentalMap.active && <Suspense fallback={<span className="rg-map-loading" role="status">Loading map…</span>}>
          <ResourceDirectoryMap cameraMemory={incidentalMap.memory} businesses={pins} height="100%" showKey={false} interactive={false} focusBusiness minimap accent={color} />
        </Suspense>}
      </div>}
      {pins.length > 0 && <small className="rg-map-credit">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> · © <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a></small>}
      {locations.map((location) => <a key={location.address} className="pdx-glass-rebind pdxBtn" href={placeGoogleMapsUrl({ address: location.address, name: location.name })} target="_blank" rel="noopener noreferrer">{location.address} <ArrowUpRight size={16} /></a>)}
    </>}
  </section>;
}

// Preserve the original resource card artwork and optical logo treatment.
const RESOURCE_CARD_CAPTIONS: Record<string, string> = {
 "Family Peace Center of Washington County": "Family Peace Center",
 "Virginia Garcia · Beaverton Wellness Center": "Beaverton Wellness Center",
 "PFLAG Vancouver": "Vancouver, WA",
 "YWCA Clark County · SafeChoice": "SafeChoice",

 "Oregon Health Plan (OHP)": "Oregon Health Plan (OHP)",
 "Multnomah County · Free Outreach Testing": "Free Outreach Testing",
 "Oregon Free HIV & Syphilis Lab Testing": "Free HIV & Syphilis Testing",
 "CAP Northwest & Our House": "Our House",
 "OHSU Transgender Health Program": "Transgender Health Program",
 "Marsha's Folx | Bradley Angle": "Marsha’s Folx",
 "WERQ Together": "WERQ Together",
 "New Avenues for Youth / SMYRC": "SMYRC",
 "The Living Room": "The Living Room",
 "TransActive Gender Project": "TransActive Gender Project",
 "Pairs With Pride": "Pairs With Pride",
 "Oregon Department of Veterans' Affairs": "Oregon Veterans’ Affairs",
 "Northwest Gender Alliance": "Northwest Gender Alliance",
 "Portland Small Business Development Center": "Portland Small Business Development Center",
 "Independent Publishing Resource Center": "Independent Publishing Resource Center",
 "Multnomah County Harm Reduction": "Harm Reduction",
 "HIV Alliance · Syringe Services": "Syringe Services",
 "Just in Case Oregon · Free Naloxone": "Free Naloxone",
 "Food banks & pantries": "Food Banks & Pantries",
};

export const ResourceCard = memo(function ResourceCard({
  row,
  onOpen,
  size = "tall",
}: {
  row: Row;
  onOpen: (row: Row) => void;
  size?: CardSize;
}) {
  const { org } = row;
  const category = row.sectionCategory ?? row.category;
  return (
    <PlaceCard
      name={org.name}
      displayName={RESOURCE_CARD_CAPTIONS[org.name] ?? org.name}
      decoration={<><div className="rg-card-vignette" aria-hidden="true" /><div className="pdx-refract-seam rg-card-top-rule" aria-hidden="true" /><ResourceCardMotif glass name={org.name} category={category.id} />{size === "small" && <HeartButton kind="resource" refId={org.name} snapshot={{ title: org.name, subtitle: category.name, href: resourceMapHref(org.name, row.community?.slug) }} />}</>}
      data-optical-logo={org.name}
      data-card-category="needz"
      onClickCapture={rememberCardOrigin}
      data-card-size={size}
      variant={size === "wide" ? "compact" : undefined}
      style={resourceLogoLayout(org.name) as CSSProperties}
      categoryLabel={category.name}
      categoryTags={tagsFor(row).slice(0, 2)}
      accentColor={category.color}
      logoUrl={serviceArtwork(org, org.logo, true) || undefined}
      logoFallback={<Mark org={org} allowArtwork={false} iconOnly />}
      description={org.desc}
      shareUrl={`https://www.zaylist.com${resourceMapHref(org.name, row.community?.slug)}`}
      className={`rg-directory-card rg-category-${category.id} pdxPlace--clickable${org.logoSurface === "light" ? " rg-directory-card--light-logo" : ""}`}
      onClick={() => onOpen(row)}
      footer={
        <div className="rg-directory-footer">
          {size !== "small" && <HeartButton kind="resource" refId={org.name} snapshot={{ title: org.name, subtitle: category.name, href: resourceMapHref(org.name, row.community?.slug) }} />}
          <button className={`pdx-glass-rebind pdxBtn${["safety", "legal", "arts", "youth", "harm-reduction"].includes(category.id) ? " rg-contact-white" : ""}`} aria-label={`View details for ${org.name}`} onClick={event => { event.stopPropagation(); onOpen(row); }}>
            View details <ArrowUpRight size={16} />
          </button>
        </div>
      }
    />
  );
});

export type ResourcesProps = { params?: unknown; embeddedDetail?: EmbeddedResourceDetail; onEmbeddedClose?: () => void; sharedMap?: boolean };

export default function Resources({embeddedDetail, onEmbeddedClose, sharedMap = false}: ResourcesProps = {}) {
  const { calmMode } = useTheme();
  const reducedMotion = useReducedMotion();
  const quietMotion = calmMode || reducedMotion;
  const [location, navigate] = useLocation();
  const locationSearch = useSearch();
  useEffect(() => {
    if (embeddedDetail) return;
    if (location === "/resources" || location === "/rezources") navigate(`/needz${window.location.search}${window.location.hash}`, { replace: true });
  }, [location, navigate, embeddedDetail]);
  usePageSeo(
    "NEEDZ | Zaylist",
    "Art, community, opportunity, care, and support for queer and trans Oregon. Explore local organizations and food pantries to find your next connection.",
    {skip: Boolean(embeddedDetail)},
  );
  const readBrowseState = () => {
    const params = new URLSearchParams(window.location.search);
    const ids = readBrowseCategories(params, "cat", id => RESOURCE_CATEGORIES.some(c => c.id === id));
    return { ids: params.get("view") === "all" ? [] : ids, query: params.get("q") || "", layout: params.get("layout") === "browse" ? "browse" as const : "grid" as const, mode: params.get("door") === "talk" ? "talk" as const : "directory" as const };
  };
  const communities = useQuery<CommunitySummary[]>({ queryKey: ["/api/communities"] });
  const allRows = useMemo(() => mergeCommunityResources(ROWS, communities.data || [], CATEGORIES.find(c => c.id === "community")!), [communities.data]);
  const [area, setArea] = useState("ALL");
  const [showGuides, setShowGuides] = useState(false);
  const areaRows = useMemo(() => allRows.filter(row => servesRegion(row.org, area)), [allRows, area]);
  const guideRows = useMemo(() => ROWS.filter(row => servesRegion(row.org, area)), [area]);
  const [initial] = useState(readBrowseState);
  const [safetyPlacement] = useState(() => Math.random());
  const [safetyRank, setSafetyRank] = useState<number | null>(null);
  const [categoryIds, setCategoryIds] = useState<string[]>(initial.ids);
  const [searchQuery, setSearchQuery] = useState(initial.query);
  const [mode, setMode] = useState<"directory" | "talk">(initial.mode);
  const [browseView, setBrowseView] = useState<BrowseView>(initial.layout);
  const [supportOpen, setSupportOpen] = useState(false);
  const [supportMounted, setSupportMounted] = useState(false);
  if (supportOpen && !supportMounted) setSupportMounted(true);
  const supportTrigger = useRef<HTMLElement | null>(null);
  const focusSupportPanel = useCallback((node: HTMLElement | null) => { node?.focus({preventScroll:true}); }, []);
  const [detail, setDetail] = useState<Row | null>(null);
  const [detailOpen, setDetailOpen] = useState(Boolean(embeddedDetail));
  const detailTrigger = useRef<HTMLElement | null>(null);
  const detailPanel = useRef<HTMLDivElement | null>(null);
  const openedRequest = useRef<string | null>(null);
  const [mobile, setMobile] = useState(() => window.matchMedia("(max-width: 600px)").matches);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 600px)");
    const sync = () => setMobile(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (embeddedDetail) return;
    const restore = () => {
      const state = readBrowseState();
      setCategoryIds(state.ids); setSearchQuery(state.query); setMode(state.mode); setBrowseView(state.layout);
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [embeddedDetail]);
  useEffect(() => {
    if (embeddedDetail) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("cat"); url.searchParams.delete("view"); url.searchParams.delete("q"); url.searchParams.delete("layout");
    url.searchParams.set("door", mode === "talk" ? "talk" : "find");
    if (categoryIds.length) url.searchParams.set("cat", categoryIds.join(","));
    if (searchQuery.trim()) url.searchParams.set("q", searchQuery.trim());
    if (browseView !== "grid") url.searchParams.set("layout", browseView);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [categoryIds, searchQuery, mode, browseView, embeddedDetail]);
  useEffect(() => {
    const selection = selectResource(allRows, window.location.search, embeddedDetail);
    const requestKey = `${embeddedDetail ? "embedded" : location}:${selection.key}`;
    if ((selection.requested || embeddedDetail) && openedRequest.current !== requestKey) { openedRequest.current = requestKey; setDetail(selection.row || null); setDetailOpen(true); }
    if (selection.row && detailOpen && openedRequest.current === requestKey) setDetail(selection.row);
    if (!selection.requested && openedRequest.current) {
      openedRequest.current = null; setDetailOpen(false); setDetail(null);
    }
  }, [location, locationSearch, allRows, embeddedDetail?.name, embeddedDetail?.communitySlug, detailOpen]);
  const openDetail = useCallback((row: Row) => {
    detailTrigger.current = document.activeElement as HTMLElement;
    const url = new URL(window.location.href);
    url.searchParams.delete("find"); url.searchParams.delete("community");
    url.searchParams.set("resource", row.org.name);
    if (row.community) url.searchParams.set("community", row.community.slug);
    navigate(url.pathname + url.search, { state: { ...window.history.state, needzDetailFromBrowse: true } });
  }, [navigate]);
  const closeDetail = () => {
    setDetailOpen(false);
    if (embeddedDetail) { onEmbeddedClose?.(); return; }
    if (window.history.state?.needzDetailFromBrowse) { window.history.back(); return; }
    const url = new URL(window.location.href);
    for (const key of ["find", "resource", "community"]) url.searchParams.delete(key);
    navigate(url.pathname + url.search, { replace: true });
  };
  const choose = (id: string) => {
    setMode("directory");
    setBrowseView("grid");
    setCategoryIds(ids => id === "ALL" ? [] : ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id]);
  };
  const clear = () => { setSearchQuery(""); setCategoryIds([]); };
  const rowText = (row: typeof allRows[number]) => [row.org.name, row.org.desc, row.org.sub, row.org.scope, row.org.addr, ...(row.org.aliases || []), ...(row.org.serviceTags || []), ...categoriesFor(row).map(c => c.name)].filter(Boolean).join(" ");
  const crisisIntent = isCrisisQuery(searchQuery);
  const rows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const inCategory = (row: typeof allRows[number]) => !categoryIds.length || categoriesFor(row).some(c => categoryIds.includes(c.id));
    const plain = (row: typeof allRows[number]) => matchesService(row.org, query, rowText(row));
    // Crisis intent ("suicide", "988", "help now"): crisis/hotline services first, not whatever contains the word.
    if (isCrisisQuery(searchQuery)) return rankForCrisis(allRows.filter(inCategory), searchQuery, rowText, plain);
    return areaRows.filter(row => inCategory(row) && plain(row));
  }, [categoryIds, searchQuery, areaRows, allRows]);
  const rowList = useProgressiveList(rows.length, { initial: 36, step: 36, resetKey: `${area}|${categoryIds.join(",")}|${searchQuery}` });
  const selectedCategories = CATEGORIES.filter(c => !categoryIds.length || categoryIds.includes(c.id));
  const renderCard = (row: Row) => <div key={row.community?.id || row.org.name} className="eb-original-card">
    <RoomDiscoveryCard room="needz" name={RESOURCE_CARD_CAPTIONS[row.org.name] ?? row.org.name} category={(row.sectionCategory ?? row.category).name}
      accent={(row.sectionCategory ?? row.category).color}
      logo={serviceArtwork(row.org,row.org.logo,true)} fallback={<Mark org={row.org} allowArtwork={false} iconOnly/>}
      description={row.org.desc} tags={[(row.sectionCategory ?? row.category).name,...(row.org.serviceTags || [])]} meta={row.org.scope}
      href={resourceMapHref(row.org.name,row.community?.slug)} onOpen={()=>openDetail(row)}
      heart={<HeartButton kind="resource" refId={row.org.name} snapshot={{title:row.org.name,subtitle:row.category.name,href:resourceMapHref(row.org.name,row.community?.slug)}}/>}/>
  </div>;
  const browseGroups = selectedCategories.map(category => ({
    category,
    group: rows.filter(row => categoriesFor(row).some(c => c.id === category.id)).sort((a, b) => Number(b.category.id === category.id) - Number(a.category.id === category.id)),
  })).filter(({group}) => group.length);
  const cardCount = browseView === "grid" ? rows.length : browseGroups.reduce((sum, {group}) => sum + group.length, 0);
  // Once results arrive, keep the safety entry's original rank across filters.
  const firstSafetyRank = Math.min(3, cardCount - 1);
  if (safetyRank === null && cardCount > 0) setSafetyRank(firstSafetyRank);
  const safetyIndex = cardCount ? Math.min(cardCount - 1, safetyRank ?? firstSafetyRank) : -1;
  const safetyCard = <div key="safety-options" className="eb-original-card">
    <RoomDiscoveryCard room="needz" name="ARE YOU SAFE?" category="Safety" accent="var(--neon-red)" fallback={<ShieldAlert size={90} strokeWidth={1}/>}
      description="A quiet place to find safety and emergency options. Opening this card does not contact anyone."
      tags={['Safety','Emergency','Support']} meta="Oregon + Vancouver, WA" href="/needz"
      onOpen={element=>{supportTrigger.current=element;setSupportOpen(true);}} heart={null}/>
  </div>;
  const renderCards = (items: Row[], offset = 0) => items.flatMap((row, index) => [
    ...(offset + index === safetyIndex ? [safetyCard] : []), renderCard(row),
  ]);
  return (
    <>
    {!embeddedDetail && <div className="eb-page eb-page--resources rd-page">
      <NeedzHeartbeatBackdrop />
      <BrowseHeader title="NEEDZ" logo="/brand/family/needz-mobile.webp?v=20261014-late-rent" kicker="Community resources / Oregon + Vancouver, WA"
        description="Real life gets complicated. Finding support shouldn’t.">
        <BoardShareButton title="NEEDZ" path="/needz" card={{ room: "NEEDZ", mark: "/brand/family/needz-mobile.webp?v=20261014-late-rent", line: "All the ways we show up." }} />
        <BoardFollowButton board="rezources" />
      </BrowseHeader>
      <PlacesPageSwitch active="needz" />
      <NeedzDiscoveryIntro quiet={Boolean(quietMotion)} onArea={setArea} onChoose={id=>{
        setMode("directory"); setBrowseView("grid"); setSearchQuery(""); setShowGuides(id === "GUIDES");
        setCategoryIds(id === "ALL" || id === "GUIDES" ? [] : [id]);
      }} onTalk={()=>{setMode('talk');requestAnimationFrame(()=>document.getElementById('needz-results')?.scrollIntoView({behavior:quietMotion?'instant':'smooth'}));}} onSafety={()=>setSupportOpen(true)} />
      <div className="eb-frame" id="needz-results">
        <BrowseControls title="NEEDZ" categories={[{id:"ALL",label:"All resources",color:"var(--neon-cyan)",count:areaRows.length}, ...CATEGORIES.map((c, i) => ({id:c.id,label:LABELS[i],color:c.color,count:areaRows.filter(row => categoriesFor(row).some(category => category.id === c.id)).length}))]}
          selected={categoryIds.length ? categoryIds : ["ALL"]} onSelect={choose} query={searchQuery} onSearch={value => {setSearchQuery(value); setMode("directory");}} view={browseView} onView={value => {setBrowseView(value); setMode("directory");}} actions={<div className="needz-support-actions">
            <button type="button" className="eb-tool needz-support-action needz-support-action--talk" aria-pressed={mode === "talk"} onClick={() => setMode(mode === "talk" ? "directory" : "talk")}><Phone size={18} aria-hidden="true" /><span>Talk to someone</span></button>
            <button type="button" className="eb-tool needz-support-action needz-support-action--safety" onClick={event => {supportTrigger.current = event.currentTarget; setSupportOpen(true);}}><ShieldAlert size={19} aria-hidden="true" /><span>ARE YOU SAFE?</span></button>
          </div>}>
          <a className="eb-tool pdx-glass-rebind" href={mapBrowseHref("rezources")} aria-label="Explore resources on Mapz"><Map size={19} /><span>Map</span></a>
        </BrowseControls>
        {mode === "directory" && !crisisIntent && <ResourceGuides
          key={JSON.stringify([area, categoryIds, searchQuery, showGuides])}
          rows={guideRows} categories={categoryIds} search={searchQuery}
          expand={showGuides && !categoryIds.length && !searchQuery} fallback={!rows.length} onOpen={openDetail} />}
        {mode === "directory" && (!categoryIds.length || categoryIds.includes("community")) && communities.isPending && <p role="status">Loading community groups…</p>}
        {mode === "directory" && (!categoryIds.length || categoryIds.includes("community")) && communities.isError && <p role="alert">Community groups could not refresh. Other resources remain available. <button type="button" className="eb-clear" onClick={()=>void communities.refetch()}>Try again</button></p>}
        {mode === "directory" && <div className="eb-result-head"><p role="status">{rows.length} resource{rows.length === 1 ? "" : "s"}</p>{(categoryIds.length > 0 || searchQuery) && <button type="button" className="eb-clear" onClick={clear}>Clear filters</button>}</div>}
        <div className="eb-body">
          <aside className="eb-side" aria-label="NEEDZ filters and support">
            <div className="eb-panel eb-desktop-panel"><h2>Categories</h2><div className="eb-side-categories" role="group" aria-label="Filter resources">
              <button type="button" aria-pressed={!categoryIds.length} onClick={() => choose("ALL")}>All resources</button>
              {CATEGORIES.map((c, i) => <button type="button" key={c.id} aria-pressed={categoryIds.includes(c.id)} onClick={() => choose(c.id)}>{LABELS[i]}</button>)}
            </div></div>
            <div className="eb-panel eb-desktop-panel"><h3>A person on the other end.</h3><p>Choose the line that fits what you need.</p>
              <button type="button" className="eb-tool needz-support-action needz-support-action--talk" onClick={() => setMode(mode === "talk" ? "directory" : "talk")}><Phone size={18} />{mode === "talk" ? "Back to resources" : "Talk to someone"}</button>
              <button type="button" className="eb-tool needz-support-action needz-support-action--safety" onClick={event => {supportTrigger.current = event.currentTarget; setSupportOpen(true);}}>ARE YOU SAFE?</button>
            </div>
            <div className="eb-panel eb-desktop-panel"><h3>Know someone we should know?</h3><Link className="eb-tool pdx-glass-rebind" href="/contact">Suggest a resource<ArrowUpRight size={16} /></Link></div>
          </aside>
          <section className="eb-results" aria-label="Resource results">
            {mode === "directory" && crisisIntent && <CrisisPin />}
            {mode === "talk" ? <><div className="eb-result-head"><h2>A person on the other end.</h2><button type="button" className="eb-clear" onClick={() => setMode("directory")}>Back to resources</button></div><div id="resource-talk-results"><TalkOptions /></div></> : <>
              {!rows.length ? <BrowseStatus title="No resources match your search" description="Try a broader search or another category." actionLabel="Clear filters" onAction={clear} /> : browseView === "browse" ?
                <div className="eb-lanes">{browseGroups.map(({category, group}, index) => {
                  const offset = browseGroups.slice(0, index).reduce((sum, previous) => sum + previous.group.length, 0);
                  return <BrowseLane key={category.id} title={category.name} color={category.color} count={group.length}>{renderCards(group.slice(0, 16).map(row => ({...row, sectionCategory:category})), offset)}</BrowseLane>;
                })}</div> : <><div className="eb-grid">{renderCards(rows.slice(0, rowList.limit))}</div><LoadMore hasMore={rowList.hasMore} remaining={rowList.remaining} onLoad={rowList.loadMore} label="Show more resources" /></>}
            </>}
          </section>
        </div>
        <footer className="eb-footer"><h2>Know someone we should know?</h2><Link className="eb-tool pdx-glass-rebind" href="/contact">Suggest a resource<ArrowUpRight size={16} /></Link></footer>
        <div className="rg-reassurance"><p>Not sure? <a href="tel:211">Call 211</a> for help finding a starting point.</p></div>
      </div>

      {supportMounted && <>
        {supportOpen && <OpenCardMeta title="Oregon urgent help" description="Urgent help and support resources." />}
        <PausedCard open={supportOpen}><CardDetails onClose={() => closeOpenCard(() => setSupportOpen(false))}>
        <section ref={focusSupportPanel} tabIndex={-1} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeOpenCard(() => setSupportOpen(false)); } }} className="pdx-glass-rebind rg-overlay rg-drawer rg-resource-detail rg-safety-drawer rg-category-safety" style={{ "--resource-accent": "var(--neon-red)" } as CSSProperties} aria-label="Oregon urgent help">
          <button type="button" className="rg-close" aria-label="Close safety support" onClick={() => { closeOpenCard(() => setSupportOpen(false)); supportTrigger.current?.focus({preventScroll:true}); }}><X size={20} /></button>
          <div className="rg-drawer-body"><Support openCard /></div>
        </section>
      </CardDetails></PausedCard></>}

    </div>}
      <Dialog.Root
        modal={false}
        open={detailOpen}
        onOpenChange={open => { if (open) setDetailOpen(true); else closeDetail(); }}
      >
        {/* Keep one dialog mounted while the community slug resolves to a display name. */}
        {detailOpen && <CardDetails key={embeddedDetail?.communitySlug ?? detail?.org.name ?? embeddedDetail?.name ?? "resource"} drawerDialog="resource" onClose={() => closeOpenCard(closeDetail)}>
          <OpenCardMeta title={detail?.org.name || embeddedDetail?.name || "NEEDZ"} description={detail?.org.desc || ""} />
          <Dialog.Content
            ref={detailPanel}
            onOpenAutoFocus={event => { event.preventDefault(); detailPanel.current?.focus({preventScroll:true}); }}
            className={`pdx-glass-rebind rg-overlay rg-drawer rg-resource-detail event-modal event-modal--approved event-modal--reference eb-detail eb-detail--resource rg-category-${(detail?.sectionCategory ?? detail?.category)?.id || "health"}`}
            data-quiet-motion={quietMotion ? "true" : undefined}
            style={{
              "--event-accent": (detail?.sectionCategory ?? detail?.category)?.color || "var(--neon-cyan)",
              "--resource-accent": (detail?.sectionCategory ?? detail?.category)?.color || "var(--neon-cyan)",
              "--c": (detail?.sectionCategory ?? detail?.category)?.color || "var(--neon-cyan)",
              "--rg-category-gradient": (detail?.sectionCategory ?? detail?.category)?.color || "var(--neon-cyan)",
            } as CSSProperties}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              const target = detailTrigger.current;
              if (target?.isConnected) target.focus();
              else if (!embeddedDetail)
                document
                  .querySelector<HTMLButtonElement>(".eb-category")
                  ?.focus();
            }}
          >
            <div className="event-modal__chrome">
              <div className="detail-actions">
                {detail && <ProviderShare row={detail} />}
                <Dialog.Close className="detail-actions__close" aria-label="Close resource"><X size={20} aria-hidden="true" /></Dialog.Close>
              </div>
            </div>
            {!detail && !embeddedDetail && <div className="rg-drawer-body event-modal__scroll">
              <Dialog.Title className="event-modal__title">Needz</Dialog.Title>
              <Dialog.Description>{communities.isLoading ? "Looking for this resource…" : "This listing is unavailable. Find another service in the directory."}</Dialog.Description>
              {communities.isError && <button type="button" className="pdxBtn" onClick={() => void communities.refetch()}>Try again</button>}
              <Dialog.Close className="pdxBtn">Browse services</Dialog.Close>
            </div>}
            {!detail && embeddedDetail && <div className="rg-drawer-body event-modal__scroll"><Dialog.Title className="event-modal__title">{embeddedDetail.name}</Dialog.Title><Dialog.Description>{communities.isLoading ? "Opening card…" : "This resource is unavailable."}</Dialog.Description>{communities.isError && <button className="pdxBtn" onClick={() => {void communities.refetch();}}>Try again</button>}</div>}
            {detail && (
              <div className="rg-drawer-body event-modal__scroll">
                <div className="rg-detail-primary">
                <div className="rg-detail-logo eb-detail__art">
                  <div className="rg-detail-art" aria-hidden="true">
                    <ResourceCardMotif glass name={detail.org.name} category={(detail.sectionCategory ?? detail.category).id} />
                    <div className="rg-category-wash" />
                  </div>
                  <Mark org={detail.org} />
                </div>
                <Dialog.Title className="event-modal__title">{detail.org.name}</Dialog.Title>
                <div className="rg-detail-tags">
                  {tagsFor(detail).map((category, index) => (
                    <span className="rg-category-tag" data-category-id={category.id} key={category.id}>
                      <Badge variant={index === 0 ? "solid" : "outline"} color={category.color} size="sm">{category.name}</Badge>
                    </span>
                  ))}
                </div>

                {detail.org.phone && <ResourcePhone org={detail.org} />}
                {detail.org.phone && detail.org.addr && detail.org.locationDisclosure!=="withheld" && <BeforeCalling/>}
                {detail.org.locationDisclosure === "withheld" && <p className="rg-eyebrow">Location withheld</p>}
                {detail.org.alt?.startsWith("tel:") && <ResourcePhone org={detail.org} href={detail.org.alt} label={detail.org.altLabel} />}
                {detail.communityOnly ? <Dialog.Description>{detail.org.desc}</Dialog.Description> : <>
                <details open className="rg-detail-disclosure event-modal__disclosure"><summary>Getting started & service details<ChevronDown size={20} aria-hidden="true" /></summary><div className="rg-detail-meta rg-disclosure-content">
                  <span className="rg-eyebrow">How to start</span>
                  <p>{detail.org.howToStart || detail.category.use}</p>
                  <ProviderFacts org={detail.org} />
                  {detail.org.mailingAddress && <>
                    <span className="rg-eyebrow">Mailing address</span>
                    <p>{detail.org.mailingAddress}</p>
                  </>}
                  <span className="rg-eyebrow">Where they serve</span>
                  <p>{detail.org.scope}</p>
                  {detail.org.addr && !detail.org.locations && (
                    <>
                      <span className="rg-eyebrow">Location</span>
                      <p>{detail.org.addr}</p>
                    </>
                  )}
                </div></details>
                <div className="rg-detail-actions">
                  {detail.org.email && <a className="pdx-glass-rebind pdxBtn" href={`mailto:${detail.org.email}`}>Email {detail.org.email} <ArrowUpRight size={16} /></a>}
                  {detail.org.url && detail.org.sourceUrl && detail.org.sourceUrl !== detail.org.url && (
                    <a
                      className="pdx-glass-rebind pdxBtn pdxBtn--solid"
                      style={
                        {
                          "--action-accent": (detail.sectionCategory ?? detail.category).color,
                        } as CSSProperties
                      }
                      href={detail.org.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {detail.org.cta || "Visit website"}
                      <ArrowUpRight size={16} />
                    </a>
                  )}
                  {detail.org.alt && !detail.org.alt.startsWith("tel:") && (
                    <a
                      className="pdx-glass-rebind pdxBtn"
                      href={detail.org.alt}
                      {...(detail.org.alt.startsWith("http")
                        ? { target: "_blank", rel: "noopener noreferrer" }
                        : {})}
                    >
                      {detail.org.altLabel}
                    </a>
                  )}
                </div>
                {detail.org.sub && <p>{detail.org.sub}</p>}
                {detail.org === FOOD_RESOURCE && (
                  <>
                    <a className="pdx-glass-rebind pdxBtn pdxBtn--solid rg-food-finder" href="https://foodfinder.oregonfoodbank.org/" target="_blank" rel="noopener noreferrer">
                      Find food near you <ArrowUpRight size={22} aria-hidden="true" />
                    </a>
                    <p className="rg-food-finder-caption">Oregon Food Bank’s Food Finder · Search by location, day, and food type.</p>
                    <details className="rg-detail-disclosure event-modal__disclosure"><summary>Food pantries<ChevronDown size={20} aria-hidden="true" /></summary><div className="rg-disclosure-content"><FoodPantryList /></div></details>
                  </>
                )}
                {detail.org.locations && detail.org !== FOOD_RESOURCE && (
                  <details className="rg-org-locations rg-detail-disclosure event-modal__disclosure" aria-label="Locations">
                    <summary>Locations<ChevronDown size={20} aria-hidden="true" /></summary><div className="rg-disclosure-content">
                    {detail.org.locations.map((location) => (
                      <div className="rg-org-section" key={location.address}>
                        <h4>{location.name}</h4>
                        <p>{location.address}</p>
                        {location.hours && <p>{location.hours}</p>}
                        {location.phone && <ResourcePhone org={detail.org} href={location.phone} label={location.name} />}
                        <a className="pdx-glass-rebind pdxBtn" href={placeGoogleMapsUrl({ address: location.address, name: location.name })} target="_blank" rel="noopener noreferrer">Directions <ArrowUpRight size={16} /></a>
                        {location.sourceUrl && <a className="rg-safety-source" href={location.sourceUrl} target="_blank" rel="noopener noreferrer">Official location details <ArrowUpRight size={13} /></a>}
                      </div>
                    ))}
                  </div></details>
                )}
                {detail.org.programs && (
                  <details className="rg-org-programs rg-detail-disclosure event-modal__disclosure" aria-label="Programs and services">
                    <summary>Programs & services<ChevronDown size={20} aria-hidden="true" /></summary><div className="rg-disclosure-content">
                    {detail.org.programs.map((program) => (
                      <div className="rg-org-section" key={program.name}>
                        <h4>{program.name}</h4>
                        <p>{program.desc}</p>
                        <p>{program.scope}</p>
                        {program.addr && <p>{program.addr}</p>}
                        {program.hours && <p>{program.hours}</p>}
                        {program.phone && <ResourcePhone org={program} />}
                        {program.addr && <a className="pdx-glass-rebind pdxBtn" href={placeGoogleMapsUrl({ address: program.addr, name: detail.org.name })} target="_blank" rel="noopener noreferrer">Directions <ArrowUpRight size={16} /></a>}
                        {program.url && <a className="pdx-glass-rebind pdxBtn" href={program.url} target="_blank" rel="noopener noreferrer">{program.cta || "Program details"} <ArrowUpRight size={16} /></a>}
                        {program.sourceChecked && <a className="rg-safety-source" href={program.sourceUrl || program.url} target="_blank" rel="noopener noreferrer">Service page checked {program.sourceChecked} <ArrowUpRight size={13} /></a>}
                      </div>
                    ))}
                  </div></details>
                )}
                </>}
                {detail.community && <Suspense fallback={<p role="status">Opening community…</p>}>
                  <CommunityWorkspace key={detail.community.slug} params={{communitySlug: detail.community.slug}} embedded />
                </Suspense>}
                </div>
                <div className="rg-detail-secondary">
                {!sharedMap && detail.org.locationDisclosure !== "withheld" && <ResourceLocationMap key={detail.org.name} org={detail.org} color={(detail.sectionCategory ?? detail.category).color} />}
                <small>
                  Check the organization's website for current hours, services,
                  and eligibility.
                </small>
                </div>
              </div>
            )}
          </Dialog.Content>
        </CardDetails>}
      </Dialog.Root>
    </>
  );
}
