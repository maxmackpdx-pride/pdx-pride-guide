import { useRef, useState } from "react";
import BoardMapPicker, { BoardLocationPreview, type BoardMapPoint, type BoardMapVenue } from "./board/BoardMapPicker";

export type { BoardMapPoint } from "./board/BoardMapPicker";

export default function BoardMapLocationSetting({ value, onChange, venue }: {
  value: BoardMapPoint | null;
  onChange: (point: BoardMapPoint | null) => void;
  venue?: BoardMapVenue | null;
}) {
  const [editing, setEditing] = useState(false);
  const chooseButton = useRef<HTMLButtonElement>(null);
  const finishEditing = () => {
    setEditing(false);
    requestAnimationFrame(() => chooseButton.current?.focus());
  };

  return (
    <fieldset className="span board-map-setting">
      <legend>Map location (optional)</legend>
      {editing ? (
        <BoardMapPicker
          key={venue?.venueId}
          value={value}
          venue={venue}
          confirmLabel="Use this location"
          onCancel={finishEditing}
          onConfirm={point => { onChange(point); finishEditing(); }}
        />
      ) : <>
        <BoardLocationPreview value={value} venue={venue} />
        <button ref={chooseButton} type="button" onClick={() => setEditing(true)}>Choose map location</button>
      </>}
    </fieldset>
  );
}
