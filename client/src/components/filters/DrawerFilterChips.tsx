import { DRAWER_CATEGORY_FILTERS, DRAWER_TAG_FILTERS, DRAWER_TIME_FILTERS, isDrawerFilterOn, toggleDrawerFilter, type DrawerFilterGroup, type DrawerFilterState } from "@shared/drawerFilters";
import { isPlacezType } from "@shared/directoryTheme";
import { FilterChip } from "@/components/ds/FilterChip";
import "./DrawerFilterChips.css";

const sections = [
  {label: "Place types", chips: DRAWER_CATEGORY_FILTERS},
  {label: "When and tags", chips: [...DRAWER_TIME_FILTERS, ...DRAWER_TAG_FILTERS]},
];

export default function DrawerFilterChips({value, onChange, groups}: {
  value: DrawerFilterState;
  onChange: (next: DrawerFilterState) => void;
  groups?: DrawerFilterGroup[];
}) {
  return <div className="drawer-filters" data-testid="drawer-top-filters">
    {sections.map(section => {
      const chips = section.chips.filter(chip => !groups || groups.includes(chip.group));
      if (!chips.length) return null;
      return <div className="drawer-filters__row" key={section.label} role="group" aria-label={section.label}>
        {/* One FilterChip, compact size (audit C047, Dec 30 2026). */}
        {chips.map(chip => <FilterChip key={chip.id} size="compact" className="drawer-filters__chip"
          accent={isPlacezType(chip.id) ? chip.accent : "var(--text-meta)"} showDot={isPlacezType(chip.id)}
          selected={isDrawerFilterOn(value, chip)} onToggle={() => onChange(toggleDrawerFilter(value, chip))}>
          {chip.label}
        </FilterChip>)}
      </div>;
    })}
  </div>;
}
