import { useCallback } from "react";
import { useLocation, useSearch } from "wouter";

// The Eventz world is a drawer on Home. The separate ticket opens the flyer wall.
export function useHomeEventz() {
  const [, navigate] = useLocation();
  const search = useSearch();
  const eventz = new URLSearchParams(search).get("drawer") === "eventz";
  const closeEventz = useCallback(() => {
    if (!eventz) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("drawer");
    navigate(url.pathname + url.search + url.hash, { replace: true });
  }, [eventz, navigate]);
  return { eventz, closeEventz };
}
