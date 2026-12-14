export const AFTERZ_THEMES = ["chill", "cozy", "Keep Dancing", "Sunrise", "sex party"] as const;
export type AfterzTheme = (typeof AFTERZ_THEMES)[number];
export type GuestProfile = "zaylist" | "zaydark";

export type AfterzPlan = {
  theme?: AfterzTheme;
  bring: string[];
  guestProfile?: GuestProfile;
  sexPositive: boolean;
  nudityOk: boolean;
};

export const maxBringItems = 12;
export const maxBringLength = 40;
export const defaultCapacity = 8;

export function quickAdds(theme?: AfterzTheme) {
  switch (theme) {
    case "Sunrise": return ["drinks", "snacks", "ice", "towels"];
    case "Keep Dancing": return ["ice", "drinks", "towels", "snacks"];
    case "sex party": return ["towels", "drinks", "ice", "snacks"];
    default: return ["snacks", "drinks", "ice", "towels"];
  }
}

export type PrivateGuestCard = { alias: string; interests: string; bio: string };
