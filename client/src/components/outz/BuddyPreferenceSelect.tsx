import { BUDDY_PREFERENCES, isBuddyPreference, type BuddyPreference } from "@shared/outzBuddy";
import { DISCOVERY_NUDGE } from "@shared/discoveryIdentity";
import "./BuddyPreferenceSelect.css";

export default function BuddyPreferenceSelect({ value, onChange, filter = false }: {
  value: BuddyPreference | null;
  onChange: (preference: BuddyPreference | null) => void;
  filter?: boolean;
}) {
  return <><label className="outz-buddy-select">
    <span>{filter ? "Filter by Buddy preference" : "Clothing preference"}</span>
    <select value={value ?? ""} onChange={({currentTarget}) =>
      onChange(isBuddyPreference(currentTarget.value) ? currentTarget.value : null)}>
      <option value="">{filter ? "All preferences" : "Choose a preference"}</option>
      {BUDDY_PREFERENCES.map(choice => <option key={choice}>{choice}</option>)}
    </select>
  </label>
  {filter && value && <p className="outz-buddy-nudge" role="status">{DISCOVERY_NUDGE}</p>}</>;
}
