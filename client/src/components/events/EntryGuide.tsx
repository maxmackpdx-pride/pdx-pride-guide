import { audiencesForEvent, blankGuide, doorTags, dressTags, eventAudiences, guidanceLimit, houseTags, toggleEntryTag, type EventEntryGuide } from "@shared/eventEntryGuide";
import "./EntryGuide.css";

const sections = [
  ["Who it’s for", eventAudiences], ["At the door", doorTags],
  ["What to wear", dressTags], ["House policies", houseTags],
] as const;

/** Shared by the existing submission flow and the signed-in event editor. */
export function EntryGuideFields({ value, onChange, collapseDetails }: {
  value?: EventEntryGuide | null;
  collapseDetails?: boolean;
  onChange: (guide: EventEntryGuide) => void;
}) {
  const guide = value ?? blankGuide();
  const details = <>
    {sections.map(([title, tags], i) => {
      const selected = tags.filter(tag => guide.tags.includes(tag));
      return <details key={title} open={i === 0 || undefined}>
        <summary>{title}{selected.length > 0 && <small>{selected.join(" · ")}</small>}</summary>
        <div className="event-guide__chips">
          {tags.map(tag => <button key={tag} type="button" aria-pressed={guide.tags.includes(tag)}
            onClick={() => onChange({...guide, tags:toggleEntryTag(guide.tags, tag)})}>{tag}</button>)}
        </div>
      </details>;
    })}
    <label>Things people should know
      <textarea value={guide.notes} rows={3} maxLength={guidanceLimit} placeholder="Entry, access, dress code or house rules"
        onChange={e => onChange({...guide, notes:e.currentTarget.value})}/>
    </label>
  </>;
  return <div className="event-guide">
    <label className="event-guide__offer">
      <input type="checkbox" checked={guide.showOnZayDark}
        onChange={e => onChange({...guide, showOnZayDark:e.currentTarget.checked})} />
      <span>Also show on ZayDark<small>For public, adult-themed venue events. Confirm 18+ or 21+ above.</small></span>
    </label>
    {collapseDetails ? <details><summary>Optional entry details</summary>{details}</details> : details}
  </div>;
}

export function EntryGuideSummary({ guide, eventTypes }: {guide?: EventEntryGuide | null; eventTypes?: string}) {
  const labels = new Set(guide?.tags);
  if (eventTypes) for (const audience of audiencesForEvent({eventTypes})) labels.add(audience);
  if (!labels.size && !guide?.notes) return null;
  return <section className="event-guide event-guide--read" aria-label="Things people should know">
    <strong>Things people should know</strong>
    {labels.size > 0 && <div className="event-guide__chips">{[...labels].map(tag => <span key={tag}>{tag}</span>)}</div>}
    {guide?.notes && <p>{guide.notes}</p>}
  </section>;
}
