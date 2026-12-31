import type { ReactNode } from "react";

/**
 * Zaylist's own line icon pack: exact paths from /brand/line-icons (32 icons,
 * 24 grid, 2.2 stroke, round caps and joins), sized and colored by the
 * surrounding UI. Use this for any interface icon; do not mix another family
 * into a page. Control icons sit at 20px or more (audit C034, Dec 30 2026).
 */
const PATHS = {
  "community": <><path d="M10 8.6c-1.1-2.4-4.6-2.1-4.6.9 0 2 2.4 3.7 4.6 5.5 2.2-1.8 4.6-3.5 4.6-5.5 0-3-3.5-3.3-4.6-.9Z" /><path d="M17.2 12.2c-.9-1.9-3.7-1.7-3.7.7 0 1.6 1.9 3 3.7 4.4 1.8-1.4 3.7-2.8 3.7-4.4 0-2.4-2.8-2.6-3.7-.7Z" /></>,
  "connection": <><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.5 1.4" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.5-1.4" /></>,
  "events": <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  "pup-play": <><path d="M12 13.5c-2.3 0-4.2 1.7-4.2 3.6 0 1.6 1.5 2.2 4.2 2.2s4.2-.6 4.2-2.2c0-1.9-1.9-3.6-4.2-3.6Z" /><ellipse cx="6.4" cy="11" rx="1.5" ry="1.9" /><ellipse cx="9.8" cy="8.2" rx="1.5" ry="1.9" /><ellipse cx="14.2" cy="8.2" rx="1.5" ry="1.9" /><ellipse cx="17.6" cy="11" rx="1.5" ry="1.9" /></>,
  "pride": <><path d="M5 3v18M5 4h11l-3 3.5L16 11H5" /></>,
  "safety": <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  "filter": <><path d="M4 5h16l-6 8v6l-4-2v-4Z" /></>,
  "search": <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  "profile": <><circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 4-6 8-6s8 2 8 6" /></>,
  "play-video": <><path d="M9 18V6l8 4-8 4" /><rect x="3" y="3" width="18" height="18" rx="3" /></>,
  "favorite": <><path d="M12 21s-7-4.5-9.5-9C.8 8.3 3 4 7 4c2.2 0 3.8 1.3 5 3 1.2-1.7 2.8-3 5-3 4 0 6.2 4.3 4.5 8 -2.5 4.5-9.5 9-9.5 9Z" /></>,
  "alerts": <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></>,
  "venue": <><path d="M21 10c0 6-9 12-9 12S3 16 3 10a9 9 0 0 1 18 0Z" /><circle cx="12" cy="10" r="3" /></>,
  "ticket": <><path d="M4 4h13l3 5-3 5H4z" /><path d="M4 14v6" /></>,
  "verified": <><path d="M4 5h16v6c0 6-8 9-8 9s-8-3-8-9Z" /><path d="m9 12 2 2 4-4" /></>,
  "message": <><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></>,
  "rsvp": <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /><circle cx="12" cy="15" r="2" /></>,
  "home": <><path d="m3 10.5 9-7 9 7" /><path d="M5 9v11h14V9" /><path d="M10 20v-6h4v6" /></>,
  "navigate": <><path d="M22 2 15 22l-4-9-9-4Z" /></>,
  "boards": <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /></>,
  "share": <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 13.5 6.8 4M15.4 6.5 8.6 10.5" /></>,
  "gifting": <><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M5 12v9h14v-9M12 8v13" /><path d="M12 8C12 5 10 3 7.5 4S8 8 12 8ZM12 8c0-3 2-5 4.5-4S16 8 12 8Z" /></>,
  "gigs": <><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></>,
  "missed-connection": <><ellipse cx="8" cy="12" rx="4" ry="5" /><circle cx="8.8" cy="12.3" r="1.7" fill="currentColor" stroke="none" /><ellipse cx="16" cy="12" rx="4" ry="5" /><circle cx="16.8" cy="12.3" r="1.7" fill="currentColor" stroke="none" /></>,
  "energy": <><path d="M13 2 4 14h6l-1 8 9-12h-6z" /></>,
  "inbox": <><path d="M4 12 6 5h12l2 7v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" /><path d="M3 12h5l1 2h6l1-2h5" /></>,
  "archive": <><rect x="3" y="4" width="18" height="4" rx="1" /><path d="M5 8v12h14V8M10 12h4" /></>,
  "settings": <><path d="M4 6h8M17 6h3M4 12h3M12 12h8M4 18h8M17 18h3" /><circle cx="14" cy="6" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="14" cy="18" r="2" /></>,
  "add": <><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></>,
  "close": <><circle cx="12" cy="12" r="9" /><path d="m9 9 6 6M15 9l-6 6" /></>,
  "nightlife": <><path d="M4 4h16l-8 9zM12 13v6M8 21h8" /></>,
  "voice": <><path d="M18 4 6 9H3v6h3l12 5V4Z" /><path d="M8 15v4l3-1" /></>,
} satisfies Record<string, ReactNode>;

export type ZLineIconName = keyof typeof PATHS;

export default function ZLineIcon({
  name,
  size = 20,
  filled = false,
  className,
}: {
  name: ZLineIconName;
  size?: number;
  filled?: boolean;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
      data-icon-source={`zaylist-${name}`}
    >
      {PATHS[name]}
    </svg>
  );
}
