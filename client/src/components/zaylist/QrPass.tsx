import { useEffect, useMemo, useState } from "react";
import { qrMatrix } from "./qr";

/**
 * True while the page is hidden or the window has lost focus. Phones take the
 * app-switcher snapshot as the app leaves the foreground, so an open pass is
 * covered on blur and hide, not only after the page is fully hidden.
 */
function usePageBackgrounded() {
  const [away, setAway] = useState(() => typeof document !== "undefined" && document.visibilityState === "hidden");
  useEffect(() => {
    const hide = () => setAway(true);
    const sync = () => setAway(document.visibilityState === "hidden" || !document.hasFocus());
    window.addEventListener("blur", hide);
    window.addEventListener("pagehide", hide);
    window.addEventListener("focus", sync);
    window.addEventListener("pageshow", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.removeEventListener("blur", hide);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("focus", sync);
      window.removeEventListener("pageshow", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return away;
}

/** Renders a QR code for a guest token as an inline SVG. */
export default function QrPass({ token, label }: { token: string; label?: string }) {
  const away = usePageBackgrounded();
  const matrix = useMemo(() => {
    try {
      return qrMatrix(token);
    } catch {
      return null;
    }
  }, [token]);
  if (!matrix) return <p className="zl-error">This code could not be drawn. Regenerate it from your list.</p>;
  const n = matrix.length;
  const quiet = 4;
  const size = n + quiet * 2;
  // Covered while the app is in the background, so the switcher never shows a usable pass.
  if (away) return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Entry code hidden while Zaylist is in the background">
      <rect width={size} height={size} fill="#0c0c0f" />
    </svg>
  );
  const cells: string[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (matrix[y][x]) cells.push(`M${x + quiet} ${y + quiet}h1v1h-1z`);
    }
  }
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label ?? "Your Zay'list entry code"}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={cells.join("")} fill="#000000" />
    </svg>
  );
}
