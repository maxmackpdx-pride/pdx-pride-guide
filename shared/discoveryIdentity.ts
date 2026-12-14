/** Shared, optional self-description. These are answers, never age verification.
 * A value and permission to display it travel together, even on multi-selects. */
export const IDENTITY_OPTIONS = {
  genders: ["Woman", "Man", "Nonbinary", "Genderfluid", "Agender", "Genderqueer", "Two-Spirit", "Questioning", "Another gender"],
  details: ["Trans", "Cis", "Transmasculine", "Transfeminine", "Intersex", "Femme", "Masc", "Gender nonconforming"],
  sexualities: ["Gay", "Lesbian", "Bisexual", "Pansexual", "Queer", "Asexual", "Demisexual", "Abrosexual", "Straight", "Straight and here to get a need met", "Questioning", "Not into labels", "Another sexuality"],
  relationships: ["Single", "Partnered", "Monogamous", "Open", "Polyamorous", "Solo poly", "Relationship anarchist", "Figuring it out"],
  ages: ["18–20", "21–24", "25–29", "30–34", "35–39", "40–49", "50–59", "60–69", "70+"],
} as const;

export const IDENTITY_LABELS = {
  genders: "Gender", details: "More about your gender", sexualities: "Sexuality",
  relationships: "Relationship style", ages: "Age range",
};
export type IdentityField = keyof typeof IDENTITY_OPTIONS;
export const IDENTITY_FIELDS = Object.keys(IDENTITY_OPTIONS) as IdentityField[];
export const AUDIENCE_FIELDS = ["genders", "ages", "sexualities"] as const;
export type AudienceField = typeof AUDIENCE_FIELDS[number];
export type IdentityAnswer = { value: string; show: boolean };
export type DiscoveryIdentity = {
  answers: Record<IdentityField, IdentityAnswer[]>;
  pronouns: IdentityAnswer;
  audience: Record<AudienceField, string[]>;
  directory: "everyone" | "audience" | "off";
  matchPrivately: boolean;
  shareOnLive: boolean;
};

export const DISCOVERY_NUDGE = "What you want today might change tomorrow. Keep an open mind.";

export function emptyIdentity(): DiscoveryIdentity {
  return {
    answers: { genders: [], details: [], sexualities: [], relationships: [], ages: [] },
    pronouns: { value: "", show: false },
    audience: { genders: [], ages: [], sexualities: [] },
    directory: "everyone", matchPrivately: false, shareOnLive: false,
  };
}

/** Reveal only the explicitly chosen values. Do not infer identity from an
 * avatar, a community, a ride request or an unspecified answer. */
export function visibleAnswers(identity: DiscoveryIdentity): string[] {
  return [...new Set(IDENTITY_FIELDS.flatMap(field => identity.answers[field]
    .filter(answer => answer.show).map(answer => answer.value)))];
}

export function inAudience(owner: DiscoveryIdentity, viewer: DiscoveryIdentity): boolean {
  return AUDIENCE_FIELDS.every(field => {
    const allowed = owner.audience[field];
    return !allowed.length || viewer.answers[field].some(answer =>
      (answer.show || viewer.matchPrivately) && allowed.includes(answer.value));
  });
}
