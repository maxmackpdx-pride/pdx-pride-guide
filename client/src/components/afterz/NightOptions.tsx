import { useState, type Dispatch, type SetStateAction } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import {
  AFTERZ_THEMES, defaultCapacity, maxBringItems, maxBringLength, quickAdds,
  type AfterzPlan, type AfterzTheme, type GuestProfile,
} from "@shared/afterzPlans";

import {DoorFieldsEditor,type DoorFields} from "./AfterzDoor";

export type Options = AfterzPlan & DoorFields & {
  eventId?: number;
  occurrence?: string;
  capacity: number;
  vibe: string;
  poster?: string;
  glow: boolean;
};
export const defaultOptions: Options = {
  placeType:"apartment",
  capacity: defaultCapacity,
  bring: [],
  vibe: "social",
  glow: false,
  sexPositive: false,
  nudityOk: false,
};
async function uploadPoster(data: FormData): Promise<string> {
  const response = await fetch("/api/upload/poster", { method: "POST", credentials: "same-origin", body: data });
  if (!response.ok) throw Error("Upload failed. Choose a JPG, PNG, GIF or WebP under 8 MB.");
  return (await response.json()).url;
}
export type EligibleAfterzEvent = { id: number; title: string; date: string; startsAt?:number; endsAt?:number };
export function useEligibleAfterzEvents() {
  return useQuery<EligibleAfterzEvent[]>({
    queryKey: ["/api/afterz/eligible-events"],
    queryFn: () =>
      apiRequest("GET", "/api/afterz/eligible-events").then((r) => r.json()),
    staleTime: 0,
  });
}
export default function NightOptions({
  options,
  scopedTitle,
  privateOnly,
  onChange,
  onUploading,
}: {
  options: Options;
  scopedTitle?: string | null;
  privateOnly?: boolean;
  onChange: Dispatch<SetStateAction<Options>>;
  onUploading: (v: boolean) => void;
}) {
  const events = useEligibleAfterzEvents();
  const [error, setError] = useState("");
  const [custom, setCustom] = useState("");
  const sexPositive = options.sexPositive || options.theme === "sex party";
  function setTheme(theme: AfterzTheme | undefined, positive = options.sexPositive) {
    onChange({ ...options, theme, sexPositive: positive,
      guestProfile: positive || theme === "sex party" ? options.guestProfile ?? "zaylist" : undefined });
  }
  const brings = (item: string) => options.bring.some(value => value.toLowerCase() === item.toLowerCase());
  function toggle(item: string) {
    const bring = brings(item) ? options.bring.filter(value => value.toLowerCase() !== item.toLowerCase()) : [...options.bring, item];
    onChange({ ...options, bring });
  }
  const canAdd = !!custom.trim() && !brings(custom.trim()) && options.bring.length < maxBringItems;
  function addCustom() {
    if (!canAdd) return;
    toggle(custom.trim());
    setCustom("");
  }
  const suggestions = quickAdds(options.theme);
  return (
    <>
      {privateOnly ? null : scopedTitle !== undefined ? <p>{scopedTitle ? `After ${scopedTitle}` : "This event is unavailable for a linked invite. Your gathering uses a private invite link."}</p> : <label>
        Main event
        <select
          value={
            options.eventId ? options.eventId + "|" + options.occurrence : ""
          }
          onChange={(e) => {
            const [id, date] = e.target.value.split("|");
            onChange({
              ...options,
              eventId: id ? Number(id) : undefined,
              occurrence: date,
            });
          }}
        >
          <option value="">Private invite link only</option>
          {events.data?.map((e) => (
            <option key={e.id + "|" + e.date} value={e.id + "|" + e.date}>
              {e.title} · {e.date}
            </option>
          ))}
        </select>
      </label>}
      {!privateOnly && scopedTitle === undefined && events.isError && (
        <button type="button" onClick={() => void events.refetch()}>
          Retry upcoming events
        </button>
      )}
      <DoorFieldsEditor options={options}
        event={events.data?.find(item=>item.id===options.eventId && item.date===options.occurrence)}
        patch={changes=>onChange(current=>({...current,...changes}))}/>
      <label>Theme
        <select value={options.theme ?? ""} onChange={e => setTheme(AFTERZ_THEMES.find(t => t === e.target.value))}>
          <option value="">No theme</option>
          {AFTERZ_THEMES.map(theme => <option key={theme} value={theme}>{theme}</option>)}
        </select>
      </label>
      <fieldset className="az-bring-editor">
        <legend>Please Bring</legend>
        <div>
          {[...suggestions, ...options.bring.filter(value => !suggestions.includes(value.toLowerCase()))].map(item =>
            <button type="button" key={item} aria-pressed={brings(item)} onClick={() => toggle(item)}
              disabled={!brings(item) && options.bring.length >= maxBringItems}>
              {brings(item) && "✓ "}{item}
            </button>)}
        </div>
        <div>
          <input aria-label="Custom Please Bring item" maxLength={maxBringLength} placeholder="Something else"
            value={custom} onChange={e => setCustom(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } }} />
          <button type="button" disabled={!canAdd} onClick={addCustom}>Add</button>
        </div>
      </fieldset>
      <label>
        <input type="checkbox" checked={sexPositive} disabled={options.theme === "sex party"}
          onChange={e => setTheme(options.theme, e.target.checked)} />
        Sex positive
      </label>
      {sexPositive && <>
        <label>Guest profiles
          <select value={options.guestProfile} onChange={e => onChange({ ...options, guestProfile: e.target.value as GuestProfile })}>
            <option value="zaylist">Alias or Zaylist profile</option>
            <option value="zaydark">Alias or ZayDark card</option>
          </select>
        </label>
        <small>{options.guestProfile === "zaydark" ? "Your host name stays public. Guests can share a private card for this room. Ridez won’t link to this gathering." : "Guests can share their profile or enter an alias."}</small>
      </>}
      <label>
        <input type="checkbox" checked={options.nudityOk} onChange={e => onChange({ ...options, nudityOk: e.target.checked })} />
        Nudity OK
      </label>
      {options.eventId && (
        <>
          <p>
            Discovery ends 30 minutes after the event. Your private room stays open until its closing time. Add the private address once you create the room.
          </p>
          <label>
            Vibe
            <select
              value={options.vibe}
              onChange={(e) => onChange({ ...options, vibe: e.target.value })}
            >
              <option value="social">Hang out</option>
              <option value="chill">Chill / relax</option>
              <option value="party">The party continues</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              disabled={sexPositive}
              checked={sexPositive || options.glow}
              onChange={(e) => onChange({ ...options, glow: e.target.checked })}
            />{" "}
            Waypoint glow{" "}
            {sexPositive && "· required for sex-positive gatherings"}
          </label>
          <label>
            Invite card image
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={async (e) => {
                const input = e.currentTarget,
                  file = input.files?.[0];
                if (!file) return;
                const data = new FormData();
                data.append("poster", file);
                onUploading(true);
                setError("");
                try {
                  const poster = await uploadPoster(data);
                  onChange(current => ({ ...current, poster }));
                } catch (reason) {
                  setError((reason as Error).message);
                  input.value = "";
                }
                input.value = "";
                onUploading(false);
              }}
            />
          </label>
          {options.poster && <div className="az-poster-preview">
            <img className="afterz-room-poster" src={options.poster} alt="Invite card preview" />
            <button type="button" onClick={()=>onChange(current=>({...current, poster:undefined}))}>Remove image</button>
          </div>}
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </>
  );
}
