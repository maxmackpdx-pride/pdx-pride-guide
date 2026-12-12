import {useEffect, useRef, useState, type FormEvent} from "react";
import {useMutation, useQueryClient} from "@tanstack/react-query";
import {ArrowRight, CheckCircle2, MapPinPlus, Search} from "lucide-react";
import {Link} from "wouter";
import {DIRECTORY_TYPE_LABELS, isPlacezType} from "@shared/directoryTheme";
import {placePath} from "@shared/placeSlug";
import {useAuth} from "@/context/AuthContext";
import {apiRequest, parseApiError} from "@/lib/queryClient";
import AuthModal from "@/components/AuthModal";
import {
  blankDirectoryForm, claimDirectoryMatch, FORM_NEIGHBORHOODS, publishDirectoryPlace,
  type DirectoryFormState, type DirectoryMatchPreview,
} from "@/components/directory/placeSubmission";
import {useBuilderClose} from "./builders";
import "./PlaceBuilder.css";

type Props = {onClose: () => void};
type Receipt = {title: string; message: string; link?: string};
type Action = "suggest" | "publish" | "owner";
const actions: [Action, string, string][] = [
  ["suggest", "Suggest a place", "Send it to the team for review before it goes live."],
  ["publish", "Add to directory", "Publish a public listing without requesting ownership."],
  ["owner", "I own or manage it", "Publish the listing and request permission to manage it."],
];
const types = Object.entries(DIRECTORY_TYPE_LABELS).filter(([key]) => isPlacezType(key) && key !== "campground");
const draft = () => ({...blankDirectoryForm(), neighborhood: ""});

function matchPreviews(value: unknown): DirectoryMatchPreview[] {
  if (!Array.isArray(value) || !value.every(item => Number.isSafeInteger(item?.businessId) && item.businessId > 0
    && typeof item.name === "string" && item.name.trim()
    && (item.address == null || typeof item.address === "string")
    && (item.neighborhood == null || typeof item.neighborhood === "string"))) {
    throw Error("Could not check the directory. Try again.");
  }
  return value.slice(0, 5);
}

async function comparePlaces({name, type, neighborhood, address}: DirectoryFormState) {
  const result = await apiRequest("POST", "/api/directory/matches", {name, type, neighborhood, address});
  const data = await result.json();
  return matchPreviews(data?.potentialMatches);
}

async function suggestPlace({name, type, address, neighborhood, description, hours, phone, website, instagram}: DirectoryFormState) {
  const result = await apiRequest("POST", "/api/directory/new-submission", {
    name, type, address, neighborhood, description, hours, phone, website, instagram,
  });
  const submission = await result.json();
  if (!Number.isSafeInteger(submission?.id) || submission.id < 1 || submission.status !== "PENDING") {
    throw Error("We couldn’t confirm your suggestion. Check with the team before resubmitting.");
  }
  return submission.id as number;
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
      <p>Sign in to suggest a place, publish a listing or request ownership of one you manage.</p>
    </div>
    <button type="button" className="pb-action" onClick={() => setTab("login")}>Sign in</button>
    <button type="button" className="pb-action pb-soft" onClick={() => setTab("register")}>Create account</button>
    {tab && <AuthModal defaultTab={tab} onClose={() => setTab(null)}/>}
  </section>;
}

function PlaceDraft({onClose}: Props) {
  "use memo";
  const client = useQueryClient();
  const [form, setForm] = useState(draft);
  const [matches, setMatches] = useState<DirectoryMatchPreview[] | null>(null);
  const [action, setAction] = useState<Action>("suggest");
  const [merge, setMerge] = useState<DirectoryMatchPreview | null>(null);
  const [duplicate, setDuplicate] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [discard, setDiscard] = useState(false);
  const [error, setError] = useState("");
  const [reauth, setReauth] = useState(false);
  const feedback = useRef<HTMLParagraphElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (error) feedback.current?.scrollIntoView({block: "nearest"});
  }, [error]);
  const stage = discard ? "discard" : receipt ? "receipt" : !matches ? "place" : merge ? "merge" : duplicate ? "duplicate" : "review";
  useEffect(() => {
    heading.current?.focus({preventScroll: true});
    heading.current?.scrollIntoView({block: "start"});
  }, [stage]);

  const patch = (change: Partial<DirectoryFormState>) => {
    setForm(old => ({...old, ...change}));
    setError("");
  };
  const submit = useMutation({
    mutationFn: async (): Promise<Receipt | null> => {
      if (!matches) {
        setMatches(await comparePlaces(form));
        return null;
      }
      if (merge) {
        const claim = await claimDirectoryMatch(form, merge.businessId, form.relationshipNote.trim());
        if (claim?.ok !== true) throw Error("We couldn’t confirm your claim.");
        return {title: "Ownership request sent", message: "An admin will review your claim and proposed updates to " + merge.name + "."};
      }
      if (action === "suggest") {
        const id = await suggestPlace(form);
        return {title: "Suggestion sent", message: form.name + " is waiting for review. Request #" + id + "."};
      }
      const result = await publishDirectoryPlace({
        ...form, relationship: action === "owner" ? "runs" : "adding",
        relationshipNote: action === "owner" ? form.relationshipNote.trim() : "",
      }, !!duplicate);
      if (result?.heldForReview) {
        if (result.potentialMatches != null) setMatches(matchPreviews(result.potentialMatches));
        setDuplicate(result.heldReason || "We found a likely duplicate. Check the matches before publishing.");
        return null;
      }
      if (!Number.isSafeInteger(result?.id) || result.id < 1) {
        throw Error("We couldn’t confirm publication. Check the directory before submitting again.");
      }
      const owner = result.ownershipRequested ? " Your ownership request is awaiting review."
        : action === "owner" ? " Your ownership request was not confirmed. Check the listing before requesting ownership." : "";
      return {title: "Added to directory", message: form.name + " is live on Placez." + owner, link: placePath(result.id, form.name)};
    },
    onSuccess: result => {
      if (!result) return;
      setReceipt(result);
      for (const path of ["/api/directory", "/api/placez"]) void client.invalidateQueries({queryKey: [path]});
    },
    onError: err => {
      if (err instanceof Error && /^401:/.test(err.message)) {
        setError("Your session expired. Sign in again, then retry.");
        setReauth(true);
        return;
      }
      setError(parseApiError(err, "Could not submit this place. Check the details and try again."));
    },
  });
  const pending = submit.isPending;
  useBuilderClose(() => {
    if (pending) return;
    if (discard) setDiscard(false);
    else if (receipt || (!matches && JSON.stringify(form) === JSON.stringify(draft()))) onClose();
    else setDiscard(true);
  });
  const wantsOwnership = !!merge || action === "owner";
  const submitForm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    if (form.name.trim().length < 2) return setError("Use at least two characters for the place name.");
    if (matches && form.description.trim().length < 10) return setError("Describe the place in at least 10 characters.");
    if (matches && wantsOwnership && form.relationshipNote.trim().length < 10) {
      return setError("Explain your connection in at least 10 characters.");
    }
    setError("");
    submit.mutate();
  };
  const reset = () => {
    setForm(draft());
    setReceipt(null);
    setMatches(null);
    setMerge(null);
    setDuplicate("");
    setAction("suggest");
    setError("");
  };

  if (discard) return <section className="pb-place" role="alert" aria-label="Unsaved place">
    <h2 ref={heading} tabIndex={-1}>Discard this place?</h2>
    <p>Your changes will be lost.</p>
    <button type="button" className="pb-action" onClick={() => setDiscard(false)}>Keep editing</button>
    <button type="button" className="pb-action pb-soft" onClick={onClose}>Discard draft</button>
  </section>;

  if (receipt) return <section className="pb-place" role="status">
    <div className="pb-intro">
      <CheckCircle2 size={32} aria-hidden="true"/>
      <h2 ref={heading} tabIndex={-1}>{receipt.title}</h2>
      <p>{receipt.message}</p>
    </div>
    {receipt.link && <Link className="pb-action" href={receipt.link}>View listing <ArrowRight size={18}/></Link>}
    <button type="button" className="pb-action pb-soft" onClick={onClose}>Done</button>
    <button type="button" className="pb-text" onClick={reset}>Add another place</button>
  </section>;

  const submitLabel = !matches ? "Compare places" : merge ? "Request ownership & merge updates"
    : action === "suggest" ? "Request a new place" : duplicate ? "This is a different place, publish anyway"
    : action === "owner" ? "Publish & request ownership" : "Publish to Placez";

  return <form className="pb-place" aria-label="Add a place" onSubmit={submitForm} aria-busy={pending}>
    <fieldset className="pb-grid" disabled={pending}>
      {!matches ? <>
        <div className="pb-intro">
          <div className="pb-step">01 / 02</div>
          <h2 ref={heading} tabIndex={-1}>Find the place</h2>
          <p>Check for an existing listing before you add a new one.</p>
        </div>
        <label>Place name
          <input required minLength={2} maxLength={120} autoComplete="organization" value={form.name}
            onChange={e => patch({name: e.target.value})}/>
        </label>
        <div className="pb-pair">
          <label>Type
            <select value={form.type} onChange={e => patch({type: e.target.value})}>
              {types.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label>Public area
            <input list="pb-neighborhoods" maxLength={80} placeholder="Neighborhood" value={form.neighborhood}
              onChange={e => patch({neighborhood: e.target.value})}/>
            <datalist id="pb-neighborhoods">{FORM_NEIGHBORHOODS.map(area => <option key={area} value={area}/>)}</datalist>
          </label>
        </div>
        <label>Address
          <input maxLength={200} value={form.address} placeholder="Public street address for the map"
            onChange={e => patch({address: e.target.value})}/>
        </label>
        <label>Supporting source
          <input type="url" pattern="https?://.+" maxLength={300} value={form.website} placeholder="https://"
            onChange={e => patch({website: e.target.value})}/>
          <small>This link becomes the public website for the place.</small>
        </label>
      </> : <>
        <div className="pb-intro">
          <div className="pb-step">02 / 02</div>
          <h2 ref={heading} tabIndex={-1}>{merge ? "Claim " + merge.name : duplicate ? "Possible duplicate" : "Compare possible matches"}</h2>
          <p>{[form.name, DIRECTORY_TYPE_LABELS[form.type], form.neighborhood, form.address].filter(Boolean).join(" · ")}</p>
          {!merge && <button type="button" className="pb-text" onClick={() => {
            setMatches(null); setDuplicate(""); setError("");
          }}>Edit place details</button>}
        </div>
        {merge ? <div className="pb-match">
          <p>An admin will review your claim and changes to the existing listing. Its name and address will stay the same.</p>
          <button type="button" className="pb-text" onClick={() => {setMerge(null); setError("");}}>Back to matches</button>
        </div> : <>
          {duplicate && <p role="alert">{duplicate}</p>}
          {matches.length ? matches.map(match => <article className="pb-match" key={match.businessId}>
            <h3>{match.name}</h3>
            <p>{[match.neighborhood, match.address].filter(Boolean).join(" · ")}</p>
            <div className="pb-row">
              <a className="pb-text" href={placePath(match.businessId, match.name)} target="_blank" rel="noopener noreferrer">View listing</a>
              <button type="button" className="pb-text" onClick={() => {setMerge(match); setError("");}}>Request ownership</button>
            </div>
          </article>) : <p>No matching place in the directory.</p>}
          <fieldset className="pb-choices">
            <legend>How do you want to add it?</legend>
            {actions.map(([key, title, note]) => <label className="pb-choice" key={key}>
              <input type="radio" name="place-action" checked={action === key} onChange={() => {
                setAction(key); setDuplicate(""); setError("");
              }}/>
              <span>{title}<small>{note}</small></span>
            </label>)}
          </fieldset>
        </>}
        <label>Description
          <textarea minLength={10} maxLength={2000} required rows={3} placeholder="What can people expect here?"
            value={form.description} onChange={e => patch({description: e.target.value})}/>
        </label>
        <div className="pb-pair">
          <label>Hours<input maxLength={200} placeholder="Daily 9am to 5pm" value={form.hours} onChange={e => patch({hours: e.target.value})}/></label>
          <label>Phone<input type="tel" maxLength={40} value={form.phone} onChange={e => patch({phone: e.target.value})}/></label>
        </div>
        <label>Instagram<input maxLength={80} placeholder="@handle" value={form.instagram} onChange={e => patch({instagram: e.target.value})}/></label>
        {(merge || action !== "suggest") && <div className="pb-row">
          <label className="pb-check"><input type="checkbox" checked={form.queerOwned} onChange={e => patch({queerOwned: e.target.checked})}/>Queer-owned</label>
          <label className="pb-check"><input type="checkbox" checked={form.queerFriendly} onChange={e => patch({queerFriendly: e.target.checked})}/>Queer-friendly</label>
        </div>}
        {wantsOwnership && <label>How are you connected to this place?
          <textarea minLength={10} required maxLength={500} rows={3} value={form.relationshipNote}
            onChange={e => patch({relationshipNote: e.target.value})}/>
          <small>Give the reviewer at least 10 characters. This stays off the public listing.</small>
        </label>}
      </>}
      {error && <p ref={feedback} role="alert">{error}</p>}
      <button type="submit" className="pb-action">
        {!matches && <Search size={18} aria-hidden="true"/>}
        {pending ? matches ? "Submitting…" : "Checking…" : submitLabel}
      </button>
    </fieldset>
    {reauth && <AuthModal defaultTab="login" onClose={() => setReauth(false)}/>}
  </form>;
}
