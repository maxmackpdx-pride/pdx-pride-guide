import { useState } from "react";
import { DoorSummary } from "./AfterzDoor";
import type { AfterzPlan, GuestProfile, PrivateGuestCard } from "@shared/afterzPlans";

export const doorLabels = {
  host: "Manage Zay'list",
  guest: "Get on the Zay'list",
  accepted: "You're on Zay'list",
} as const;

export function DoorLabel({ role }: { role: keyof typeof doorLabels }) {
  const label = doorLabels[role];
  return <span className="az-door-label">{label.slice(0, -5)}<b style={{ color: "var(--day-wed)" }}>'</b>list</span>;
}

export function PlanChips({ plan }: { plan?: AfterzPlan }) {
  if (!plan) return null;
  return <>
    {plan.door && <DoorSummary door={plan.door}/>}
    {(plan.theme || plan.guestProfile) && <span className="az-plan-line">
      {plan.theme}{plan.theme && plan.guestProfile && " · "}
      {plan.guestProfile && (plan.guestProfile === "zaydark" ? "ZayDark profiles" : "Zaylist profiles")}
    </span>}
    {plan.bring.length > 0 && <span className="az-bring">
      Please Bring {plan.bring.map(item => <span key={item}>{item}</span>)}
    </span>}
  </>;
}

// Shared by cold-open links and invitation cards. Never prefill a ZayDark
// card from an account profile or a private share made to another recipient.
export function useGuestConsent(mode: GuestProfile | undefined, publicName: string | undefined, houseRules?: string) {
  const [agreed,setAgreed]=useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [card, setCard] = useState<PrivateGuestCard>({ alias: "", interests: "", bio: "" });
  const dark = mode === "zaydark";
  function field(key: keyof PrivateGuestCard, value: string) {
    setCard(current => ({ ...current, [key]: value }));
    setConfirmed(false);
  }
  return {
    reset() {
      setAgreed("");
      setConfirmed(false);
      setCard({ alias: "", interests: "", bio: "" });
    },
    valid: confirmed && (!houseRules || agreed===houseRules) && (!dark || !!card.alias.trim()),
    payload: { agreeRules: !!houseRules && agreed===houseRules, confirmed18: confirmed, profileConsent: mode, privateCard: dark ? card : undefined },
    fields: <>
      {dark && <div className="az-private-card">
        <p>Use a ZayDark profile for this Afterz only. The host sees your card. The party chat shows your ZayDark name.</p>
        <label>ZayDark name
          <input required maxLength={40} autoComplete="off" value={card.alias} onChange={e => field("alias", e.target.value)} />
        </label>
        <label>Interests (optional)
          <input maxLength={120} autoComplete="off" value={card.interests} onChange={e => field("interests", e.target.value)} />
        </label>
        <label>Bio (optional)
          <textarea maxLength={320} autoComplete="off" value={card.bio} onChange={e => field("bio", e.target.value)} />
        </label>
      </div>}
      {houseRules && <div className="az-house-rules">
        <strong>House rules</strong>
        <p>{houseRules}</p>
        <label className="inv-pop-confirm">
          <input type="checkbox" required checked={agreed===houseRules} onChange={e=>setAgreed(e.target.checked ? houseRules : "")}/>
          <span>I agree to the house rules.</span>
        </label>
      </div>}
      <label className="inv-pop-confirm">
        <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} required />
        <span>I’m 18 or older. {dark ? "I agree to share this card for this gathering." :
          <>The host and party chat will see my Zaylist name{publicName && <> ({publicName})</>}.</>}</span>
      </label>
    </>,
  };
}
