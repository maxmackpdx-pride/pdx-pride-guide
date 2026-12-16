import { getLocationArea } from "../shared/locationDisclosure";

type Point = {
  latitude: number;
  longitude: number;
  label?: string;
};

type AreaProjection = Point & { kind: "area-only"; areaId: string; label: string };
type ExactProjection = Point & { kind: "public-exact" | "authorized-exact"; areaId?: never };
type WithheldProjection = { kind: "withheld"; latitude: null; longitude: null; areaId?: never; label?: never };
export type LocationProjection = AreaProjection | ExactProjection | WithheldProjection;

type LocationInput =
  | { kind: "public-exact"; point: Point | null | undefined }
  | { kind: "authorized-exact"; point: Point | null | undefined; allowed: boolean; areaId?: string | null }
  | { kind: "area-only"; areaId: string | null | undefined }
  | { kind: "withheld" };

function isPoint(point: Point | null | undefined): point is Point {
  return !!point && Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90
    && Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180;
}

/** Resolve trust and permissions on the server before constructing the input. */
export function projectLocation(input: LocationInput): LocationProjection {
  if ((input.kind === "public-exact" || (input.kind === "authorized-exact" && input.allowed)) && isPoint(input.point)) {
    const { latitude, longitude, label } = input.point;
    return { kind: input.kind, latitude, longitude, ...(label === undefined ? {} : { label }) };
  }

  if (input.kind === "area-only" || input.kind === "authorized-exact") {
    const area = getLocationArea(input.areaId);
    if (area) {
      return { kind: "area-only", areaId: area.id, label: area.label, latitude: area.latitude, longitude: area.longitude };
    }
  }

  return { kind: "withheld", latitude: null, longitude: null };
}
