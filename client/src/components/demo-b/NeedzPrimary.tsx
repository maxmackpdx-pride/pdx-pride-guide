import { useId, useRef, type ReactNode } from "react";
import { ArrowUpRight, CalendarDays, ChevronRight, Heart, MessageCircle, Search } from "lucide-react";
import { resourceId } from "@/pages/ResourcesGuides";
import type { ResourceCardRow } from "@/pages/Resources";

type DirectoryActions = { rows: ResourceCardRow[]; open: (row: ResourceCardRow) => void };

export function NeedFlower({ name }: { name: string }) {
  return <img className="nz-flower" src={"/brand/needz/" + name + ".png"} width={64} height={72} alt="" />;
}

export function BeforeCall({ urgent }: { urgent: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  return <>
    <button className="nz-action" type="button" onClick={() => dialog.current?.showModal()}>
      <MessageCircle size={18} aria-hidden /> Before you call
    </button>
    <dialog ref={dialog} className="nz-intake" data-needz="ND1" aria-labelledby={id}
      onKeyDown={event => { if (event.key === "Escape") event.stopPropagation(); }}
      onCancel={event => event.stopPropagation()}>
      <div>
        <header>
          <span className="nz-label">Needz / Intake</span>
          <h2 id={id}>Before you call</h2>
          <p>Confirm intake before making a trip. Published hours can change.</p>
        </header>
        <article><h3>Ask first</h3><p>Are you accepting new visitors today?</p></article>
        <article><h3>Access</h3><p>Which entrance should I use? Is it accessible?</p></article>
        <article><h3>Paperwork</h3><p>What should I bring?</p></article>
        <button type="button" className="nz-action nz-primary" onClick={() => dialog.current?.close()}>Back to services</button>
        <div onClick={() => dialog.current?.close()}>{urgent}</div>
      </div>
    </dialog>
  </>;
}

function ServiceCard({ row, open, peer }: Pick<DirectoryActions, "open"> & { row: ResourceCardRow; peer?: boolean }) {
  const { org } = row;
  return <button type="button" className={peer ? "nz-provider nz-peer" : "nz-provider"} onClick={() => open(row)}>
    <NeedFlower name={peer ? "support" : resourceId(org) === "prism-health" ? "rainbow" : "health"} />
    <span><strong>{org.name}</strong><small>{org.hours || org.scope}</small></span>
    <ChevronRight size={16} aria-hidden />
  </button>;
}

export function LocalClinics({ rows, open }: DirectoryActions) {
  // These are the actual organizations in this area's directory. Hours are not a booking signal.
  const clinics = ["bywater-health", "prism-health"].flatMap(id => rows.filter(row => resourceId(row.org) === id));
  return <>
    {clinics.length > 0 ? <>
      <p>Published clinic hours</p>
      <div className="nz-cards">{clinics.map(row => <ServiceCard key={row.org.name} row={row} open={open} />)}</div>
    </> : <p>No featured clinics in this area. Check the directory below or choose another service area.</p>}
    <p className="nz-hint"><MessageCircle size={18} aria-hidden /> Ask about walk-in appointments.</p>
    <p>Check availability with the provider.</p>
  </>;
}

export function PeerSupport({ rows, open }: DirectoryActions) {
  const peers = rows.filter(({ org }) => org.serviceTags?.some(tag => tag === "Peer support" || tag === "Peer connection"));
  peers.sort((a, b) => Number(!!b.org.hours) - Number(!!a.org.hours));
  const cards = peers.map(row => <ServiceCard key={row.org.name} row={row} open={open} peer />);
  return <>
    <p>Peer support providers</p>
    {cards.length ? <div className="nz-cards">{cards.slice(0, 2)}</div> :
      <p>No local peer groups in this selection. Support lines are available below.</p>}
    <p className="nz-hint"><MessageCircle size={18} aria-hidden /> Ask when groups meet and how to join.</p>
    <p>Listed hours may differ from session times.</p>
    {cards.length > 2 && <details><summary>More peer support</summary><div className="nz-cards">{cards.slice(2)}</div></details>}
  </>;
}

const housing = [
  { id:"oregon-health-plan-ohp", title:"Oregon Health Plan", hint:"Ask about housing support.", Icon:Heart, url:"https://www.oregon.gov/oha/hsd/ohp/pages/housing.aspx" },
  { id:"eviction-housing-crisis-support", title:"Eviction help", hint:"Find legal advice and local hotlines.", Icon:MessageCircle },
  { id:"share-vancouver", title:"Share Vancouver", hint:"Ask about housing and shelter access.", Icon:Heart },
  { id:"211info", title:"211info", hint:"Find support in Oregon.", Icon:Search, url:"https://www.211info.org/" },
  { id:"washington-211", title:"Washington 211", hint:"Find support in Vancouver, WA.", Icon:Search, url:"https://wa211.org/" },
];

export function HousingHelp({ rows, open, area }: DirectoryActions & { area: string }) {
  return <div className="nz-housing">
    {area !== "VAN" && <a href="https://www.homeforward.org/waitlists/" target="_blank" rel="noopener noreferrer">
      <i><CalendarDays size={18} aria-hidden /></i>
      <span><strong>Home Forward</strong><small>Check Portland housing waiting lists.</small></span>
      <ArrowUpRight size={16} aria-hidden />
    </a>}
    {housing.map(({ id, title, hint, Icon, url }) => {
      const row = rows.find(entry => resourceId(entry.org) === id);
      if (!row) return null;
      const content = <><i><Icon size={18} aria-hidden /></i><span><strong>{title}</strong><small>{hint}</small></span></>;
      return url ? <a key={id} href={url} target="_blank" rel="noopener noreferrer">
        {content}<ArrowUpRight size={16} aria-hidden />
      </a> : <button type="button" key={id} onClick={() => open(row)}>{content}</button>;
    })}
  </div>;
}
