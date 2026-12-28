/** ZayDark-specific avatar preferences. These fields describe a user's
 * selected presentation, not presence, location, or permission to identify them. */
export const ZAYDARK_GLYPHS = [
  { id: 1, label: "Cat" }, { id: 2, label: "Bug" }, { id: 3, label: "Snake" },
  { id: 4, label: "Moon" }, { id: 5, label: "Flame" }, { id: 6, label: "Lightning" },
] as const;
export type ZayDarkGlyph = typeof ZAYDARK_GLYPHS[number]["id"];
export type ZayDarkAvatarMode = "anonymous" | "profile";
export type ZayDarkHostIntent = "travel" | "host";
export type ZayDarkAvatarSettings = {
  mode: ZayDarkAvatarMode;
  glyph: ZayDarkGlyph;
  intent: ZayDarkHostIntent;
};
export const defaultZayDarkAvatar: ZayDarkAvatarSettings = { mode:"anonymous", glyph:1, intent:"travel" };

export function parseZayDarkAvatar(value: unknown): ZayDarkAvatarSettings | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const fields = value as Record<string, unknown>;
  if (Object.keys(fields).sort().join(",") !== "glyph,intent,mode"
      || (fields.mode !== "anonymous" && fields.mode !== "profile")
      || (fields.intent !== "travel" && fields.intent !== "host")
      || !ZAYDARK_GLYPHS.some(g => g.id === fields.glyph)) return null;
  return { mode:fields.mode, glyph:fields.glyph as ZayDarkGlyph, intent:fields.intent };
}

/** Red follows an explicit host preference or an active party. Cyan is the
 * travel/non-host state, not a new presence signal. The ring cannot be supplied
 * by a caller. A photo still requires its own authorized disclosure. */
export function zayDarkAvatarAppearance(settings: ZayDarkAvatarSettings, hostingParty = false) {
  const hosting = hostingParty || settings.intent === "host";
  return {
    mode:settings.mode,
    glyph:settings.glyph,
    ring: hosting ? "red" as const : "cyan" as const,
    intent:hosting ? "host" as const : "travel" as const,
    photoTreatment:"grayscale" as const,
    anonymousTreatment:"white-glyph-on-black" as const,
  };
}

export const ZAYDARK_AVATAR_CONTRACT = {
  version: "zaydark-avatar/v1",
  rings: { host:"red", travel:"cyan" },
  glyphs: ZAYDARK_GLYPHS,
  photoTreatment: "grayscale",
  anonymousTreatment: "white-glyph-on-black",
  shape:"circle",
} as const;
