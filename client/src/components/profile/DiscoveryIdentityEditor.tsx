import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Eye, EyeOff, SlidersHorizontal } from "lucide-react";
import {
  AUDIENCE_FIELDS, IDENTITY_FIELDS, IDENTITY_LABELS, IDENTITY_OPTIONS, DISCOVERY_NUDGE,
  type DiscoveryIdentity, type AudienceField, type IdentityField, type IdentityAnswer,
} from "@shared/discoveryIdentity";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { useAuth } from "@/context/AuthContext";
import "./DiscoveryIdentityEditor.css";

type Settings = { account: number; identity: DiscoveryIdentity; revision: number };
const path = "/api/users/me/discovery";
const audienceTitles = { genders: "Gender", ages: "Age ranges", sexualities: "Sexuality" };

export default function DiscoveryIdentityEditor({ account, live = false, onDirty }: {
  account: number; live?: boolean; onDirty: (dirty: boolean) => void;
}) {
  const [started, setStarted] = useState(false);
  const query = useQuery<Settings>({
    queryKey: [path, account],
    queryFn: async () => {
      const response = await apiRequest("GET", path);
      const data: Settings = await response.json();
      if (data.account !== account) throw Error("Account changed");
      return data;
    },
    enabled: started, gcTime: 0, staleTime: 0, retry: false, refetchOnWindowFocus: false,
  });
  return <details className="identity-edit" onToggle={event => {
    if (event.currentTarget.open) setStarted(true);
  }}>
    <summary><SlidersHorizontal size={18} aria-hidden/>
      {live ? "Who can see me?" : "Identity & discovery"}
      <ChevronDown size={18} aria-hidden/>
    </summary>
    {query.isError ? <button type="button" onClick={() => void query.refetch()}>Retry settings</button> :
      !query.data || !query.isFetchedAfterMount ? <p role="status">Loading choices…</p> :
      <Editor key={account} saved={query.data} live={live} onDirty={onDirty}/>}
  </details>;
}

function Visibility({answer, name, change}: {
  answer: IdentityAnswer; name: string; change: (answer: IdentityAnswer) => void;
}) {
  return <button type="button" className="identity-visibility" aria-pressed={answer.show}
    aria-label={"Show " + name + " on my profile"} onClick={() => change({...answer, show: !answer.show})}>
    {answer.show ? <Eye size={15} aria-hidden/> : <EyeOff size={15} aria-hidden/>}
    {answer.show ? "Shown" : "Hidden"}
  </button>;
}

function Editor({saved, live, onDirty}: {saved: Settings; live: boolean; onDirty: (dirty: boolean) => void}) {
  const [draft, setDraft] = useState<Settings | null>(null);
  const [nudge, setNudge] = useState(false);
  const {refreshUser} = useAuth();
  const cache = useQueryClient();
  const {identity} = draft ?? saved;
  const save = useMutation({
    mutationFn: (payload:Settings):Promise<Settings> => apiRequest("PUT", path, payload).then(res=>res.json()),
    onSuccess: (result) => {
      cache.setQueryData([path, result.account], result);
      void cache.invalidateQueries({queryKey:["/api/users/me/people"]});
      void cache.invalidateQueries({queryKey:["/api/users/search"]});
      void refreshUser();
      setDraft(null); onDirty(false);
    },
    gcTime:0, retry:false,
  });
  const change = (patch: Partial<DiscoveryIdentity>) => {
    save.reset();
    const next = {...identity, ...patch};
    const changed = JSON.stringify(next) !== JSON.stringify(saved.identity);
    setDraft(changed ? {...(draft ?? saved), identity:next} : null);
    onDirty(changed);
  };
  function setAnswers(key: IdentityField, answers: IdentityAnswer[]) {
    change({answers: {...identity.answers, [key]: answers}});
  }
  function choices(key: IdentityField) {
    const picks = identity.answers[key];
    return <details key={key}>
      <summary>{IDENTITY_LABELS[key]}{picks.length ? " · "+picks.length : ""}<ChevronDown size={16} aria-hidden/></summary>
      <div className="identity-pills" role="group" aria-label={IDENTITY_LABELS[key]}>
        {IDENTITY_OPTIONS[key].map(value => {
          const active = picks.some(a => a.value === value);
          return <button key={value} type="button" aria-pressed={active} onClick={() => {
            const kept = key === "ages" ? [] : picks.filter(a => a.value !== value);
            setAnswers(key, active ? kept : [...kept,{value,show:false}]);
          }}>{value}</button>;
        })}
        <button type="button" aria-pressed={!picks.length} onClick={()=>setAnswers(key,[])}>Skip</button>
      </div>
      {picks.map(answer => <div className="identity-answer" key={answer.value}>
        <span>{answer.value}</span>
        <Visibility answer={answer} name={answer.value} change={next =>
          setAnswers(key,picks.map(a => a.value === next.value ? next : a))}/>
      </div>)}
    </details>;
  }
  function audience(field: AudienceField) {
    const selected = identity.audience[field];
    return <details key={field}>
      <summary>{audienceTitles[field]} · {selected.length || "Any"}<ChevronDown size={16} aria-hidden/></summary>
      <div className="identity-pills" role="group" aria-label={"Audience by "+audienceTitles[field].toLowerCase()}>
        {IDENTITY_OPTIONS[field].map(value => {
          const picked = selected.includes(value);
          return <button key={value} type="button" aria-pressed={picked} onClick={() => {
            if (!picked) setNudge(true);
            change({audience:{...identity.audience,[field]:picked ? selected.filter(v=>v!==value) : [...selected,value]}});
          }}>{value}</button>;
        })}
        <button type="button" aria-pressed={!selected.length}
          onClick={()=>change({audience:{...identity.audience,[field]:[]}})}>Any</button>
      </div>
    </details>;
  }
  const answers = <div className="identity-stack">
    <h3>About me</h3>
    <p>You don’t owe anyone an answer. It just helps with matching. Pick as many as fit or skip. Shown answers are public on your profile.</p>
    <div className="identity-answer">
      <label>Pronouns
        <input value={identity.pronouns.value} maxLength={40} placeholder="Optional"
          onChange={e=>change({pronouns:{value:e.currentTarget.value,show:!!e.currentTarget.value && identity.pronouns.show}})}/>
      </label>
      {!!identity.pronouns.value && <Visibility name="pronouns" answer={identity.pronouns}
        change={pronouns=>change({pronouns})}/>}
    </div>
    {IDENTITY_FIELDS.map(choices)}
    <button type="button" aria-pressed={identity.matchPrivately} onClick={()=>change({matchPrivately:!identity.matchPrivately})}>
      Use hidden answers for matching · {identity.matchPrivately?"On":"Off"}
    </button>
    <p>When on, hidden answers can qualify you for someone’s audience. They may be able to infer a match.</p>
    <button type="button" aria-pressed={identity.shareOnLive} onClick={()=>change({shareOnLive:!identity.shareOnLive})}>
      Show public answers on Swipez · {identity.shareOnLive?"On":"Off"}
    </button>
  </div>;
  const filters = <div className="identity-stack">
    <h3>My audience</h3>
    <p>Swipez only connects people who fit each other’s audience. A choice in each selected group must match. Leave a group on Any to include people who skip.</p>
    {AUDIENCE_FIELDS.map(audience)}
    {nudge && <p role="status">{DISCOVERY_NUDGE}</p>}
    <label>Member search &amp; suggestions
      <select value={identity.directory} onChange={e=>{
        const directory = e.currentTarget.value as DiscoveryIdentity["directory"];
        if (directory !== "everyone") setNudge(true);
        change({directory});
      }}>
        <option value="everyone">All members</option>
        <option value="audience">My audience</option>
        <option value="off">Leave me out</option>
      </select>
    </label>
    <p>Direct profile links, public posts and existing connections still work.</p>
  </div>;
  return <fieldset disabled={save.isPending} className="identity-fields">
    {live ? filters : answers}
    {live ? answers : filters}
    {draft && <div className="identity-actions">
      <button type="button" onClick={()=>{save.reset(); setDraft(null); onDirty(false);}}>Cancel</button>
      <button type="button" onClick={()=>save.mutate(draft)}>{save.isPending?"Saving…":"Save choices"}</button>
    </div>}
    {save.isSuccess && <p role="status">Choices saved</p>}
    {save.isError && <p role="alert">{parseApiError(save.error,"Couldn’t save your choices.")}</p>}
  </fieldset>;
}
