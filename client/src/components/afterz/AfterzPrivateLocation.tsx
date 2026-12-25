import { locationDisclosureLabel } from "@shared/locationDisclosure";
import { useEffect, useState, type ReactNode } from "react";
import { LockKeyhole, LockKeyholeOpen } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import "./guest-address.css";

type Pin = { lat: number; lng: number };
type PrivateLocation = {
  address: string;
  lat: number | null;
  lng: number | null;
};
type Payload = {
  location: PrivateLocation | null; expiresAt: number;
  locked: boolean; unlocksAt: number | null; serverTime: number;
};

export const showRelease = new Intl.DateTimeFormat("en-US", {
  timeZone:"America/Los_Angeles", weekday:"short", month:"short", day:"numeric",
  hour:"numeric", minute:"2-digit", timeZoneName:"short",
});

const releaseTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit",
});
const releaseDay = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", weekday: "short", day: "numeric",
});

function AddressCountdown({ unlocksAt, remainingAtRead, receivedAt }: {
  unlocksAt: number; remainingAtRead: number; receivedAt: number;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);
  // Counting to zero can trigger a check, never grant access to an address.
  const seconds = Math.max(0, Math.ceil((remainingAtRead - Math.max(0, now - receivedAt)) / 1000));
  const digits = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  const day = releaseDay.formatToParts(unlocksAt);
  return (
    <div className="az-release-clock">
      <div>
        <span className="az-guest-kicker">
          <LockKeyhole size={20} strokeWidth={1.7} aria-hidden />
          {seconds ? "Address unlocks in" : "Checking access…"}
        </span>
        <div className="az-release-digits" role="timer" aria-label="Time until address unlocks">
          {digits.map((n, i) => (
            <span key={i}>
              {String(n).padStart(2, "0")}
              <small>{["hrs", "min", "sec"][i]}</small>
            </span>
          ))}
        </div>
      </div>
      <div className="az-release-date">
        <span className="az-guest-kicker">
          {day.find(part => part.type === "weekday")?.value} {day.find(part => part.type === "day")?.value}
        </span>
        <time dateTime={new Date(unlocksAt).toISOString()} aria-label={showRelease.format(unlocksAt)}>
          {releaseTime.format(unlocksAt)}
        </time>
        <span>24 hours before</span>
      </div>
    </div>
  );
}

type GuestProps = {
  neighborhood?: string;
  instructions?: string;
  children?: ReactNode;
  entryClosed?: boolean;
};

function GuestMeeting({
  data, receivedAt, failed, retry, endpoint, neighborhood, instructions, children, preview,
}: GuestProps & {
  data?: Payload;
  receivedAt: number;
  failed: boolean;
  retry: () => void;
  endpoint: string;
  preview?: boolean;
}) {
  // Remove exact details at server expiry even if the next request stalls.
  const [expiredRead, setExpiredRead] = useState<number>();
  const lifetime = data ? data.expiresAt - data.serverTime : 0;
  useEffect(() => {
    if (lifetime <= 0 || lifetime > 2_147_483_647) return;
    const timeout = window.setTimeout(
      () => setExpiredRead(receivedAt),
      Math.max(0, receivedAt + lifetime - Date.now()),
    );
    return () => window.clearTimeout(timeout);
  }, [lifetime, receivedAt]);

  let card: ReactNode;
  let action: ReactNode;
  if (failed) {
    card = <p role="alert">The private location is unavailable.</p>;
    action = <button className="az-guest-directions" type="button" onClick={retry}>Try again</button>;
  } else if (!data) {
    card = <p role="status">Checking access…</p>;
  } else if (expiredRead === receivedAt || lifetime <= 0) {
    card = <p role="status">This room has closed.</p>;
  } else if (data.locked) {
    const unlocksAt = data.unlocksAt;
    if (unlocksAt) {
      card = <AddressCountdown unlocksAt={unlocksAt}
        remainingAtRead={unlocksAt - data.serverTime} receivedAt={receivedAt} />;
      action = <button type="button" className="az-guest-directions" disabled>
        View at {releaseTime.format(unlocksAt)}
      </button>;
    } else {
      card = <p role="status">Address timing is unavailable.</p>;
    }
  } else if (data.location) {
    const { address } = data.location;
    card = <>
      <span className="az-guest-kicker">
        <LockKeyholeOpen size={20} strokeWidth={1.7} aria-hidden />
        {address ? "Private address" : "Private meeting pin"}
      </span>
      <h4 className="az-guest-street">{address || "Location pin shared by your host"}</h4>
      <p className={instructions ? "sr-only" : undefined}>{locationDisclosureLabel["authorized-exact"]}</p>
      {instructions && <p>{instructions}</p>}
    </>;
    action = <a className="az-guest-directions" href={endpoint + "/directions"}
      target="_blank" rel="noopener noreferrer" aria-label="Open directions in Maps">
      Open directions
    </a>;
  } else {
    card = <>
      <p role="status">The host hasn’t added the address yet.</p>
      {instructions && <p>{instructions}</p>}
    </>;
  }

  return (
    <div className="az-guest-meeting">
      <section aria-label="Private gathering location">
        <div className="az-guest-area">
          <h4>{neighborhood || "Meeting point"}</h4>
          <span className="az-guest-kicker">On the list</span>
        </div>
        <div className="az-guest-address">{card}</div>
      </section>
      {children}
      {!preview && action}
    </div>
  );
}

export default function AfterzPrivateLocation({
  path,
  host,
  userId,
  ...guestProps
}: GuestProps & {
  path: string;
  host: boolean;
  userId: number;
}) {
  const endpoint = path + "/chat/location";
  const query = useQuery<Payload>({
    queryKey: [endpoint, userId],
    refetchInterval: query => {
      const data = query.state.data;
      if (data?.locked && data.unlocksAt)
        return Math.min(30_000,Math.max(1000,data.unlocksAt - data.serverTime));
      return 5000;
    },
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    gcTime: 0,
    staleTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch(endpoint, {
        credentials: "include",
        cache: "no-store",
        signal,
      });
      if (!response.ok) throw new Error("Location unavailable");
      return response.json();
    },
  });
  const [address, setAddress] = useState(""),
    [pin, setPin] = useState<Pin | null>(null),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState("");
  const shared = query.data?.location;
  async function save(remove = false) {
    setBusy(true);
    setNote("");
    try {
      await apiRequest(
        remove ? "DELETE" : "PUT",
        endpoint,
        remove
          ? {}
          : {
              address,
              lat: pin?.lat ?? null,
              lng: pin?.lng ?? null,
              confirm: true,
            },
      );
      setAddress("");
      setPin(null);
      await query.refetch();
    } catch (error) {
      setNote(parseApiError(error, "Could not update the location."));
    } finally {
      setBusy(false);
    }
  }
  function capture() {
    if (!navigator.geolocation) {
      setNote("Enter the address to share it.");
      return;
    }
    setBusy(true);
    setNote("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setPin({ lat: coords.latitude, lng: coords.longitude });
        setBusy(false);
      },
      () => {
        setNote("Could not locate you. Enter the address or try again.");
        setBusy(false);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 },
    );
  }
  const [previewOpen, setPreviewOpen] = useState(false);
  if (!host) {
    return <GuestMeeting {...guestProps}
      data={query.isFetchedAfterMount ? query.data : undefined}
      receivedAt={query.dataUpdatedAt}
      failed={query.isError}
      retry={() => void query.refetch()}
      endpoint={endpoint}
    />;
  }
  if (query.isError)
    return <p role="status">The private location is unavailable. <button type="button" onClick={() => void query.refetch()}>Retry</button></p>;
  if (!query.data || !query.isFetchedAfterMount) return <p role="status">Checking access…</p>;
  if (query.data.serverTime >= query.data.expiresAt) return null;
  const { unlocksAt, serverTime } = query.data;
  const locked = !unlocksAt || serverTime < unlocksAt;
  return (
    <section className="az-private-meeting" aria-label="Private gathering location">
      {unlocksAt && !guestProps.entryClosed && <div className="az-host-release">
        <h4>Address release</h4>
        <time dateTime={new Date(unlocksAt).toISOString()}>{showRelease.format(unlocksAt)}</time>
        <button type="button" className="az-action" aria-expanded={previewOpen}
          onClick={() => setPreviewOpen(v => !v)}>
          {previewOpen ? "Close guest preview" : "View as approved guest"}
        </button>
        {previewOpen && <div role="region" aria-label="Confirmed guest preview">
          <p>What a guest sees after confirming attendance</p>
          <GuestMeeting preview endpoint={endpoint} neighborhood={guestProps.neighborhood}
            data={{...query.data, locked, location:locked ? null : query.data.location}}
            instructions={locked ? undefined : guestProps.instructions}
            receivedAt={query.dataUpdatedAt} failed={false} retry={() => void query.refetch()} />
        </div>}
      </div>}
      {shared && (
        <>
          <h4>Meet here</h4>
          <p>{locationDisclosureLabel["authorized-exact"]}</p>
          <p>{shared.address || "Location pin shared by your host"}</p>
          <a
            href={endpoint + "/directions"}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open directions in Maps
          </a>
        </>
      )}
      <details>
        <summary>
          {shared ? "Update private location" : "Add the private location"}
        </summary>
        <p>
          Only approved guests who confirm attendance see the address and directions, starting 24 hours before the night.
        </p>
        <label>
          Meetup address
          <input
            maxLength={240}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            autoComplete="off"
          />
        </label>
        <button type="button" disabled={busy} onClick={capture}>
          {pin ? "Replace my location pin" : "Use my current location"}
        </button>
        {pin && (
          <p>
            Pin ready to share with confirmed guests.{" "}
            <button type="button" onClick={() => setPin(null)}>
              Clear pin
            </button>
          </p>
        )}
        <button
          type="button"
          disabled={busy || (!address.trim() && !pin)}
          onClick={() => void save()}
        >
          Save private location
        </button>
        {shared && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void save(true)}
          >
            Stop sharing location
          </button>
        )}
      </details>
      {note && <p role="status">{note}</p>}
    </section>
  );
}
