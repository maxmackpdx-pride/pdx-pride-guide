import { fullMapHref } from "@/components/demo-b/fullMap";
import {useEffect, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {ArrowUpRight, CalendarDays, ChevronRight, MapPin, MessageCircle, Navigation, Users, X} from "lucide-react";
import { ShareIcon } from "@/components/icons/ShareIcon";
import ZLineIcon from "@/components/ZLineIcon";
import {Link} from "wouter";
import {useAuth} from "@/context/AuthContext";
import {useToast} from "@/hooks/use-toast";
import {sharePageLink, shareToastTitle} from "@/lib/shareEvent";
import type {Business} from "@/pages/Directory";
import {placePath} from "@shared/placeSlug";
import {accent, categories, type Listing} from "./discoveryListing";
import {openPlaceShare} from "./placezShare";
import {builderHref} from "../demo-b/builders";
import { takePlacezClaimIntent } from "./nativeModel";
import {BuildingDirectory} from "./BuildingDirectory";
import {dinnerDistance,dinnerSummary,type Dinner} from "./dinner";
import VenueClaimForm from "./VenueClaimForm";

function Logo({item}: {item: Listing}) {
  const [failed, setFailed] = useState("");
  return item.logo && item.logo !== failed
    ? <img alt="" loading="lazy" decoding="async" src={item.logo} onError={e => setFailed(e.currentTarget.getAttribute("src") || "")}/>
    : <span className="pzr-no-logo">{item.model.category}</span>;
}

export function PlaceArt({item, detail = false}: {item: Listing; detail?: boolean}) {
  const [failed, setFailed] = useState("");
  const src = detail ? item.photo : item.thumbnail;
  return <span className={detail ? "pzr-d-art" : "pzr-art"} aria-hidden="true">
    {src && src !== failed && <img alt="" loading="lazy" decoding="async" className="pzr-photo"
      style={{objectPosition: item.model.imagePosition}} src={src} onError={e => setFailed(e.currentTarget.getAttribute("src") || "")}/>}
    <span className={detail ? "pzr-d-logo" : "pzr-logo"}><Logo item={item}/></span>
  </span>;
}

export function PlaceStatus({item, detail = false}: {item: Listing; detail?: boolean}) {
  const {kind, text} = item.status;
  return text ? <span className={"pzr-status " + kind + (detail ? " pzr-d-status" : "")}
    title={item.open ? "Based on posted hours in Portland" : undefined}>
    <i aria-hidden="true"/>{text}
  </span> : null;
}

type SaveProps = {onSave: (place: Business) => void; saving: boolean};
export function SavePlace({place, onSave, saving}: SaveProps & {place: Business}) {
  return <button type="button" className={"pzr-heart" + (place.isFollowing ? " on" : "")}
    aria-pressed={!!place.isFollowing} aria-label={(place.isFollowing ? "Saved, remove " : "Save ") + place.name}
    disabled={saving} onClick={() => onSave(place)}><ZLineIcon name="favorite" size={24} filled={!!place.isFollowing}/></button>;
}

export function PlaceShare({place, detail = false}: {place: Business; detail?: boolean}) {
  const {toast} = useToast();
  const [message, setMessage] = useState("");
  const share = async () => {
    // A native modal is in the top layer. Use the OS share / clipboard there.
    if (!detail && openPlaceShare(place)) return;
    try {
      const result = await sharePageLink(placePath(place.id, place.name), place.name);
      const title = shareToastTitle(result, "venue");
      if (detail) setMessage(title);
      else toast({title});
    } catch (error) {
      if ((error as DOMException)?.name === "AbortError") return;
      if (detail) setMessage("Could not share this place.");
      else toast({title: "Could not share this place.", variant: "destructive"});
    }
  };
  return <>
    <button type="button" className="pzr-share" aria-label={"Share " + place.name} onClick={share}><ShareIcon size={19}/></button>
    {message && <p className="pzr-d-note" role="status">{message}</p>}
  </>;
}

export function publicWebsite(value: string | null) {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.includes(":") ? value : "https://" + value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

function instagramUrl(value: string | null) {
  const handle = value?.trim().match(/^(?:(?:https?:\/\/)?(?:www\.)?instagram\.com\/|@)?([a-z\d._]{1,30})\/?(?:\?.*)?$/i)?.[1];
  return handle && !handle.startsWith(".") && !handle.endsWith(".") ? "https://www.instagram.com/" + handle + "/" : null;
}

function directions(address: string) {
  return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(address);
}

type DetailProps = SaveProps & {
  item: Listing;
  items: Listing[];
  onSelect: (id: number) => void;
  onClose: () => void;
  onMore: (page: number) => void;
  saveFailed: boolean;
  loading:boolean;refresh:()=>void;
  dinner: Dinner|null;
  results: Listing[];
  onRequireAuth: () => void;
};

export function PlaceDetail({item, items, onSelect, onClose, onSave, saving, onMore, onRequireAuth, saveFailed, dinner, results, loading, refresh}: DetailProps) {
  "use memo";
  const {user} = useAuth();
  const dialog = useRef<HTMLDialogElement>(null);
  const [claimIntent] = useState(() => takePlacezClaimIntent(item.place.id));
  const [panel, setPanel] = useState<"contact" | "steward" | null>(claimIntent && !item.place.ownerId ? "steward" : null);
  const steward = panel === "steward";
  const contact = panel === "contact";
  const {place, model, locations, tags, category} = item;
  const multiple = locations.length > 1;
  const website = publicWebsite(place.website);
  const instagram = instagramUrl(place.instagram);
  const manage = !!user && (place.isOwner || place.canEditVenue);
  const phone = model.phone?.replace(/[^+0-9]/g, "");
  const branches = multiple ? locations.filter(location => location.phone) : [];
  const canContact = !!(website || instagram || phone || branches.length);
  const destination = !multiple && (model.address || (model.latitude != null && model.longitude != null
    ? model.latitude + "," + model.longitude : null));
  const map = fullMapHref("placez", "/placez/map?mode=mapz&place=" + place.id);
  const related = (dinner ? results : items).filter(other => other.place.id !== place.id && (dinner || other.category === category))
    .sort((a, b) => Number(b.area === item.area) - Number(a.area === item.area))
    .slice(0, 3);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    node.querySelector<HTMLButtonElement>(".pzr-d-close")?.focus({preventScroll: true});
    return () => node.close();
  }, []);
  useEffect(() => {
    if (panel) dialog.current?.querySelector("#pzr" + (panel === "contact" ? "Contact" : "Steward"))?.scrollIntoView({block: "nearest"});
  }, [panel]);
  return createPortal(<dialog id="pzrDetail" className="pzr-layer" ref={dialog} aria-labelledby="pzrDName"
    onCancel={e => {e.preventDefault(); onClose();}}
    onClick={e => {if (e.target === e.currentTarget) onClose();}}>
    <div className="pzr-sheet" style={accent(category)}>
      <SavePlace place={place} onSave={onSave} saving={saving}/>
      <button type="button" className="pzr-d-close" aria-label={"Close " + place.name} onClick={onClose}><X size={20}/></button>
      <BuildingDirectory loading={loading} refresh={refresh} item={item} items={items} onSelect={onSelect} art={<PlaceArt item={item} detail/>}>
        <PlaceShare place={place} detail/>
        <p className="pzr-d-kick">{categories[category]}{item.community && " · Community"}</p>
        <p className="pzr-d-kind">{place.description || model.descriptor}</p>
        {dinner ? <>
          <p className="pzr-fact">{[dinnerDistance(item,items,dinner),dinnerSummary(dinner,items)].filter(Boolean).join(" · ")}</p>
          <p className="pzr-note">Based on posted hours. Contact the venue to reserve a table.</p>
          <button type="button" className="pzr-route" onClick={onClose}>More dinner picks</button>
        </> : <>
          <PlaceStatus item={item} detail/>
          {!!place.gigs?.length && <Link className="pzr-route" state={{fromDrawer:true}}
            href={"/b?drawer=gigz&board=gigz&post=gigz%3A"+place.gigs[0].id+"&listing=1"}>Browse Gigz</Link>}
          {!!place.spotted?.length && <Link className="pzr-route" state={{fromDrawer:true}}
            href={"/b?drawer=hub&tab=mizzed&board=mizzed&post=mizzed%3A"+place.spotted[0].id+"&listing=1"}>Mizzed at {place.name}</Link>}
          {!place.gigs?.length && !!related.length && <button type="button" className="pzr-route"
            onClick={()=>onSelect(related[Math.floor(Math.random()*related.length)].place.id)}>Pick again</button>}
        </>}
        <div className="pzr-d-acts">
          {destination ? <a className="pzr-act" href={directions(destination)} target="_blank" rel="noopener noreferrer">
            <Navigation/>Directions</a> : !multiple && website ?
            <a className="pzr-act" href={website} target="_blank" rel="noopener noreferrer"><ArrowUpRight/>Website</a>
            : <Link className="pzr-act" href={map} state={{fromDrawer:true}}><MapPin/>View map</Link>}
          {canContact ? <button type="button" className="pzr-act" aria-expanded={contact} aria-controls="pzrContact"
            onClick={() => setPanel(contact ? null : "contact")}><MessageCircle/>Ask about it</button>
            : <button type="button" className="pzr-act" onClick={() => onMore(3)}><CalendarDays/>Venue events</button>}
          <button type="button" className="pzr-act" aria-expanded={steward} aria-controls="pzrSteward"
            onClick={() => setPanel(steward ? null : "steward")}>
            <Users/>{manage ? "Manage" : place.ownerId ? "Follow" : "Follow or claim"}</button>
        </div>
        {saveFailed && <p role="alert" className="pzr-d-note">Could not update saved places. Try again.</p>}
        {canContact && <div id="pzrContact" hidden={!contact}>
          <h3 className="pzr-kicker">Contact {place.name}</h3>
          {phone && <a href={"tel:" + phone}>Call {model.phone}</a>}
          {branches.map(branch => <a key={branch.address} href={"tel:" + branch.phone?.replace(/[^+0-9]/g, "")}>Call {branch.label} · {branch.phone}</a>)}
          {instagram && <a href={instagram} target="_blank" rel="noopener noreferrer">Instagram <ArrowUpRight size={16}/></a>}
          {website && <a href={website} target="_blank" rel="noopener noreferrer">Visit website <ArrowUpRight size={16}/></a>}
        </div>}
        <div id="pzrSteward" hidden={!steward}>
          <button type="button" className="pzr-btn" disabled={saving} onClick={() => onSave(place)}>
            {place.isFollowing ? "Unfollow" : "Follow this place"}</button>
          {manage && <button type="button" className="pzr-btn" onClick={() => onMore(1)}>Manage venue details</button>}
          <VenueClaimForm placeId={place.id} claimed={!!place.ownerId} locations={locations.length}
            userId={user?.id} onRequireAuth={onRequireAuth} startOpen={claimIntent}/>
          <Link href={builderHref("placez")}>Add a place <ArrowUpRight size={16}/></Link>
        </div>
        <h3 className="pzr-kicker">Where</h3>
        {multiple ? locations.map(location => <p className="pzr-d-line" key={location.address}>
          <a href={directions(location.address)} target="_blank" rel="noopener noreferrer">{location.address} <ArrowUpRight size={15} aria-hidden="true"/></a>
          {location.hours && <><br/>{location.hours} (Pacific)</>}
          {location.phone && <><br/><a href={"tel:" + location.phone.replace(/[^+0-9]/g, "")}>{location.phone}</a></>}
        </p>) : <p className="pzr-d-line">{model.address || place.neighborhood || "Address not listed"}</p>}
        <div className="pzr-contact">
          <Link href={map} state={{fromDrawer:true}} aria-label={"View " + place.name + " on the map"}>Mapz <ArrowUpRight size={15} aria-hidden="true"/></Link>
          {website && <a href={website} target="_blank" rel="noopener noreferrer">Website <ArrowUpRight size={15} aria-hidden="true"/></a>}
          {phone && <a href={"tel:" + phone}>{model.phone}</a>}
          {instagram && <a href={instagram} target="_blank" rel="noopener noreferrer">Instagram <ArrowUpRight size={15} aria-hidden="true"/></a>}
        </div>
        {!multiple && model.hours && <>
          <h3 className="pzr-kicker">Hours · Pacific</h3><p className="pzr-d-line">{model.hours}</p>
        </>}
        <ul className="pzr-tags">
          {place.queerOwned && <li>Queer-owned</li>}
          {tags.map(tag => <li key={tag.id}>{tag.label}</li>)}
        </ul>
        {place.isFollowing && <p className="pzr-d-friends">Saved by you</p>}
        <button type="button" className="pzr-more" onClick={() => onMore(1)}>
          <span><b>Venue details</b><small>Locations and upcoming events</small></span><ChevronRight size={20}/>
        </button>
        {!!related.length && <h3 className="pzr-kicker">{dinner ? "Also open" : "More "+categories[category]}</h3>}
        {related.map(other => <button className="pzr-related" key={other.place.id} type="button" onClick={() => onSelect(other.place.id)}>
          <Logo item={other}/><span>{other.place.name}<small>{other.area}</small></span><ChevronRight/>
        </button>)}
      </BuildingDirectory>
    </div>
  </dialog>, document.body);
}
