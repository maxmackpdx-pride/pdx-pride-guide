import { useId, useState, type ReactNode } from "react";
import { useInboxSheet } from "@/context/InboxSheetContext";
import "./guest-consent.css";
import { DoorSummary } from "./AfterzDoor";
import type { AfterzPlan, GuestProfile, PrivateGuestCard } from "@shared/afterzPlans";

export const doorLabels = {
  host: "Manage Zay'list",
  guest: "Get on the Zay'list",
  accepted: "You're on Zay'list",
} as const;

export function DoorLabel({ role }: { role: keyof typeof doorLabels }) {
  const label = doorLabels[role];
  return <span className="az-door-label">{label.slice(0, -5)}<b style={{ color: "var(--room-afterz)" }}>'</b>list</span>;
}

export function PlanChips({ plan }: { plan?: AfterzPlan }) {
  if (!plan) return null;
  return <>
    {plan.door && <DoorSummary door={plan.door}/>}
    {(plan.theme || plan.guestProfile) && <span className="az-plan-line">
      {plan.theme}{plan.theme && plan.guestProfile && " · "}
      {plan.guestProfile && (plan.guestProfile === "zaydark" ? "ZayDark or alias" : "Profile optional")}
    </span>}
    {plan.bring.length > 0 && <span className="az-bring">
      Please Bring {plan.bring.map(item => <span key={item}>{item}</span>)}
    </span>}
  </>;
}

export function GuestRequestStatus({ role, onBackToInvites, withdraw, working, children }: {
  role: "pending" | "declined" | "revoked";
  onBackToInvites: () => void;
  withdraw: () => void;
  working: boolean;
  children?: ReactNode;
}) {
  const { openSheet } = useInboxSheet();
  return <div className="az-request-status">
    <p role="status">
      {role === "pending" ? "Your request is waiting for the host."
        : role === "declined" ? "The host declined your request. Your other plans have not changed."
        : "Your access to this gathering has ended."}
    </p>
    {role === "pending" ? <>
      <button type="button" className="az-action az-primary"
        onClick={event => openSheet({ view: "alerts", account: "personal" }, event.currentTarget)}>
        Check notifications
      </button>
      <button type="button" className="az-action" disabled={working} onClick={withdraw}>
        Withdraw request
      </button>
      {children}
    </> : <button type="button" className="az-action az-primary" onClick={onBackToInvites}>
      Back to invitations
    </button>}
  </div>;
}

// Shared by cold-open links and invitation cards. Never prefill a ZayDark
// card from an account profile or a private share made to another recipient.
export function useGuestConsent(mode: GuestProfile | undefined, publicName: string | undefined, houseRules?: string, hostName?: string) {
  const [agreed,setAgreed]=useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [aliasBlurred, setAliasBlurred] = useState(false);
  const aliasErrorId = useId();
  const [card, setCard] = useState<PrivateGuestCard>({ alias: "", interests: "", bio: "" });
  const dark = mode === "zaydark";
  const missingAlias = (!sharing || dark) && !card.alias.trim();
  const showAliasError = aliasBlurred && missingAlias;
  const checked = Number(confirmed) + Number(!!houseRules && agreed === houseRules);
  function field(key: keyof PrivateGuestCard, value: string) {
    setCard(current => ({ ...current, [key]: value }));
  }
  return {
    reset() {
      setAgreed("");
      setConfirmed(false);
      setSharing(false);
      setAliasBlurred(false);
      setCard({ alias: "", interests: "", bio: "" });
    },
    valid: confirmed && (!houseRules || agreed===houseRules) && !missingAlias,
    payload: {
      agreeRules: !!houseRules && agreed===houseRules, confirmed18: confirmed,
      profileConsent: sharing ? (dark ? "zaydark" : "zaylist") : "alias",
      privateCard: !sharing ? {alias:card.alias.trim()} : dark ? card : undefined,
    },
    fields: <div className="az-consent">
      {houseRules && <div className="az-consent-rules">
        <strong>House rules</strong>
        <p>{houseRules}</p>
      </div>}
      <div className="az-consent-head">
        <strong>Before you ask</strong>
        <span className="az-consent-count" aria-live="polite">{checked} / {houseRules ? 2 : 1}</span>
      </div>
      <label className="inv-pop-confirm">
        <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} required />
        <span>I’m 18 or older.</span>
      </label>
      {houseRules && <label className="inv-pop-confirm">
          <input type="checkbox" required checked={agreed===houseRules} onChange={e=>setAgreed(e.target.checked ? houseRules : "")}/>
          <span>I agree to the house rules.</span>
      </label>}
      <fieldset className="az-consent-sharing">
        <legend>
          <span className="az-consent-head">
            <strong>{hostName ? <>What {hostName} will see</> : "What the host sees"}</strong>
            <span className="az-consent-tag">Profile optional</span>
          </span>
        </legend>
        <div className="az-consent-options">
          <button type="button" aria-pressed={!sharing} onClick={() => setSharing(false)}>Use an alias</button>
          <button type="button" aria-pressed={sharing} onClick={() => setSharing(true)}>
            {dark ? "Share a ZayDark card" : "Share my profile"}
          </button>
        </div>
        {(!sharing || dark) && <label>{dark ? "ZayDark name" : "Alias"}
          <input required maxLength={40} placeholder="Type an alias" autoComplete="off" value={card.alias}
            aria-invalid={showAliasError} aria-describedby={showAliasError ? aliasErrorId : undefined}
            onBlur={() => setAliasBlurred(true)} onChange={e => field("alias", e.target.value)} />
        </label>}
        {showAliasError && <p className="az-alias-error" role="alert" id={aliasErrorId}>Enter a name to send your request.</p>}
        {sharing && dark && <>
          <label>Interests (optional)
            <input maxLength={120} autoComplete="off" value={card.interests} onChange={e => field("interests", e.target.value)} />
          </label>
          <label>Bio (optional)
            <textarea maxLength={320} autoComplete="off" value={card.bio} onChange={e => field("bio", e.target.value)} />
          </label>
        </>}
        {sharing && !dark && publicName && <div className="az-consent-profile">
          <strong>{publicName}</strong>
          <span className="az-consent-tag">Guest profile</span>
        </div>}
        <p>{!sharing ? "The host needs a name. Only your alias appears in the request and party chat." :
          dark ? "The host sees this card. The party chat shows your ZayDark name." :
          "The host sees your profile. The party chat shows your Zaylist name."}</p>
        <p className="az-consent-note">No one likes showing up to a hot tub party with their ex. Or maybe you do.</p>
      </fieldset>
    </div>,
  };
}
