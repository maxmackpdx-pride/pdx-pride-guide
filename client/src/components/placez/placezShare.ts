import { placePath } from "@shared/placeSlug";
import { directoryCardCategoryLabel } from "@shared/directorySubcategories";
import { resolveDirectoryLogo } from "@shared/directoryLogos";
import type { Business } from "@/pages/Directory";

type PublicPlace = Pick<Business, "id" | "name" | "type" | "neighborhood" | "status">;

/** Only public identity fields. Never include contacts, activity, saves or edit drafts. */
export function openPlaceShare(place: PublicPlace) {
  const share = (window as Window & { ZayShare?: { open: (item: Record<string, string>) => void } }).ZayShare;
  if (typeof share?.open !== "function" || place.status === "CLOSED") return false;
  try {
    share.open({
      world: "placez",
      id: String(place.id),
      url: placePath(place.id, place.name),
      title: place.name,
      detail: [directoryCardCategoryLabel(place), place.neighborhood].filter(Boolean).join(" · "),
      image: resolveDirectoryLogo(place.name) || "",
    });
    return true;
  } catch {
    // Existing native share / copy transport still works if the optional sheet fails.
    return false;
  }
}
