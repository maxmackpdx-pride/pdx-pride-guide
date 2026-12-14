export const placeTypes = ["apartment", "house", "hotel"] as const;
export type PlaceType = (typeof placeTypes)[number];

export function placeMax(type: PlaceType) {
  return type === "house" ? 100 : 40;
}

export function capHint(type: PlaceType, cap: number) {
  if (type === "house" || !(cap > 20)) return "";
  return `${cap} in ${type === "hotel" ? "a hotel room" : "an apartment"}? That's a lot of elbows. The waitlist can catch the overflow, but you do you boo`;
}

export type ArrivalWindow = {
  startsAt: number;
  endsAt: number;
  arriveFrom: number;
  arriveBy: number;
  entryCutoff?: number | null;
};

// Instants in milliseconds. A suggested arrival window is not a hard cutoff.
export function validArrivalWindow({ startsAt, endsAt, arriveFrom, arriveBy, entryCutoff }: ArrivalWindow) {
  const cutoff = entryCutoff ?? endsAt;
  return [startsAt, endsAt, arriveFrom, arriveBy, cutoff].every(Number.isSafeInteger)
    && startsAt <= arriveFrom && arriveFrom < arriveBy && arriveBy <= cutoff && cutoff <= endsAt;
}
