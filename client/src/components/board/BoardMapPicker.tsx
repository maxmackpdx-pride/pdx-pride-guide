import { useEffect, useId, useRef, useState } from "react";
import { getLocationArea, locationAreas, locationDisclosureLabel } from "@shared/locationDisclosure";
import "./BoardMapPlacement.css";

export type BoardMapPoint = (
  | { areaId: string; venueId?: never }
  | { venueId: number; areaId?: never }
) & { days?: number; keepUntil?: string };

export type BoardMapVenue = { name: string; venueId: number };

export function BoardLocationPreview({ value, venue }: { value: BoardMapPoint | null; venue?: BoardMapVenue | null }) {
  const area = getLocationArea(value?.areaId);
  const publicVenue = venue && value?.venueId === venue.venueId ? venue : null;
  const kind = publicVenue ? "public-exact" : area ? "area-only" : "withheld";

  return (
    <div className="board-location-preview" aria-live="polite">
      <strong>Public preview</strong>
      <p>{locationDisclosureLabel[kind]}{publicVenue || area ? ` · ${publicVenue?.name ?? area?.label}` : ""}</p>
      <small>{publicVenue ? "The public venue appears on Mapz." : area
        ? "Visitors see the area name and its shared map point."
        : "The post appears without a map pin."}</small>
    </div>
  );
}

export default function BoardMapPicker({ value, maxDays = 14, renewal = false, venue, saving = false, error, confirmLabel = "Save placement", onCancel, onConfirm }: {
  value: BoardMapPoint | null;
  maxDays?: number;
  renewal?: boolean;
  venue?: BoardMapVenue | null;
  saving?: boolean;
  error?: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: (point: BoardMapPoint | null) => void;
}) {
  const id = useId();
  const control = useRef<HTMLSelectElement>(null);
  useEffect(() => { control.current?.focus(); }, []);
  const [selection, setSelection] = useState(value?.areaId ?? (venue && value?.venueId === venue.venueId ? "venue" : ""));
  const [duration, setDuration] = useState(value?.keepUntil ? "keep" : String(Math.min(value?.days ?? 7, maxDays)));
  const visibleSelection = selection === "venue" && !venue ? "" : selection;
  const timing = duration === "keep" ? { keepUntil: value?.keepUntil } : { days: Number(duration) };
  const draft = visibleSelection === "venue" && venue ? { venueId: venue.venueId, ...timing }
    : getLocationArea(visibleSelection) ? { areaId: visibleSelection, ...timing }
    : null;

  return (
    <div className="board-location-picker">
      <label htmlFor={id}>Location disclosure</label>
      <select ref={control} className="board-text-field" id={id} value={visibleSelection} disabled={saving} onChange={event => setSelection(event.target.value)}>
        <option value="">Location withheld</option>
        {venue && <option value="venue">Public venue · {venue.name}</option>}
        <optgroup label="Area only">
          {locationAreas.map(area => <option key={area.id} value={area.id}>{area.label}</option>)}
        </optgroup>
      </select>
      {draft && <label>Days on Mapz
        <select className="board-text-field" aria-label="Days on Mapz" disabled={saving} value={duration} onChange={event => setDuration(event.target.value)}>
          {value?.keepUntil && <option value="keep">Keep current expiry</option>}
          {Array.from({ length: maxDays }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}
        </select>
      </label>}
      <BoardLocationPreview value={draft} venue={venue} />
      {renewal && draft && <small>After the first 14 days, each new placement lasts up to 5 days.</small>}
      {error && <p role="alert">{error}</p>}
      <div>
        <button type="button" disabled={saving} onClick={() => onConfirm(draft)}>{saving ? "Saving…" : confirmLabel}</button>
        <button type="button" disabled={saving} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
