import { useState } from "react";
import { Search, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { CommunitySummary } from "@shared/community";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/queryClient";

export type RoomProps = { params: URLSearchParams };

export function useCommunities() {
  const { user } = useAuth();
  return useQuery<CommunitySummary[]>({
    queryKey: ["/api/communities", user?.id],
    queryFn: () => apiRequest("GET", "/api/communities").then(response => response.json()),
    staleTime: 30_000,
  });
}

export function SearchBox({ value, onChange, label }: {
  value: string; onChange: (next: string) => void; label: string;
}) {
  return <div className="bdis-search">
    <Search size={20} aria-hidden />
    <input type="search" aria-label={label} value={value} placeholder={label} autoComplete="off"
      onChange={event => onChange(event.currentTarget.value)} />
    {value && <button type="button" aria-label="Clear search" onClick={() => onChange("")}><X size={18} aria-hidden /></button>}
  </div>;
}

export function Tabs({ label, items, value, select }: {
  label: string; items: [string,string][]; value: string; select: (next: string) => void;
}) {
  return <div className="bdis-tabs" role="group" aria-label={label}>
    {items.map(([key, name]) => <button key={key} type="button" aria-pressed={value === key}
      onClick={() => select(key)}>{name}</button>)}
  </div>;
}

export function Art({ src, alt = "" }: { src?: string | null; alt?: string }) {
  const [failed, setFailed] = useState("");
  if (!src || src === failed) return null;
  return <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer"
    onError={() => setFailed(src)} />;
}

export function Retry({ children, retry }: { children: string; retry: () => void }) {
  return <div className="bdis-notice" role="alert">{children} <button type="button" onClick={retry}>Try again</button></div>;
}
