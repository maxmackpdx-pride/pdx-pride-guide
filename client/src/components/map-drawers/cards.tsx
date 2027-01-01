/**
 * Five Map Drawers — shared card primitives.
 *
 * Existing card sizes only (design law): the mini event card, the
 * wide-short (108px) card, and plain rows. Cards are fronts — a front is
 * a front door: art, title, the least copy that earns a tap. Tapping a
 * card opens the real card through the same bridge the live drawers use.
 */
import { formatPacificDateTime, formatCardCountdown, parsePacificEventTime } from "@/lib/countdown";
import { useDrawerClock } from "@/components/drawers/useDrawerClock";
import {DrawerMiniCard} from "@/components/drawers";
import { centerThenOpenFromDrawer } from "@/lib/placezEventsDrawerApi";
import type { DrawerTopEvent } from "@shared/drawerTop";

export function CountdownChip({ dateStart }: { dateStart?: string | null }) {
  const now = useDrawerClock(!!dateStart);
  if (!dateStart) return null;
  const start = parsePacificEventTime(dateStart);
  if (start == null || start <= now) return null;
  const text = formatCardCountdown(start - now);
  return <span className="md-count-chip">STARTS IN {text}</span>;
}

export function openDrawerEvent(event: DrawerTopEvent) {
  void centerThenOpenFromDrawer({
    kind: "event",
    id: event.id,
    title: event.title,
    lat: event.lat,
    lng: event.lng,
  });
}

/** Mini event card — poster front only. Minis carry no heart (glass/event-card-system). */
export function MiniEventCard({ event }: { event: DrawerTopEvent }) {
  return (
    <article className="md-event-card">
      <DrawerMiniCard event={event} onOpen={openDrawerEvent}/>
    </article>
  );
}

/** Wide-short card (108px) — RSVPs and plans ride in this size. */
export function WideShortCard({
  title,
  meta,
  imageUrl,
  onOpen,
}: {
  title: string;
  meta?: string | null;
  imageUrl?: string | null;
  onOpen?: () => void;
}) {
  return (
    <button type="button" className="md-wide-short" onClick={onOpen}>
      {imageUrl
        ? <img src={imageUrl} alt="" loading="lazy" />
        : <span className="md-wide-short__art" aria-hidden="true" />}
      <span className="md-wide-short__text">
        <strong>{title}</strong>
        {meta && <small>{meta}</small>}
      </span>
    </button>
  );
}

/** Plain directory row — logo if the directory carries one, never a stand-in. */
export function PlaceRow({
  name,
  meta,
  imageUrl,
  onOpen,
}: {
  name: string;
  meta?: string | null;
  imageUrl?: string | null;
  onOpen?: () => void;
}) {
  return (
    <button type="button" className="md-place-row" onClick={onOpen}>
      {imageUrl && <img src={imageUrl} alt="" loading="lazy" />}
      <span className="md-place-row__text">
        <strong>{name}</strong>
        {meta && <small>{meta}</small>}
      </span>
      <span aria-hidden="true">›</span>
    </button>
  );
}
