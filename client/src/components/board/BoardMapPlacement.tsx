import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, queryClient, parseApiError } from "@/lib/queryClient";
import BoardMapPicker, { BoardLocationPreview, type BoardMapPoint, type BoardMapVenue } from "./BoardMapPicker";
import "./BoardMapPlacement.css";

type StoredPlacement = {
  areaId: string | null;
  venueId: number | null;
  expiresAt: string;
};

type PlacementState = {
  canPlace: boolean;
  reopensPost: boolean;
  pending: boolean;
  placement: StoredPlacement | null;
  maxDays: number;
  renewal: boolean;
  venue: BoardMapVenue | null;
};

export default function BoardMapPlacement(props: { board: string; postId: number }) {
  const { user } = useAuth();
  return user ? <PlacementEditor key={user.id} {...props} accountId={user.id} /> : null;
}

function PlacementEditor({ board, postId, accountId }: { board: string; postId: number; accountId: number }) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const url = `/api/boards/${board === "housing" ? "houz" : board}/posts/${postId}/map-location`;
  const state = useQuery<PlacementState>({
    queryKey: [url, accountId],
    enabled: expanded,
    queryFn: async ({ signal }) => {
      const response = await fetch(url, { cache: "no-store", credentials: "same-origin", signal });
      if (!response.ok) throw Error("Placement unavailable");
      return response.json();
    },
    staleTime: 0,
    gcTime: 0,
  });
  const save = useMutation({
    mutationFn: (point: BoardMapPoint | null) => apiRequest("PUT", url, { mapLocation: point }),
    onSuccess: () => {
      setEditing(false);
      void state.refetch();
      void queryClient.invalidateQueries({ queryKey: ["/api/board-map-locations"] });
      void queryClient.invalidateQueries({ queryKey: ["map-worlds-mine"] });
    },
  });
  const data = state.isError ? undefined : state.data;
  const placement = data?.placement;
  const active = !!placement && Date.parse(placement.expiresAt) > Date.now();
  const location = placement?.areaId ? { areaId: placement.areaId }
    : placement?.venueId ? { venueId: placement.venueId } : null;
  const value = location && placement && data ? {
    ...location,
    keepUntil: active ? placement.expiresAt : undefined,
    days: Math.min(data.maxDays, Math.max(1, Math.ceil((Date.parse(placement.expiresAt) - Date.now()) / 86_400_000))),
  } : null;
  const saveError = save.isError ? parseApiError(save.error, "Couldn’t save placement.") : undefined;

  return (
    <details className="board-map-placement" onToggle={event => {
      setExpanded(event.currentTarget.open);
      if (!event.currentTarget.open) setEditing(false);
    }}>
      <summary>Map placement</summary>
      {state.isError ? <p role="alert">Placement couldn’t load. <button type="button" onClick={() => void state.refetch()}>Retry</button></p>
        : !data ? <p>Loading placement…</p>
        : <>
          {active && <p>On Mapz until {new Date(placement.expiresAt).toLocaleDateString()}</p>}
          {data.reopensPost && <p>Placing it again renews your connection for 30 days. The pin has its own timer.</p>}
          {data.pending && <p>Your pin appears when the post is approved.</p>}
          {!data.canPlace && <p>Update the post before placing it on Mapz.</p>}
          {editing ? <BoardMapPicker
            value={value}
            maxDays={data.maxDays}
            renewal={data.renewal}
            venue={data.venue}
            saving={save.isPending}
            error={saveError}
            onCancel={() => setEditing(false)}
            onConfirm={point => save.mutate(point)}
          /> : <>
            <BoardLocationPreview value={active ? value : null} venue={data.venue} />
            <button type="button" disabled={save.isPending || !data.canPlace} onClick={() => { save.reset(); setEditing(true); }}>
              {active ? "Edit map location" : "Choose map location"}
            </button>
            {active && <button type="button" disabled={save.isPending} onClick={() => save.mutate(null)}>Remove pin</button>}
            {saveError && <p role="alert">{saveError}</p>}
          </>}
        </>}
    </details>
  );
}
