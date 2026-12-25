import {useEffect, useRef, useState, type FormEvent} from "react";
import {useMutation, useQueryClient} from "@tanstack/react-query";
import {MapPinPlus} from "lucide-react";
import {DIRECTORY_TYPE_LABELS, isPlacezType} from "@shared/directoryTheme";
import {placePath} from "@shared/placeSlug";
import {useAuth} from "@/context/AuthContext";
import {apiRequest, parseApiError} from "@/lib/queryClient";
import AuthModal from "@/components/AuthModal";
import {FORM_NEIGHBORHOODS} from "@/components/directory/placeSubmission";
import {useBuilderClose} from "./builders";
import "./PlaceBuilder.css";

type Props = {onClose: () => void};
const types = Object.entries(DIRECTORY_TYPE_LABELS).filter(([key]) => isPlacezType(key) && key !== "campground");
const blank = {name:"", buildingName:"", entrance:"", type:"venue", address:"", neighborhood:"",
  description:"", hours:"", phone:"", website:"", instagram:"", queerOwned:false, queerFriendly:true};
type Match = {businessId:number; name:string; address?:string|null; neighborhood?:string|null;
  buildingName?:string|null; entrance?:string|null};

function matchPreviews(value: unknown): Match[] {
  if (!Array.isArray(value) || !value.every(item => Number.isSafeInteger(item?.businessId) && item.businessId > 0
    && typeof item.name === "string" && item.name.trim()
    && [item.address,item.neighborhood,item.buildingName,item.entrance].every(v=>v==null || typeof v==="string"))) {
    throw Error("Could not check the directory. Try again.");
  }
  return value.slice(0, 5);
}

export default function PlaceBuilder({onClose}: Props) {
  "use memo";
  const {user, loading} = useAuth();
  const [tab, setTab] = useState<"login" | "register" | null>(null);
  if (loading) return <p role="status">Checking your account…</p>;
  if (user) return <PlaceDraft key={user.id} onClose={onClose}/>;
  return <section className="pb-place" aria-label="Placez contribution">
    <div className="pb-intro">
      <MapPinPlus size={32} aria-hidden="true"/>
      <h2>Know a spot we’re missing?</h2>
      <p>Sign in to suggest a place for review.</p>
    </div>
    <button type="button" className="pb-action" onClick={() => setTab("login")}>Sign in</button>
    <button type="button" className="pb-action pb-soft" onClick={() => setTab("register")}>Create account</button>
    <button type="button" className="pb-text" onClick={onClose}>Cancel</button>
    {tab && <AuthModal defaultTab={tab} onClose={() => setTab(null)}/>}
  </section>;
}

function PlaceDraft({onClose}: Props) {
  "use memo";
  const client = useQueryClient();
  const [form,setForm] = useState(blank);
  const [matches,setMatches] = useState<Match[]|null>(null);
  const [requestId,setRequestId] = useState(()=>crypto.randomUUID());
  const [receipt,setReceipt] = useState<number|null>(null);
  const [discard,setDiscard] = useState(false);
  const [error,setError] = useState("");
  const [reauth,setReauth] = useState(false);
  const feedback = useRef<HTMLParagraphElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const stage = discard ? "discard" : receipt ? "PL3" : matches ? "PL2" : "PL1";
  useEffect(()=>{
    heading.current?.focus({preventScroll:true});
    heading.current?.scrollIntoView({block:"start"});
  },[stage]);
  useEffect(()=>{if(error)feedback.current?.scrollIntoView({block:"nearest"});},[error]);

  function patch(change:Partial<typeof blank>) {
    setForm(old=>({...old,...change}));
    setRequestId(crypto.randomUUID());
    setError("");
  }
  const submit = useMutation({
    mutationFn: async () => {
      const {name,type,buildingName,address,neighborhood} = form;
      if (!matches) {
        const result = await apiRequest("POST","/api/directory/matches",{name,type,buildingName,address,neighborhood});
        return {matches:matchPreviews((await result.json()).potentialMatches)};
      }
      const description = form.description.trim() || (form.entrance.trim() ? "Entrance · "+form.entrance.trim()
        : buildingName.trim() ? "Building · "+buildingName.trim() : name.trim()+" · "+DIRECTORY_TYPE_LABELS[type]);
      const res = await apiRequest("POST","/api/directory/new-submission",{
        ...form, description, requestId, reviewedMatches:matches.map(m=>m.businessId),
      });
      const data = await res.json();
      if (!Number.isSafeInteger(data?.id) || data.id<1 || data.status!=="PENDING")
        throw Error("We couldn’t confirm your suggestion. Check with the team before resubmitting.");
      return {id:data.id as number};
    },
    onSuccess: result => {
      if (result.matches) return setMatches(result.matches);
      setReceipt(result.id);
      for (const path of ["/api/admin/queue","/api/admin/business-submissions","/api/admin/pending-count"])
        void client.invalidateQueries({queryKey:[path]});
    },
    onError: err => {
      if (/^401:/.test(err.message)) {
        setError("Your session expired. Sign in again, then retry.");
        setReauth(true);
      } else if (/^409:/.test(err.message)) {
        setMatches(null);
        setError("The directory changed. Check for duplicates again. Your details are still here.");
      } else {
        setError(/^4\d\d:/.test(err.message) ? parseApiError(err,"Check the place details and try again.")
          : matches ? "Submission not confirmed. Your details are still here. Try again."
          : "Couldn’t check the directory. Your details are still here. Try again.");
      }
    },
  });
  const pending=submit.isPending;
  function close() {
    if (pending) return;
    if (discard) setDiscard(false);
    else if (receipt || JSON.stringify(form)===JSON.stringify(blank)) onClose();
    else setDiscard(true);
  }
  useBuilderClose(close);
  function submitForm(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (form.name.trim().length<2) return setError("Use at least two characters for the place name.");
    if (form.description.trim() && form.description.trim().length<10)
      return setError("Use at least ten characters for the optional description.");
    setError("");
    submit.mutate();
  }
  const details=[form.buildingName,form.address,form.entrance,form.neighborhood].map(v=>v.trim()).filter(Boolean).join(" · ");
  const suggested=<article className="pb-match"><h3>{form.name}</h3><p>{details || DIRECTORY_TYPE_LABELS[form.type]}</p></article>;
  if (discard) return <section className="pb-place" role="alert" aria-label="Unsaved place">
    <h2 ref={heading} tabIndex={-1}>Discard this place?</h2>
    <p>Your changes will be lost.</p>
    <button type="button" className="pb-action" onClick={()=>setDiscard(false)}>Keep editing</button>
    <button type="button" className="pb-action pb-soft" onClick={onClose}>Discard draft</button>
  </section>;
  if (receipt) return <section className="pb-place" data-placez="PL3" role="status">
    <div className="pb-intro">
      <div className="pb-step">Placez / Review</div>
      <h2 ref={heading} tabIndex={-1}>Place submitted</h2>
      <p>Your suggestion is waiting for review. Submitting the place gives you no management access.</p>
    </div>
    {suggested}
    <article className="pb-match"><h3>Status</h3><p>Awaiting review · Request #{receipt}</p></article>
    <div className="pb-actions">
      <button type="button" className="pb-action" onClick={onClose}>Back to Placez</button>
      <button type="button" className="pb-text" onClick={()=>{
        setForm(blank);setReceipt(null);setMatches(null);setRequestId(crypto.randomUUID());
      }}>Add another place</button>
    </div>
  </section>;

  return <form className="pb-place" data-placez={stage} aria-label="Add a place" onSubmit={submitForm} aria-busy={pending}>
    <fieldset className="pb-grid" disabled={pending}>
      {!matches ? <>
        <div className="pb-intro">
          <div className="pb-step">Placez / Community</div>
          <h2 ref={heading} tabIndex={-1}>Add a place</h2>
          <p>Look for the venue before submitting a new listing.</p>
        </div>
        <label>Place name<input required minLength={2} maxLength={120} autoComplete="organization"
          value={form.name} onChange={e=>patch({name:e.target.value})}/></label>
        <label>Building<input maxLength={200} placeholder="Building name or public address"
          value={form.buildingName} onChange={e=>patch({buildingName:e.target.value})}/></label>
        <label>Entrance<input maxLength={200} placeholder="Which public door or room?"
          value={form.entrance} onChange={e=>patch({entrance:e.target.value})}/></label>
        <details>
          <summary>More details</summary>
          <div className="pb-extra">
            <label>Type<select value={form.type} onChange={e=>patch({type:e.target.value})}>
              {types.map(([key,label])=><option key={key} value={key}>{label}</option>)}
            </select></label>
            <label>Street address<input maxLength={200} value={form.address} onChange={e=>patch({address:e.target.value})}/></label>
            <label>Public area<input list="pb-neighborhoods" maxLength={80} value={form.neighborhood}
              onChange={e=>patch({neighborhood:e.target.value})}/></label>
            <datalist id="pb-neighborhoods">{FORM_NEIGHBORHOODS.map(area=><option key={area} value={area}/>)}</datalist>
            <label>Description<textarea minLength={10} maxLength={2000} rows={3} value={form.description}
              onChange={e=>patch({description:e.target.value})}/></label>
            <label>Hours<input maxLength={200} value={form.hours} onChange={e=>patch({hours:e.target.value})}/></label>
            <label>Phone<input type="tel" maxLength={40} value={form.phone} onChange={e=>patch({phone:e.target.value})}/></label>
            <label>Public website<input type="url" pattern="https?://.+" maxLength={300} value={form.website}
              onChange={e=>patch({website:e.target.value})}/></label>
            <label>Instagram<input maxLength={80} value={form.instagram} onChange={e=>patch({instagram:e.target.value})}/></label>
            <label className="pb-check"><input type="checkbox" checked={form.queerOwned}
              onChange={e=>patch({queerOwned:e.target.checked})}/>Queer-owned</label>
            <label className="pb-check"><input type="checkbox" checked={form.queerFriendly}
              onChange={e=>patch({queerFriendly:e.target.checked})}/>Queer-friendly</label>
          </div>
        </details>
      </> : <>
        <div className="pb-intro">
          <div className="pb-step">Placez / {matches.length ? "Possible match" : "New suggestion"}</div>
          <h2 ref={heading} tabIndex={-1}>{matches.length ? "Check the address" : "Review your place"}</h2>
          <p>{matches.length===1 ? matches[0].name+" already has a listing. Is this a separate room?"
            : matches.length ? "These places already have listings. Is this a separate place?"
            : "No matches found. Your suggestion will go to the team for review."}</p>
        </div>
        {matches.map(match=><article className="pb-match" key={match.businessId}>
          <h3>{match.name}</h3>
          <p>{[match.buildingName,match.address,match.entrance,match.neighborhood].filter(Boolean).join(" · ")}</p>
          {matches.length>1 && <a className="pb-text" href={placePath(match.businessId,match.name)}
            target="_blank" rel="noopener noreferrer">Open {match.name}</a>}
        </article>)}
        {suggested}
        <button type="button" className="pb-text" onClick={()=>{setMatches(null);setError("");}}>Edit place details</button>
      </>}
      {error && <p ref={feedback} role="alert">{error}</p>}
      <div className="pb-actions">
        <button type="submit" className="pb-action">{pending ? matches ? "Submitting…" : "Checking…"
          : !matches ? "Check for duplicates" : matches.length ? "Submit separate place" : "Submit for review"}</button>
        {matches?.length===1 && <a className="pb-action pb-soft" href={placePath(matches[0].businessId,matches[0].name)}
          target="_blank" rel="noopener noreferrer">Open {matches[0].name}</a>}
        {!matches && <button type="button" className="pb-action pb-soft" onClick={close}>Cancel</button>}
      </div>
    </fieldset>
    {reauth && <AuthModal defaultTab="login" onClose={()=>setReauth(false)}/>}
  </form>;
}
