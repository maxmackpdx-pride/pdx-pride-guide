import { findLocationArea, locationAreas } from "@shared/locationDisclosure";

export default function BoardAreaSelect({ value, onChange, testId }: {
  value: string | null | undefined;
  onChange: (label: string) => void;
  testId?: string;
}) {
  return (
    <select
      className="board-text-field"
      data-testid={testId}
      aria-label="Public neighborhood"
      value={findLocationArea(value)?.label ?? ""}
      onChange={event => onChange(event.target.value)}
    >
      <option value="">Location withheld</option>
      {locationAreas.map(area => <option key={area.id}>{area.label}</option>)}
    </select>
  );
}
