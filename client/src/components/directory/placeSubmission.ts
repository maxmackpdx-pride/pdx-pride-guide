import {apiRequest} from "@/lib/queryClient";

const NEIGHBORHOOD_ORDER = [
  "ALL",
  "Downtown",
  "Old Town",
  "Pearl",
  "NW",
  "N",
  "NE",
  "Alberta",
  "Inner East",
  "Central Eastside",
  "SE",
  "Montavilla",
  "Multiple",
  "SW",
  "Hawthorne",
  "Belmont",
  "Division",
  "Mississippi",
  "Alberta Arts District",
];
export const FORM_NEIGHBORHOODS=NEIGHBORHOOD_ORDER.filter(n=>n!=="ALL");
export const blankDirectoryForm = (type = "bar") => ({
  name: "",
  type,
  description: "",
  address: "",
  neighborhood: "SE",
  website: "",
  instagram: "",
  hours: "",
  phone: "",
  queerOwned: false,
  queerFriendly: true,
  /**
   * Whether the submitter runs this place or is just adding it to the map.
   * "runs" files an ownership claim alongside the listing; "adding" does not.
   */
  relationship: "adding" as "runs" | "adding",
  /** Only used when relationship is "runs": how they're connected. */
  relationshipNote: "",
});

export type DirectoryFormState = ReturnType<typeof blankDirectoryForm>;

export type DirectoryMatchPreview = {
  businessId: number;
  name: string;
  type: string;
  address: string | null;
  neighborhood: string | null;
  confidence: string;
  reasons: string[];
};

export type DirectorySubmitResult = {
  title: string;
  postId?: number;
  desc: string;
  heldForReview?: boolean;
  potentialMatches?: DirectoryMatchPreview[];
};

function directoryMergePayload(form: DirectoryFormState) {
  return {
    description: form.description,
    hours: form.hours || null,
    phone: form.phone || null,
    website: form.website || null,
    instagram: form.instagram || null,
    neighborhood: form.neighborhood || null,
    queerOwned: form.queerOwned,
    queerFriendly: form.queerFriendly,
  };
}

export async function publishDirectoryPlace(form: DirectoryFormState, confirmDistinct = false) {
  const r = await apiRequest("POST", "/api/directory", {
    ...form,
    confirmDistinct,
  });
  const payload = await r.json();
  if (!r.ok) throw new Error(payload.error || "Could not add place");
  return payload;
}

export async function claimDirectoryMatch(form: DirectoryFormState, businessId: number, claimReason: string) {
  const r = await apiRequest("POST", `/api/directory/${businessId}/claim`, {
    claimReason,
    pendingMerge: true,
    mergePayload: directoryMergePayload(form),
  });
  const payload = await r.json();
  if (!r.ok) throw new Error(payload.error || "Could not submit ownership request");
  return payload;
}
