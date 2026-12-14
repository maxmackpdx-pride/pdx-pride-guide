import { TRAIL_GOALS, type BuddyPlan } from "@shared/outzBuddy";

/** Lightweight cues for this trip only. No account labels are copied to a post. */
export default function TrailMateGoals({ plan, change }: {
  plan: BuddyPlan; change: (next: BuddyPlan) => void;
}) {
  return <details className="trail-goals">
    <summary>Trail Mate goals{plan.goals.length ? " · "+plan.goals.length : ""}</summary>
    <label>Who it’s for
      <input type="text" maxLength={100} value={plan.whoFor} placeholder="New hikers welcome"
        onChange={event => change({...plan,whoFor:event.currentTarget.value})}/>
    </label>
    {Object.entries(TRAIL_GOALS).map(([title, options]) =>
      <div key={title} role="group" aria-label={title}>
        <span>{title}</span>
        {options.map(value => {
          const selected = plan.goals.includes(value);
          return <button type="button" aria-pressed={selected} key={value} onClick={()=>{
            const rest = plan.goals.filter(goal=>!options.some(option=>option===goal));
            change({...plan,goals:selected ? rest : [...rest,value]});
          }}>{value}</button>;
        })}
      </div>)}
  </details>;
}
